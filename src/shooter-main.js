import Phaser from 'phaser';
import { createShooterGame, MAPS } from './shooter/index.js';
import { createTileset } from './shooter/tiles.js';
import { ShooterHud } from './shooter/hud.js';
import { SceneRenderer } from './core/scene-render.js';
import { RgbaImage } from './core/rgba-image.js';
import { SurfaceRenderer } from './phaser/surface-renderer.js';

// Default Arcade palette; provenance is recorded in THIRD_PARTY_NOTICES.md.
const palette = [
    0x000000, 0xffffff, 0xff2121, 0xff93c4, 0xff8135, 0xfff609, 0x249ca3, 0x78dc52,
    0x003fad, 0x87f2ff, 0x8e2ec4, 0xa4839f, 0x5c406c, 0xe5cdc4, 0x91463d, 0x000000,
];
const $ = id => document.getElementById(id);
const VIEW = { width: 160, height: 120 }; // Arcade's gameplay view, independent of the 1920x1080 UI
const WORLD_SCALE = 9;                    // 160x120 -> 1440x1080 inside the 1920x1080 UI reference

// Exposed for browser checks (tools/check-shooter-browser.mjs); not a creator API.
export const host = globalThis.__phaserShooter = { game: null, state: null };

class ShooterScene extends Phaser.Scene {
    constructor() { super('shooter'); }
    create() {
        const map = $('map').value;
        this.state = host.state = createShooterGame({ map, viewWidth: VIEW.width, viewHeight: VIEW.height });
        const { arcade, shooter } = this.state;
        this.scenery = new SceneRenderer(arcade, createTileset());
        this.surface = new RgbaImage(VIEW.width, VIEW.height);
        this.hud = new ShooterHud(shooter);
        this.cameras.main.setBackgroundColor('#0b1016');
        this.worldRenderer = new SurfaceRenderer(this, this.surface);
        this.worldRenderer.image.setPosition((1920 - VIEW.width * WORLD_SCALE) / 2, 0)
            .setDisplaySize(VIEW.width * WORLD_SCALE, VIEW.height * WORLD_SCALE);
        this.uiRenderer = new SurfaceRenderer(this, this.hud.ui.surface);
        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,J,Z');
        this.input.keyboard.addCapture(['UP', 'DOWN', 'LEFT', 'RIGHT', 'SPACE']);
        this.restart = () => this.scene.restart();
        this.input.keyboard.on('keydown-R', this.restart);
        const canvas = this.game.canvas;
        canvas.tabIndex = 0;
        canvas.onpointerdown = () => canvas.focus();
        canvas.setAttribute('aria-label', 'Phaser Shooter deathmatch. WASD or arrows move, Space fires, R restarts.');
        this.events.once('shutdown', () => {
            this.worldRenderer.destroy();
            this.uiRenderer.destroy();
            this.input.keyboard.off('keydown-R', this.restart);
            canvas.onpointerdown = null;
        });
        this.draw();
    }

    update(time, delta) {
        const { arcade } = this.state, k = this.keys;
        arcade.controller.setButtons({
            left: k.A.isDown || k.LEFT.isDown, right: k.D.isDown || k.RIGHT.isDown,
            up: k.W.isDown || k.UP.isDown, down: k.S.isDown || k.DOWN.isDown,
            a: k.SPACE.isDown || k.J.isDown || k.Z.isDown,
        });
        arcade.step(Math.min(delta, 100));
        this.draw();
        const { shooter } = this.state;
        $('status').textContent = shooter.error ? `Error: ${shooter.error}` : shooter.winner
            ? `${shooter.winner.id === 0 ? 'Blue' : 'Red'} team wins · ${(arcade.time / 1000).toFixed(1)}s`
            : `${(arcade.time / 1000).toFixed(1)}s · blue ${shooter.teams[0].score} – red ${shooter.teams[1].score}`;
    }

    draw() {
        const screen = this.scenery.render();
        this.surface.fillRect(0, 0, VIEW.width, VIEW.height, [0, 0, 0, 255]);
        this.surface.drawIndexed(screen, 0, 0, palette);
        this.worldRenderer.upload();
        if (this.hud.update()) this.uiRenderer.upload();
    }
}

$('map').replaceChildren(...Object.keys(MAPS).map(name => new Option(name === 'trainingYard' ? 'Training yard (10×7)' : 'Combat compound (25×19)', name)));
const requested = new URLSearchParams(location.search).get('map');
if (requested && MAPS[requested]) $('map').value = requested;
host.game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: 1920, height: 1080,
    pixelArt: true, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: ShooterScene, audio: { noAudio: true } });
$('restart').onclick = () => host.game.scene.getScene('shooter').scene.restart();
$('map').onchange = () => host.game.scene.getScene('shooter').scene.restart();
window.addEventListener('pagehide', () => host.game.destroy(true), { once: true });
