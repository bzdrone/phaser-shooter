import Phaser from 'phaser';
import { createPizzaGame } from './examples/chase-the-pizza.js';
import { GameOverScreen } from './core/game-over.js';
import { drawInfoHud } from './core/info-hud.js';
import { RgbaImage } from './core/rgba-image.js';
import { SceneRenderer } from './core/scene-render.js';
import { SurfaceRenderer } from './phaser/surface-renderer.js';

// Default Arcade palette; provenance is recorded in THIRD_PARTY_NOTICES.md.
const palette = [
    0x000000, 0xffffff, 0xff2121, 0xff93c4, 0xff8135, 0xfff609, 0x249ca3, 0x78dc52,
    0x003fad, 0x87f2ff, 0x8e2ec4, 0xa4839f, 0x5c406c, 0xe5cdc4, 0x91463d, 0x000000,
];

// The whole 160×120 screen is composed in software with Arcade-derived drawing (the scene, the score and countdown HUD, and the
// game over screen), then Phaser only uploads and scales it, as in the shooter.
class PizzaScene extends Phaser.Scene {
    constructor() { super('pizza'); }

    create() {
        this.demo = createPizzaGame();
        const { arcade } = this.demo;
        this.sceneRenderer = new SceneRenderer(arcade);
        this.surface = new RgbaImage(arcade.width, arcade.height);
        this.view = new SurfaceRenderer(this, this.surface);
        this.gameOver = undefined;
        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT');
        this.input.keyboard.addCapture(['UP', 'DOWN', 'LEFT', 'RIGHT', 'SPACE']);
        this.restart = () => this.scene.restart();
        // MakeCode waits for any button on the game over screen, then restarts the program. R restarts at any time.
        this.anyKey = () => { if (this.gameOver?.waitingForButton) this.restart(); };
        this.input.keyboard.on('keydown-R', this.restart);
        this.input.keyboard.on('keydown', this.anyKey);
        document.querySelector('#restart').addEventListener('click', this.restart);
        const canvas = this.game.canvas;
        canvas.tabIndex = 0;
        canvas.setAttribute('aria-label', 'Chase the Pizza. Move the smiley onto the pizza with WASD or the arrow keys before the countdown ends. Any key restarts after game over; R restarts at any time.');
        canvas.onpointerdown = () => canvas.focus();
        this.events.once('shutdown', () => {
            this.view.destroy();
            this.input.keyboard.off('keydown-R', this.restart);
            this.input.keyboard.off('keydown', this.anyKey);
            document.querySelector('#restart').removeEventListener('click', this.restart);
            canvas.onpointerdown = null;
        });
        this.draw(0);
    }

    update(time, delta) {
        const { arcade } = this.demo;
        const k = this.keys;
        arcade.controller.setButtons({
            left: k.LEFT.isDown || k.A.isDown,
            right: k.RIGHT.isDown || k.D.isDown,
            up: k.UP.isDown || k.W.isDown,
            down: k.DOWN.isDown || k.S.isDown,
        });
        arcade.step(delta);
        this.draw(delta);
    }

    draw(delta) {
        const { arcade } = this.demo;
        const screen = this.sceneRenderer.render();
        drawInfoHud(screen, arcade.info);
        if (arcade.ended && !this.gameOver) {
            // The final frame, HUD included, becomes the background of the game over screen.
            this.gameOver = new GameOverScreen({ background: screen, win: arcade.won, score: arcade.info.hasScore ? arcade.info.score() : undefined });
        }
        if (this.gameOver) {
            this.gameOver.update(delta);
            this.gameOver.draw(screen);
        }
        this.surface.clear();
        this.surface.drawIndexed(screen, 0, 0, palette);
        this.view.upload();
    }
}

export const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: 160,
    height: 120,
    pixelArt: true,
    roundPixels: true,
    backgroundColor: '#e5cdc4',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: PizzaScene,
    audio: { noAudio: true },
});
