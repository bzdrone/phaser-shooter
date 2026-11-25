import Phaser from 'phaser';
import { SurfaceRenderer } from './phaser/surface-renderer.js';
import { healHuman, respawnHuman, teleportTargets, teleportTo, teleportToPosition } from './portal/debug.js';
import { ConquestHud } from './portal/hud.js';
import { MapView } from './portal/map-view.js';
import { PortalSimulation } from './portal/simulation.js';
import { WorldView, ZOOM_SIZES } from './portal/world-view.js';

const $ = id => document.getElementById(id);
const SPEEDS = [1, 4, 16, 64];
const SIMULATED_PLAYERS_PER_TEAM = 16; // for experiences with no AI spawners
const DEFAULT_ZOOM = 2; // 240×135 view pixels, 60×34 m
let prepared, simulation, worldView, mapView, hud, game;
let paused = false;
let overview = false;
let speedIndex = 0;
let zoomIndex = DEFAULT_ZOOM;
let stepping = false;

function refresh() {
    if (!simulation) return;
    const points = simulation.world.all('CapturePoint');
    const owned = team => points.filter(p => p.owner.id === team).length;
    const soldiers = team => simulation.world.players.filter(p => p.team.id === team && p.alive).length;
    const error = simulation.host.errors.at(-1);
    const [width, height] = ZOOM_SIZES[zoomIndex];
    $('status').textContent = error
        ? `Script error: ${error.message}`
        : `${paused ? 'Paused · ' : ''}${simulation.time.toFixed(0)} s · ×${SPEEDS[speedIndex]} · ${overview ? 'map view' : `shooter view · ${width / 4} × ${height / 4} m`}${simulation.ended ? ' · match ended' : ''}`;
    $('overview').textContent = overview ? 'Shooter view' : 'Map view'; // the button names the view it switches to
    $('roster').textContent = `Blue: ${owned(1)} points, ${soldiers(1)} soldiers · Red: ${owned(2)} points, ${soldiers(2)} soldiers · Neutral points: ${owned(0)}`;
}

async function restart() {
    simulation?.dispose();
    simulation = new PortalSimulation({ strings: prepared.strings, spatial: prepared.map });
    simulation.host.captureRejections();
    simulation.load(prepared.createEvents);
    simulation.human = simulation.addSoldier({ team: 1, ai: false, name: 'You' });
    // An experience with no AI spawners expects people to fill the teams: add simulated players that play the objectives.
    if (!simulation.world.all('Spawner').length) {
        const asked = Number(new URLSearchParams(location.search).get('players'));
        simulation.fillTeams(Number.isInteger(asked) && asked > 0 && asked <= 64 ? asked : SIMULATED_PLAYERS_PER_TEAM);
    }
    hud = new ConquestHud(simulation);
    await simulation.start();
    worldView = new WorldView(simulation, { width: ZOOM_SIZES[zoomIndex][0], height: ZOOM_SIZES[zoomIndex][1] });
    mapView = new MapView(simulation);
    if (game) game.scene.getScene('portal-map').scene.restart();
    refresh();
}

