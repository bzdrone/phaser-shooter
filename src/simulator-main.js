import Phaser from 'phaser';
import { SurfaceRenderer } from './phaser/surface-renderer.js';
import { PhaserUIRenderer } from './phaser/ui-phaser.js';
import { chooseExperience } from './portal/examples.js';
import { DEFAULT_SETTINGS, lobbyNote, overrideSettings, teamFillPlan } from './portal/experience.js';
import { hasNotes, scriptNotes } from './portal/notes.js';
import { healHuman, respawnHuman, teleportTargets, teleportTo, teleportToPosition } from './portal/debug.js';
import { ConquestHud } from './portal/hud.js';
import { ObjectiveMarkers } from './portal/objective-markers.js';
import { MapView } from './portal/map-view.js';
import { PortalSimulation } from './portal/simulation.js';
import { WorldView, ZOOM_SIZES } from './portal/world-view.js';

const $ = id => document.getElementById(id);
const SPEEDS = [1, 4, 16, 64];
const DEFAULT_ZOOM = 3; // 320×180 view pixels, 80×45 m: the whole range the AI engages from (30 m) is on screen
let prepared, simulation, worldView, mapView, hud, markers, game;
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

/** The map being played: the one picked in the drop-down (an experience with several maps), else the module's map. */
let mapIndex = 0;
const currentMap = () => prepared.maps?.[mapIndex]?.map ?? prepared.map;
const mapLabel = id => String(id).replace(/-ModBuilderCustom\d*$/i, '').replace(/^MP_/, '').replace(/_/g, ' ');
/** Fills the example picker (changing it reloads the page on that example) and tells the page which one is showing. */
function installExamplePicker(examples, choice) {
    if (!examples.length) return;
    const select = $('example-choice');
    for (const example of examples) select.append(new Option(example.name, example.id));
    if (choice.source === 'preview') select.prepend(new Option('Your prepared experience', ''));
    select.value = choice.source === 'example' ? choice.id : '';
    $('example-choice-label').hidden = false;
    select.onchange = () => { if (select.value) location.search = `?example=${select.value}`; };
}

function installMapChoice() {
    const maps = prepared.maps ?? [];
    if (maps.length < 2) return;
    const select = $('map-choice');
    maps.forEach((entry, i) => select.append(new Option(mapLabel(entry.id), String(i))));
    const asked = Number(new URLSearchParams(location.search).get('map'));
    if (Number.isInteger(asked) && asked >= 0 && asked < maps.length) mapIndex = asked;
    select.value = String(mapIndex);
    $('map-choice-label').hidden = false;
    select.onchange = () => {
        mapIndex = Number(select.value);
        restart().then(() => game.canvas.focus()).catch(error => { $('status').textContent = error.message; });
    };
}

// Script notes: what the running script has touched that the simulator ignores, lacks, tolerates or fails on.
const NOTE_SECTIONS = [
    ['errors', 'Errors', 'The script threw these. The rule that failed stopped at that point.'],
    ['unsupported', 'Not supported', 'Called by the script but not simulated at all: the call returned nothing.'],
    ['ignored', 'Ignored', 'Accepted but has no effect here (sound, music, scoreboard, vehicles and so on).'],
    ['warnings', 'Tolerated', 'The simulator carried on after these, with a stand-in.'],
];
let notesSignature = '';
function renderNotes() {
    if (!simulation) return;
    const notes = scriptNotes(simulation.host);
    const signature = JSON.stringify(notes);
    if (signature === notesSignature) return;
    notesSignature = signature;
    const details = $('notes');
    details.hidden = !hasNotes(notes);
    if (details.hidden) return;
    const total = NOTE_SECTIONS.reduce((sum, [key]) => sum + notes[key].length, 0);
    $('notes-summary').textContent = `Script notes (${total})`;
    const parts = [];
    for (const [key, title, explanation] of NOTE_SECTIONS) {
        if (!notes[key].length) continue;
        const heading = document.createElement('h3');
        heading.textContent = title;
        const about = document.createElement('p');
        about.textContent = explanation;
        const list = document.createElement('ul');
        for (const { text, count } of notes[key].slice(0, 30)) {
            const item = document.createElement('li');
            item.textContent = text;
            const times = document.createElement('span');
            times.className = 'count';
            times.textContent = ` × ${count}`;
            item.append(times);
            list.append(item);
        }
        parts.push(heading, about, list);
    }
    $('notes-body').replaceChildren(...parts);
}

