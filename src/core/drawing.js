// Selective Arcade image drawing/text port. Microsoft MIT notice: see THIRD_PARTY_NOTICES.md.
import { font8 } from './font8.js';

export function fillRect(image, x, y, width, height, color) {
    const right = Math.min(image.width, Math.floor(x + width));
    const bottom = Math.min(image.height, Math.floor(y + height));
    for (let py = Math.max(0, Math.floor(y)); py < bottom; py++)
        for (let px = Math.max(0, Math.floor(x)); px < right; px++) image.setPixel(px, py, color);
}

// ImageMethods packs coordinates into signed, clamped 16-bit pairs before drawing.
const packedCoordinate = n => Math.max(-30000, Math.min(30000, n | 0));

export function drawLine(image, x0, y0, x1, y1, color) {
    x0 = packedCoordinate(x0); y0 = packedCoordinate(y0);
    x1 = packedCoordinate(x1); y1 = packedCoordinate(y1);
    if (x1 < x0) return drawLine(image, x1, y1, x0, y0, color);
    const w = x1 - x0, h = y1 - y0;
    if (h === 0) return fillRect(image, x0, y0, w + 1, 1, color);
    if (w === 0) return fillRect(image, x0, Math.min(y0, y1), 1, Math.abs(h) + 1, color);
    if (x1 < 0 || x0 >= image.width) return;
    if (x0 < 0) { y0 -= Math.trunc(h * x0 / w); x0 = 0; }
    if (x1 >= image.width) { y1 += Math.trunc(h * (image.width - 1 - x1) / w); x1 = image.width - 1; }
    if (y0 < y1) {
        if (y0 >= image.height || y1 < 0) return;
        if (y0 < 0) { x0 -= Math.trunc(w * y0 / h); y0 = 0; }
        if (y1 >= image.height) { x1 += Math.trunc(w * (image.height - 1 - y1) / h); y1 = image.height - 1; }
    } else {
        if (y1 >= image.height || y0 < 0) return;
        if (y1 < 0) { x1 -= Math.trunc(w * y1 / h); y1 = 0; }
        if (y0 >= image.height) { x0 += Math.trunc(w * (image.height - 1 - y0) / h); y0 = image.height - 1; }
    }
    const low = (ax, ay, bx, by) => {
        let dx = bx - ax, dy = by - ay, yi = 1;
        if (dy < 0) { yi = -1; dy = -dy; }
        let error = 2 * dy - dx, y = ay;
        for (let x = ax; x <= bx; x++) {
            image.setPixel(x, y, color);
            if (error > 0) { y += yi; error -= 2 * dx; }
            error += 2 * dy;
        }
    };
    const high = (ax, ay, bx, by) => {
        let dx = bx - ax, dy = by - ay, xi = 1;
        if (dx < 0) { xi = -1; dx = -dx; }
        let error = 2 * dx - dy, x = ax;
        for (let y = ay; y <= by; y++) {
            image.setPixel(x, y, color);
            if (error > 0) { x += xi; error -= 2 * dy; }
            error += 2 * dx;
        }
    };
    if (Math.abs(h) < w) low(x0, y0, x1, y1);
    else if (h < 0) high(x1, y1, x0, y0);
    else high(x0, y0, x1, y1);
}

export function drawRect(image, x, y, width, height, color) {
    if (width === 0 || height === 0) return;
    width--; height--;
    drawLine(image, x, y, x + width, y, color);
    drawLine(image, x, y, x, y + height, color);
    drawLine(image, x + width, y + height, x + width, y, color);
    drawLine(image, x + width, y + height, x, y + height, color);
}

export function drawCircle(image, cx, cy, radius, color) {
    cx |= 0; cy |= 0; radius |= 0;
    if (radius < 0) return;
    let x = 0, y = radius, d = 3 - 2 * radius;
    while (y >= x) {
        for (const [px, py] of [[cx+x,cy+y],[cx-x,cy+y],[cx+x,cy-y],[cx-x,cy-y],
            [cx+y,cy+x],[cx-y,cy+x],[cx+y,cy-x],[cx-y,cy-x]]) image.setPixel(px, py, color);
        x++;
        if (d > 0) { y--; d += 4 * (x - y) + 10; }
        else d += 4 * x + 6;
    }
}

export function fillCircle(image, cx, cy, radius, color) {
    cx = packedCoordinate(cx); cy = packedCoordinate(cy); radius |= 0;
    let x = radius - 1, y = 0, dx = 1, dy = 1, error = dx - 2 * radius;
    while (x >= y) {
        fillRect(image, cx + x, cy - y, 1, 1 + 2 * y, color);
        fillRect(image, cx + y, cy - x, 1, 1 + 2 * x, color);
        fillRect(image, cx - x, cy - y, 1, 1 + 2 * y, color);
        fillRect(image, cx - y, cy - x, 1, 1 + 2 * x, color);
        if (error <= 0) { y++; error += dy; dy += 2; }
        else { x--; dx += 2; error += dx - 2 * radius; }
    }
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
