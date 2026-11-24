import Phaser from 'phaser';
import { SurfaceRenderer } from './phaser/surface-renderer.js';
import { ConquestHud } from './portal/hud.js';
import { MapView } from './portal/map-view.js';
import { PortalSimulation } from './portal/simulation.js';
import { WorldView, ZOOM_SIZES } from './portal/world-view.js';

const $ = id => document.getElementById(id);
const SPEEDS = [1, 4, 16, 64];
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
        : `${paused ? 'Paused · ' : ''}${simulation.time.toFixed(0)} s · ×${SPEEDS[speedIndex]} · ${overview ? 'overview' : `${width / 4} × ${height / 4} m view`}${simulation.ended ? ' · match ended' : ''}`;
    $('roster').textContent = `Blue: ${owned(1)} points, ${soldiers(1)} soldiers · Red: ${owned(2)} points, ${soldiers(2)} soldiers · Neutral points: ${owned(0)}`;
}

async function restart() {
    simulation?.dispose();
    simulation = new PortalSimulation({ strings: prepared.strings, spatial: prepared.map });
    simulation.host.captureRejections();
    simulation.load(prepared.createEvents);
    simulation.human = simulation.addSoldier({ team: 1, ai: false, name: 'You' });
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
        simulation.ui.dirty = true;
        const canvas = this.game.canvas;
        canvas.tabIndex = 0;
        canvas.onpointerdown = () => canvas.focus();
        canvas.setAttribute('aria-label', 'Top-down view of the simulated match following your soldier, with the script\'s Portal UI. WASD or arrows move, Space shoots, M toggles the overview.');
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

function toggleOverview() { overview = !overview; refresh(); }
function zoom(step) {
    zoomIndex = Math.max(0, Math.min(ZOOM_SIZES.length - 1, zoomIndex + step));
    worldView.resize(...ZOOM_SIZES[zoomIndex]);
    game.scene.getScene('portal-map').makeWorldRenderer();
    refresh();
}

try {
    // An explicit, locally prepared trusted artifact, excluded from production builds.
    const url = '/__portal-preview/conquest.js';
    prepared = await import(/* @vite-ignore */ url);
    if (!prepared.map) throw new Error('the prepared module has no map; prepare it with --map');
    await restart();
    game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: 1920, height: 1080,
        pixelArt: true, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        scene: MapScene, audio: { noAudio: true } });
    $('restart').onclick = () => restart().catch(error => { $('status').textContent = error.message; });
    $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; refresh(); };
    $('slower').onclick = () => { speedIndex = Math.max(0, speedIndex - 1); refresh(); };
    $('faster').onclick = () => { speedIndex = Math.min(SPEEDS.length - 1, speedIndex + 1); refresh(); };
    $('overview').onclick = toggleOverview;
    $('zoom-in').onclick = () => zoom(-1);
    $('zoom-out').onclick = () => zoom(1);
    window.addEventListener('pagehide', () => { simulation.dispose(); game.destroy(true); }, { once: true });
} catch (error) {
    $('status').textContent = `Unavailable: ${error.message}. Prepare a trusted script with tools/prepare-portal.mjs --map first (see README.md).`;
    document.querySelectorAll('button').forEach(button => { button.disabled = true; });
}
