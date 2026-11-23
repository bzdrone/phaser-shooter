import test from 'node:test';
import assert from 'node:assert/strict';
import { RgbaImage } from '../src/core/rgba-image.js';
import { SurfaceRenderer } from '../src/phaser/surface-renderer.js';

test('Phaser surface adapter uploads Arcade-composited pixels and releases resources', () => {
    const calls = [];
    const context = {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: pixels => calls.push([...pixels.data]),
    };
    const texture = { getContext: () => context, refresh: () => calls.push('refresh') };
    const image = { setOrigin: () => image, destroy: () => calls.push('destroy') };
    const scene = {
        textures: { createCanvas: () => texture, remove: () => calls.push('remove') },
        add: { image: () => image },
    };
    const surface = new RgbaImage(1, 1);
    surface.setPixel(0, 0, [100, 120, 140, 255]);
    const renderer = new SurfaceRenderer(scene, surface);
    renderer.upload();
    renderer.destroy();
    assert.deepEqual(calls, [[100, 120, 140, 255], 'refresh', 'destroy', 'remove']);
});