async function restart() {
    simulation?.dispose();
    notesSignature = '';
    // Probe mode: a `mod` function the simulator lacks is recorded (see the script notes) and the script keeps running.
    simulation = new PortalSimulation({ strings: prepared.strings, spatial: currentMap(), probe: true, propSizes: prepared.propSizes });
    simulation.host.captureRejections();
    simulation.load(prepared.createEvents);
    simulation.human = simulation.addSoldier({ team: 1, ai: false, name: 'You' });
    // An experience with no AI spawners expects people to fill the teams: add simulated players that play the objectives.
    // So does one whose export sets the team sizes (teamComposition), whatever its AI spawners do.
    // The page address can override the export's settings under the export's own names, such as
    // ?teamComposition.1.humanCapacity=4&teamComposition.2.humanCapacity=0 or ?mutators.MaxPlayerCount_PerTeam=8
    // (see overrideSettings). Overridden teams fill whether or not the experience has AI spawners; the simulated players
    // stand in for people (and for backfill AI), so the human takes a slot and the rest are filled.
    const settings = overrideSettings(prepared.settings ?? DEFAULT_SETTINGS, new URLSearchParams(location.search));
    const hasSpawners = simulation.world.all('Spawner').length > 0;
    const plan = teamFillPlan(settings, hasSpawners);
    if (plan.fill) simulation.fillTeams(settings.humanCapacity);
    const people = team => simulation.world.players.filter(p => !p.ai && p.team.id === team).length;
    $('lobby').textContent = lobbyNote(plan, { hasSpawners, blue: people(1), red: people(2) });
    if (prepared.settings?.name) document.title = `${prepared.settings.name}: ${document.title.split(': ').pop()}`;
    hud = new ConquestHud(simulation);
    markers = new ObjectiveMarkers(simulation);
    // For debugging in the browser console: portalDebug.ui() prints the UI widget tree, portalDebug.simulation is the match.
    window.portalDebug = { simulation, ui: () => simulation.ui.dump() };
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
        // Objective markers sit over the shooter view and under the script's UI.
        this.markerRenderer = new SurfaceRenderer(this, markers.surface);
        this.markerRenderer.image.setDisplaySize(1920, 1080).setDepth(0.5);
        // The script's UI is drawn by the Arcade-derived renderer (default: ?ui=arcade) or by Phaser's own text and shapes (?ui=phaser).
        if (new URLSearchParams(location.search).get('ui') === 'phaser') {
            this.phaserUi = new PhaserUIRenderer(this);
            simulation.ui.renderer = this.phaserUi;
            simulation.ui.dirty = true;
            (window.portalDebug ??= {}).phaser = () => this.phaserUi.dump();
        } else this.uiRenderer = new SurfaceRenderer(this, simulation.ui.surface);
        // The world view is a small Arcade-resolution surface scaled up by a whole factor to the 1920×1080 UI reference.
        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,J,M,Z,X,E');
        this.keys.E.on('down', () => simulation.interact());
        // The script's UI buttons work with the pointer while the script has UI input mode on (mod.EnableUIInputMode).
        this.input.on('pointermove', pointer => simulation.ui.pointerMove(pointer.x, pointer.y));
        this.input.on('pointerdown', pointer => { if (pointer.leftButtonDown()) simulation.ui.pointerDown(pointer.x, pointer.y); });
        this.input.on('pointerup', pointer => simulation.ui.pointerUp(pointer.x, pointer.y));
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
        this.events.once('shutdown', () => { this.worldRenderer.destroy(); this.mapRenderer.destroy(); this.markerRenderer.destroy(); this.uiRenderer?.destroy(); this.phaserUi?.destroy(); canvas.onpointerdown = null; });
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
        // In UI input mode the keys and pointer drive the script's buttons, not the soldier.
        const typing = simulation.ui.inputMode;
        simulation.input.x = typing ? 0 : (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
        simulation.input.z = typing ? 0 : (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
        simulation.firing = !typing && (k.SPACE.isDown || k.J.isDown);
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
        // Markers point at the objectives in the shooter view (the map view shows them itself).
        const showMarkers = !overview && !simulation.ended;
        this.markerRenderer.image.setVisible(showMarkers);
        if (showMarkers) {
            markers.render(worldView);
            this.markerRenderer.upload();
        }
        hud.update();
        if (simulation.ui.render()) this.uiRenderer?.upload();
    }
}

// Debug panel: teleport targets nearest first. Rows are rebuilt a few times a second, so they act on pointer down and are
// looked up again by identity at that moment (the order changes as soldiers move).
const TARGET_LISTS = { point: 'debug-points', hq: 'debug-hqs', interact: 'debug-interacts', player: 'debug-players' };
function detailOf(target) {
    if (target.kind === 'point') {
        const owner = ['neutral', 'blue', 'red'][target.team];
        return `${Math.round(target.distance)} m · ${owner}${target.team === 0 && target.progress > 0 ? ` ${Math.round(target.progress * 100)}% ${['', 'blue', 'red'][target.progressTeam]}` : ''}`;
    }
    if (target.kind === 'player') return `${Math.round(target.distance)} m · ${target.health} HP${target.ai ? '' : ' · human'}`;
    if (target.kind === 'interact') return `${Math.round(target.distance)} m${target.enabled ? '' : ' · off'}`;
    return `${Math.round(target.distance)} m`;
}
function renderDebug() {
    if (!simulation) return;
    const targets = teleportTargets(simulation);
    const lists = { point: targets.points, hq: targets.hqs, interact: targets.interacts, player: targets.players };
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
    const all = teleportTargets(simulation);
    const target = ({ point: all.points, hq: all.hqs, interact: all.interacts, player: all.players }[kind]).find(t => String(t.object.id) === id);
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
    const timer = setInterval(() => { renderDebug(); renderNotes(); }, 400);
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

// The published site has no dev server to stop and shows the hosted note; development shows the other note.
if (!import.meta.env.DEV) $('stop-server').hidden = true;
$(import.meta.env.DEV ? 'hosted-note' : 'dev-note').hidden = true;

// Development only: stops the dev server this page came from; start it again with npm run dev.
$('stop-server').onclick = async () => {
    if (!window.confirm('Stop the development server? Start it again with npm run dev.')) return;
    try { await fetch('/__dev/stop', { method: 'POST', headers: { 'x-dev-stop': '1' } }); } catch { /* the server went away before it answered */ }
    game?.destroy(true);
    $('status').textContent = 'The development server has stopped. Start it again with npm run dev, then reload this page.';
    document.querySelectorAll('button').forEach(button => { button.disabled = true; });
};

try {
    // The built-in examples run everywhere. In development a creator's own prepared experience (a trusted local artifact, never part
    // of a build) is served too; with none prepared the page shows the first example instead.
    const examples = await fetch(new URL('examples/index.json', location.href)).then(r => (r.ok ? r.json() : [])).catch(() => []);
    const choice = chooseExperience({ params: new URLSearchParams(location.search), examples, dev: import.meta.env.DEV });
    if (choice.error) throw new Error(choice.error);
    const load = ({ source, id }) => import(/* @vite-ignore */ source === 'example' ? new URL(`examples/${id}.js`, location.href).href : `/__portal-preview/${id}.js`);
    try { prepared = await load(choice); }
    catch {
        if (choice.source !== 'preview') throw new Error(`could not load the example "${choice.id}"`);
        if (!choice.fallback) throw new Error(`there is no prepared experience named "${choice.id}" (looked for local/portal-preview/${choice.id}.js)`);
        prepared = await load({ source: 'example', id: choice.fallback });
        choice.source = 'example'; choice.id = choice.fallback;
    }
    installExamplePicker(examples, choice);
    if (!prepared.map) throw new Error('the prepared module has no map; prepare it with tools/prepare-portal.mjs');
    installMapChoice();
    await restart();
    game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: 1920, height: 1080,
        pixelArt: true, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        scene: MapScene, audio: { noAudio: true } });
    $('restart').onclick = () => restart().catch(error => { $('status').textContent = error.message; });
    $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; refresh(); };
    $('slower').onclick = () => { speedIndex = Math.max(0, speedIndex - 1); refresh(); };
    $('reset').onclick = () => { resetView(); game.canvas.focus(); };
    $('faster').onclick = () => { speedIndex = Math.min(SPEEDS.length - 1, speedIndex + 1); refresh(); };
    $('status').textContent = `Unavailable: ${error.message}.${import.meta.env.DEV ? ' To run your own experience, put your script, strings file and experience export in one folder and run node tools/prepare-portal.mjs <your-folder> (see PREPARING_EXPERIENCES.md).' : ''}`;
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
    $('status').textContent = `Unavailable: ${error.message}. Prepare an experience first. To try the included example, run node tools/prepare-portal.mjs examples/hold-the-point and reload this page. For your own, put your script, strings file and experience export in one folder and run node tools/prepare-portal.mjs <your-folder> (see PREPARING_EXPERIENCES.md).`;
    document.querySelectorAll('button').forEach(button => { button.disabled = true; });
    $('debug').hidden = true;
}
