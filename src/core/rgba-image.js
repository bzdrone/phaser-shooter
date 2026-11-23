// RGB/alpha extension of the Arcade image drawing contract, sharing its primitives
// and bitmap text path. Phaser only uploads this software-composited pixel surface.
import { fillRect, print } from './drawing.js';

export class RgbaImage {
    constructor(width, height) {
        if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new RangeError('Invalid surface size');
        this.width = width;
        this.height = height;
        this.data = new Uint8ClampedArray(width * height * 4);
    }
    clear() { this.data.fill(0); }
    setPixel(x, y, color) {
        x = Math.trunc(x); y = Math.trunc(y);
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
        const i = (y * this.width + x) * 4;
        const a = color[3] ?? 255, alpha = a / 255;
        if (!a) return;
        const old = this.data[i + 3] / 255, out = alpha + old * (1 - alpha);
        for (let c = 0; c < 3; c++) this.data[i + c] = (color[c] * alpha + this.data[i + c] * old * (1 - alpha)) / out;
        this.data[i + 3] = out * 255;
    }
    fillRect(x, y, width, height, color) { fillRect(this, x, y, width, height, color); }
    print(text, x, y, color, scale = 1, clip = null) { print(this, text, x, y, color, scale, clip); }
    drawIndexed(source, x, y, palette) {
        for (let sy = 0; sy < source.height; sy++) for (let sx = 0; sx < source.width; sx++) {
            const index = source.getPixel(sx, sy);
            if (!index) continue;
            const rgb = palette[index];
            this.setPixel(x + sx, y + sy, [rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255, 255]);
        }
    }
}
