import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { composite, encodePng } from '../tools/render-portal-map.mjs';

test('encodePng writes a valid RGBA PNG of the given pixels', () => {
    const pixels = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 9, 9, 9, 255]);
    const png = encodePng(2, 2, pixels);
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(png.readUInt32BE(16), 2);
    assert.equal(png.readUInt32BE(20), 2);
    const idat = png.indexOf('IDAT');
    const length = png.readUInt32BE(idat - 4);
    const raw = zlib.inflateSync(png.subarray(idat + 4, idat + 4 + length));
    // each scanline starts with filter byte 0
    assert.deepEqual([...raw], [0, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 0, 255, 255, 9, 9, 9, 255]);
});

test('composite scales the world up by a whole factor and blends the UI over it', () => {
    const world = { width: 2, height: 1, data: new Uint8ClampedArray([100, 100, 100, 255, 10, 20, 30, 255]) };
    const ui = { width: 4, height: 2, data: new Uint8ClampedArray(4 * 2 * 4) };
    ui.data.set([200, 0, 0, 255], 0); // top-left pixel is opaque UI
    const out = composite(world, ui);
    assert.deepEqual([...out.slice(0, 4)], [200, 0, 0, 255]);
    assert.deepEqual([...out.slice(4, 8)], [100, 100, 100, 255]);
    assert.deepEqual([...out.slice(8, 12)], [10, 20, 30, 255]);
    assert.deepEqual([...out.slice(28, 32)], [10, 20, 30, 255], 'rows are repeated too');
    assert.throws(() => composite({ width: 3, height: 1, data: new Uint8ClampedArray(12) }, ui), /whole factor/);
});