class MapScene extends Phaser.Scene {
    constructor() { super('portal-map'); }
    create() {
        this.cameras.main.setBackgroundColor('#000000');
        this.simulation = simulation;
        this.makeWorldRenderer();
        this.mapRenderer = new SurfaceRenderer(this, mapView.surface);
        this.uiRenderer = new SurfaceRenderer(this, simulation.ui.surface);
        // The world view is a small Arcade-resolution surface scaled up by a whole factor to the 1920×1080 UI reference.
        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,J,M,Z,X');
        this.input.keyboard.addCapture(['UP', 'DOWN', 'LEFT', 'RIGHT', 'SPACE']);
        for (const [key, action] of [['M', toggleOverview], ['Z', () => zoom(-1)], ['X', () => zoom(1)]]) {
            this.keys[key].on('down', action);
        }
        // Overview: the mouse wheel zooms about the pointer and dragging pans (pointer coordinates are 1920×1080 game pixels).
        // The wheel zooms both views: the overview about the pointer, the follow view one step at a time (a wheel notch sends
        // several events, so steps are rate limited).
        let lastStep = 0;
        this.input.on('wheel', (pointer, _objects, _dx, dy) => {
            if (!dy) return;
            if (overview) return mapView.zoomAt(pointer, dy < 0 ? 1.25 : 0.8);
            const now = performance.now();
            if (now - lastStep < 150) return;
            lastStep = now;
            zoom(dy < 0 ? -1 : 1);
        });
        this.input.on('pointermove', pointer => { if (overview && pointer.leftButtonDown()) mapView.pan(pointer.x - pointer.prevPosition.x, pointer.y - pointer.prevPosition.y); });
        // Overview: right click opens a menu to teleport the controlled soldier to the spot under the pointer.
        this.input.mouse.disableContextMenu();
        this.input.on('pointerdown', pointer => {
            if (!overview || !pointer.rightButtonDown()) return hideMapMenu();
            const spot = mapView.unproject(pointer);
            openMapMenu(spot, pointer.event.clientX, pointer.event.clientY);
        });
        this.input.on('wheel', hideMapMenu);
        this.input.keyboard.on('keydown-ESC', hideMapMenu);
        this.input.keyboard.on('keydown-ZERO', () => resetView());
        simulation.ui.dirty = true;
        const canvas = this.game.canvas;
        canvas.tabIndex = 0;
        canvas.onpointerdown = () => canvas.focus();
        canvas.setAttribute('aria-label', 'Top-down view of the simulated match following your soldier, with the script\'s Portal UI. WASD or arrows move, Space shoots, M switches to the map view and back.');
        this.events.once('shutdown', () => { this.worldRenderer.destroy(); this.mapRenderer.destroy(); this.uiRenderer.destroy(); canvas.onpointerdown = null; });
    }
    makeWorldRenderer() {
        this.worldRenderer?.destroy();
        this.worldRenderer = new SurfaceRenderer(this, worldView.surface);
        this.worldRenderer.image.setDisplaySize(1920, 1080);
        // Sprites sit under the UI layer: create the world image first, then lift the UI above it.
        this.uiRenderer?.image.setDepth(1);
    }
    update(_time, delta) {
        if (this.simulation !== simulation) return;
        const k = this.keys;
        simulation.input.x = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
        simulation.input.z = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
        simulation.firing = k.SPACE.isDown || k.J.isDown;
        if (!stepping && !paused && !simulation.ended) {
            stepping = true;
            simulation.step((Math.min(delta, 100) / 1000) * SPEEDS[speedIndex])
                .catch(error => simulation.host.errors.push(error))
                .finally(() => { stepping = false; refresh(); });
        }
        this.worldRenderer.image.setVisible(!overview);
        this.mapRenderer.image.setVisible(overview);
        if (overview) {
            mapView.render();
            this.mapRenderer.upload();
        } else {
            worldView.render();
            this.worldRenderer.upload();
        }
        hud.update();
        if (simulation.ui.render()) this.uiRenderer.upload();
    }
}

// Debug panel: teleport targets nearest first. Rows are rebuilt a few times a second, so they act on pointer down and are
// looked up again by identity at that moment (the order changes as soldiers move).
const TARGET_LISTS = { point: 'debug-points', hq: 'debug-hqs', player: 'debug-players' };
function detailOf(target) {
    if (target.kind === 'point') {
        const owner = ['neutral', 'blue', 'red'][target.team];
        return `${Math.round(target.distance)} m · ${owner}${target.team === 0 && target.progress > 0 ? ` ${Math.round(target.progress * 100)}% ${['', 'blue', 'red'][target.progressTeam]}` : ''}`;
    }
    if (target.kind === 'player') return `${Math.round(target.distance)} m · ${target.health} HP${target.ai ? '' : ' · human'}`;
    return `${Math.round(target.distance)} m`;
}
function renderDebug() {
    if (!simulation) return;
    const targets = teleportTargets(simulation);
    const lists = { point: targets.points, hq: targets.hqs, player: targets.players };
    for (const [kind, id] of Object.entries(TARGET_LISTS)) {
        const items = lists[kind].map(target => {
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.kind = kind;
            button.dataset.id = String(target.object.id);
            const dot = document.createElement('span');
            dot.className = `dot team${target.team}`;
            const label = document.createElement('span');
            label.textContent = target.label;
            const detail = document.createElement('span');
            detail.className = 'detail';
            detail.textContent = detailOf(target);
            button.append(dot, label, detail);
            item.append(button);
            return item;
        });
        if (!items.length) {
            const empty = document.createElement('li');
            empty.className = 'empty';
            empty.textContent = kind === 'player' ? 'No other soldiers alive' : 'None';
            items.push(empty);
        }
        $(id).replaceChildren(...items);
    }
}
function activateTarget(button) {
    if (!simulation || !button?.dataset.kind) return;
    const { kind, id } = button.dataset;
    const target = (kind === 'point' ? teleportTargets(simulation).points : kind === 'hq' ? teleportTargets(simulation).hqs
        : teleportTargets(simulation).players).find(t => String(t.object.id) === id);
    if (!target) return;
    if (!teleportTo(simulation, target)) $('status').textContent = 'Cannot teleport while down: use Respawn me';
    game.canvas.focus();
}
function installDebugPanel() {
    for (const id of Object.values(TARGET_LISTS)) {
        const list = $(id);
        list.addEventListener('pointerdown', event => { event.preventDefault(); activateTarget(event.target.closest('button')); });
        list.addEventListener('click', event => { if (event.detail === 0) activateTarget(event.target.closest('button')); }); // keyboard
    }
    $('respawn').onclick = () => respawnHuman(simulation).then(() => game.canvas.focus());
    $('heal').onclick = () => { healHuman(simulation); game.canvas.focus(); };
    const timer = setInterval(renderDebug, 400);
    window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
    renderDebug();
}

