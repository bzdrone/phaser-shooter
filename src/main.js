import Phaser from 'phaser';
import { createPizzaGame } from './examples/chase-the-pizza.js';
import { PhaserRenderer } from './phaser/renderer.js';

// Default Arcade palette; provenance is recorded in THIRD_PARTY_NOTICES.md.
const palette = [
    0x000000, 0xffffff, 0xff2121, 0xff93c4, 0xff8135, 0xfff609, 0x249ca3, 0x78dc52,
    0x003fad, 0x87f2ff, 0x8e2ec4, 0xa4839f, 0x5c406c, 0xe5cdc4, 0x91463d, 0x000000,
];

class PizzaScene extends Phaser.Scene {
    constructor() { super('pizza'); }

    create() {
        this.demo = createPizzaGame();
        const { arcade, backgroundIndex } = this.demo;
        this.cameras.main.setBackgroundColor(palette[backgroundIndex]);
        this.renderer = new PhaserRenderer(this, arcade, palette);
        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT');
        this.input.keyboard.addCapture(['UP', 'DOWN', 'LEFT', 'RIGHT', 'SPACE']);
        this.restart = () => this.scene.restart();
        this.input.keyboard.on('keydown-R', this.restart);
        document.querySelector('#restart').addEventListener('click', this.restart);
        const canvas = this.game.canvas;
        canvas.tabIndex = 0;
        canvas.setAttribute('aria-label', 'Chase the Pizza. Move with WASD or arrow keys. R restarts.');
        canvas.onpointerdown = () => canvas.focus();
        this.events.once('shutdown', () => {
            this.renderer.destroy();
            this.input.keyboard.off('keydown-R', this.restart);
            document.querySelector('#restart').removeEventListener('click', this.restart);
            canvas.onpointerdown = null;
        });
        this.lastStatus = '';
        this.renderer.render();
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
        this.renderer.render();
        const info = arcade.info;
        const status = arcade.ended
            ? `Time's up! Score: ${info.score()} — press R or Restart.`
            : `Score: ${info.score()} · ${info.countdownActive ? `${Math.ceil(info.countdown())}s to the next pizza` : 'Catch a pizza to start the timer'}`;
        if (status !== this.lastStatus) {
            document.querySelector('#status').textContent = status;
            this.lastStatus = status;
        }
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
