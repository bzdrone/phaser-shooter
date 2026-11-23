import Phaser from 'phaser';
import { PortalPreview } from './portal/preview.js';
import { SurfaceRenderer } from './phaser/surface-renderer.js';
import { ArenaPreview } from './portal/arena.js';

const $ = id => document.getElementById(id);
export let preview;
export let game;
export let arena;
let prepared;
let pending = Promise.resolve();
let paused = false;
let stepping = false;

function refresh() {
    $('status').textContent = preview.error ? `Error: ${preview.error}` : preview.ended
        ? `Team ${preview.winner.id} wins · ${preview.clock.toFixed(1)}s`
        : `${paused ? 'Paused · ' : ''}${preview.clock.toFixed(1)}s · ${preview.players.length} players · simulated events`;
    $('roster').textContent = preview.players.map(p => `${p.name} (team ${p.team.id}) — ${p.alive ? `${p.health} HP` : 'respawning'}`).join(' · ');
    for (const id of ['blue-kill', 'red-kill', 'advance']) $(id).disabled = preview.ended || !!preview.error;
}
function enqueue(action) {
    pending = pending.then(action).catch(error => {
        if (preview) preview.fail(error);
        $('status').textContent = error.message;
    }).then(() => { if (preview) refresh(); });
    return pending;
}

class PortalScene extends Phaser.Scene {
    constructor() { super('portal-ui'); }
    create() {
        this.cameras.main.setBackgroundColor('#15222c');
        this.preview = preview;
        this.arena = arena;
        if (arena) {
            this.worldRenderer = new SurfaceRenderer(this, arena.surface);
            const scale = Math.min(1560 / arena.surface.width, 800 / arena.surface.height);
            this.worldRenderer.image.setPosition((1920 - arena.surface.width * scale) / 2, 220);
            this.worldRenderer.image.setDisplaySize(arena.surface.width * scale, arena.surface.height * scale);
        }
        this.surfaceRenderer = new SurfaceRenderer(this, preview.ui.surface);
        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT');
        this.input.keyboard.addCapture(['UP', 'DOWN', 'LEFT', 'RIGHT']);
        preview.ui.dirty = true;
        const canvas = this.game.canvas;
        canvas.tabIndex = 0;
        canvas.onpointerdown = () => canvas.focus();
        this.events.once('shutdown', () => {
            this.worldRenderer?.destroy(); this.surfaceRenderer.destroy(); canvas.onpointerdown = null;
        });
        canvas.setAttribute('aria-label', 'Converted compound arena with Portal score panel. WASD or arrows to explore.');
    }
    update(time, delta) {
        if (this.preview !== preview) return;
        if (arena) {
            const k = this.keys;
            arena.step(Math.min(delta, 100), { left: k.A.isDown || k.LEFT.isDown, right: k.D.isDown || k.RIGHT.isDown,
                up: k.W.isDown || k.UP.isDown, down: k.S.isDown || k.DOWN.isDown }, paused || preview.ended || !!preview.error);
            arena.render();
            this.worldRenderer.upload();
        }
        if (!stepping && !paused && !preview.ended && !preview.error) {
            stepping = true;
            enqueue(() => preview.advance(Math.min(delta, 100) / 1000)).finally(() => { stepping = false; });
        }
        if (preview.ui.render()) this.surfaceRenderer.upload();
    }
}

async function restart() {
    preview?.dispose();
    preview = new PortalPreview(prepared.strings);
    await preview.start(prepared.createEvents);
    arena = prepared.level ? new ArenaPreview(prepared.level, preview) : null;
    $('level-info').textContent = arena
        ? `Converted arena: ${prepared.level.width} × ${prepared.level.height} tiles (${prepared.level.width * 4} × ${prepared.level.height * 4} m in Portal). WASD / arrows explore; white helmet stripe marks you.`
        : 'No level prepared. Include the matching .spatial.json in tools/prepare-portal.mjs to show your arena.';
    if (game) game.scene.getScene('portal-ui').scene.restart();
    refresh();
}

try {
    // An explicit, locally prepared trusted artifact, excluded from production builds.
    const url = '/__portal-preview/mod.js';
    prepared = await import(/* @vite-ignore */ url);
    await restart();
    game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: 1920, height: 1080,
        pixelArt: true, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        scene: PortalScene, audio: { noAudio: true } });
    $('restart').onclick = () => enqueue(restart);
    $('blue-kill').onclick = () => enqueue(() => preview.teamKill(1));
    $('red-kill').onclick = () => enqueue(() => preview.teamKill(2));
    $('advance').onclick = () => enqueue(() => preview.advance(6));
    $('pause').onclick = () => {
        paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; refresh();
    };
    window.addEventListener('pagehide', () => { preview.dispose(); game.destroy(true); }, { once: true });
} catch (error) {
    $('status').textContent = `Preview unavailable: ${error.message}. Prepare a trusted script with tools/prepare-portal.mjs first (see README.md).`;
    document.querySelectorAll('button').forEach(button => { button.disabled = true; });
}
