import { SpriteFlag } from '../core/runtime.js';

/** Render through a Phaser Scene's Graphics API; physics stays in the core. */
export class PhaserRenderer {
    constructor(scene, runtime, palette) {
        if (!Array.isArray(palette) || palette.length !== 16 ||
            !palette.every(color => Number.isInteger(color) && color >= 0 && color <= 0xffffff)) {
            throw new TypeError('Expected 16 RGB integer palette entries');
        }
        this.runtime = runtime;
        this.palette = palette.slice();
        this.graphics = scene.add.graphics();
    }

    render() {
        this.graphics.clear();
        const sprites = this.runtime.snapshot().sort((a, b) => a.z - b.z);
        for (const sprite of sprites) {
            if (sprite.isFlagSet(SpriteFlag.Invisible)) continue;
            for (let y = 0; y < sprite.height; y++) {
                for (let x = 0; x < sprite.width; x++) {
                    const color = sprite.image.getPixel(x, y);
                    if (!color) continue;
                    this.graphics.fillStyle(this.palette[color], 1);
                    this.graphics.fillRect(Math.floor(sprite.left) + x, Math.floor(sprite.top) + y, 1, 1);
                }
            }
        }
    }

    destroy() { this.graphics.destroy(); }
}