let menuSpot;
function hideMapMenu() { menuSpot = undefined; $('map-menu').hidden = true; }
function openMapMenu(spot, clientX, clientY) {
    menuSpot = spot;
    const menu = $('map-menu');
    $('map-teleport').textContent = `Teleport here (${Math.round(spot.x)}, ${Math.round(spot.z)})`;
    menu.hidden = false;
    menu.style.left = `${Math.min(clientX, window.innerWidth - menu.offsetWidth - 8)}px`;
    menu.style.top = `${Math.min(clientY, window.innerHeight - menu.offsetHeight - 8)}px`;
}
function toggleOverview() { overview = !overview; hideMapMenu(); refresh(); }
function setZoom(index) {
    zoomIndex = Math.max(0, Math.min(ZOOM_SIZES.length - 1, index));
    worldView.resize(...ZOOM_SIZES[zoomIndex]);
    game.scene.getScene('portal-map').makeWorldRenderer();
    refresh();
}
function zoom(step) { setZoom(zoomIndex + step); }
/** Back to real time and the default zoom in both views (pause and the current view are left alone). */
function resetView() {
    speedIndex = 0;
    mapView.resetView();
    setZoom(DEFAULT_ZOOM);
}

try {
    // An explicit, locally prepared trusted artifact, excluded from production builds.
    const requested = new URLSearchParams(location.search).get('experience') ?? 'conquest';
    if (!/^[a-z0-9-]+$/.test(requested)) throw new Error('the experience name must be lowercase letters, digits and hyphens');
    const url = `/__portal-preview/${requested}.js`;
    prepared = await import(/* @vite-ignore */ url);
    if (!prepared.map) throw new Error('the prepared module has no map; prepare it with --map');
    await restart();
    game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: 1920, height: 1080,
        pixelArt: true, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        scene: MapScene, audio: { noAudio: true } });
    $('restart').onclick = () => restart().catch(error => { $('status').textContent = error.message; });
    $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; refresh(); };
    $('slower').onclick = () => { speedIndex = Math.max(0, speedIndex - 1); refresh(); };
    $('reset').onclick = () => { resetView(); game.canvas.focus(); };
    $('faster').onclick = () => { speedIndex = Math.min(SPEEDS.length - 1, speedIndex + 1); refresh(); };
    $('overview').onclick = toggleOverview;
    $('zoom-in').onclick = () => zoom(-1);
    $('zoom-out').onclick = () => zoom(1);
    $('map-teleport').onclick = () => {
        if (menuSpot && !teleportToPosition(simulation, menuSpot)) $('status').textContent = 'Cannot teleport while down: use Respawn me';
        hideMapMenu();
        game.canvas.focus();
    };
    document.addEventListener('pointerdown', event => { if (!event.target.closest('#map-menu') && event.target !== game.canvas) hideMapMenu(); });
    installDebugPanel();
    window.addEventListener('pagehide', () => { simulation.dispose(); game.destroy(true); }, { once: true });
} catch (error) {
    $('status').textContent = `Unavailable: ${error.message}. Prepare a trusted script with tools/prepare-portal.mjs --map first (see README.md).`;
    document.querySelectorAll('button').forEach(button => { button.disabled = true; });
    $('debug').hidden = true;
}
