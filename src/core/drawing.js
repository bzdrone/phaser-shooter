// Selective Arcade image drawing/text port. Microsoft MIT notice: see THIRD_PARTY_NOTICES.md.
import { font8 } from './font8.js';

export function fillRect(image, x, y, width, height, color) {
    const right = Math.min(image.width, Math.floor(x + width));
    const bottom = Math.min(image.height, Math.floor(y + height));
    for (let py = Math.max(0, Math.floor(y)); py < bottom; py++)
        for (let px = Math.max(0, Math.floor(x)); px < right; px++) image.setPixel(px, py, color);
}

export function drawTransparentImage(target, source, x, y) {
    for (let sy = 0; sy < source.height; sy++) for (let sx = 0; sx < source.width; sx++) {
        const color = source.getPixel(sx, sy);
        if (color) target.setPixel(Math.trunc(x) + sx, Math.trunc(y) + sy, color);
    }
}

// Arcade's column-major glyph bits and newline advancement; fractional scaling is
// an extension for native-sized Portal UI text, not PXT font-metric parity.
export function print(image, text, x, y, color = 1, scale = 1, clip = null, font = font8) {
    const origin = x;
    for (const char of String(text)) {
        if (char === '\n') { x = origin; y += font.charHeight * scale + 2; continue; }
        if (char.codePointAt(0) < 32) continue;
        const glyph = font.glyph(char.codePointAt(0));
        for (let gx = 0; gx < font.charWidth; gx++) for (let gy = 0; gy < font.charHeight; gy++) {
            if (!(glyph[gx] & (1 << gy))) continue;
            const left = Math.floor(x + gx * scale), top = Math.floor(y + gy * scale);
            const right = Math.floor(x + (gx + 1) * scale), bottom = Math.floor(y + (gy + 1) * scale);
            for (let py = top; py < bottom; py++) for (let px = left; px < right; px++) {
                if (!clip || (px >= clip.x && py >= clip.y && px < clip.x + clip.width && py < clip.y + clip.height)) image.setPixel(px, py, color);
            }
        }
        x += font.charWidth * scale;
    }
}
