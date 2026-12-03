// Arcade-derived image semantics; see THIRD_PARTY_NOTICES.md.
import { fillRect, drawLine, drawRect, drawCircle, fillCircle, drawTransparentImage, print } from './drawing.js';
export class ArcadeImage {
    #pixels;

    constructor(width, height) {
        if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
            throw new RangeError('Image dimensions must be positive integers');
        }
        this.width = width;
        this.height = height;
        this.#pixels = new Uint8Array(width * height);
    }

    static fromText(text) {
        const rows = text.trim().split(/\r?\n/).map(row => row.replace(/\s/g, ''));
        if (!rows[0]?.length || rows.some(row => row.length !== rows[0].length || !/^[.0-9a-f]+$/i.test(row))) {
            throw new TypeError('Expected equal-width rows of palette digits or dots');
        }
        const image = new ArcadeImage(rows[0].length, rows.length);
        rows.forEach((row, y) => [...row].forEach((pixel, x) =>
            image.setPixel(x, y, pixel === '.' ? 0 : parseInt(pixel, 16))));
        return image;
    }

    getPixel(x, y) {
        x = Math.trunc(x);
        y = Math.trunc(y);
        return x >= 0 && y >= 0 && x < this.width && y < this.height
            ? this.#pixels[y * this.width + x] : 0;
    }

    setPixel(x, y, color) {
        x = Math.trunc(x);
        y = Math.trunc(y);
        if (x >= 0 && y >= 0 && x < this.width && y < this.height) {
            this.#pixels[y * this.width + x] = color & 15;
        }
    }

    fill(color) { this.#pixels.fill(color & 15); }

    /** Replace one palette index with another (Arcade's image.replace). */
    replace(from, to) {
        for (let i = 0; i < this.#pixels.length; i++) if (this.#pixels[i] === (from & 15)) this.#pixels[i] = to & 15;
    }

    fillRect(x, y, width, height, color) { fillRect(this, x, y, width, height, color); }
    drawLine(x0, y0, x1, y1, color) { drawLine(this, x0, y0, x1, y1, color); }
    drawRect(x, y, width, height, color) { drawRect(this, x, y, width, height, color); }
    drawCircle(x, y, radius, color) { drawCircle(this, x, y, radius, color); }
    fillCircle(x, y, radius, color) { fillCircle(this, x, y, radius, color); }
    drawTransparentImage(source, x, y) { drawTransparentImage(this, source, x, y); }
    print(text, x, y, color = 1, scale = 1, font) { print(this, text, x, y, color, scale, null, font); }

    clone() {
        const copy = new ArcadeImage(this.width, this.height);
        copy.#pixels.set(this.#pixels);
        return copy;
    }
}
