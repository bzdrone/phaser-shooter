import test from 'node:test';
import assert from 'node:assert/strict';
import { ArcadeImage } from '../src/core/image.js';
import { RgbaImage } from '../src/core/rgba-image.js';
import { PortalUI, UIAnchor } from '../src/portal/ui.js';

const v = (x, y, z = 0) => ({ x, y, z });

test('Arcade shapes, transparent blits and font8 text share the RGB drawing path', () => {
    const image = new ArcadeImage(30, 16);
    image.fillRect(-2, -2, 4, 4, 2);
    assert.equal(image.getPixel(1, 1), 2);
    assert.equal(image.getPixel(2, 1), 0);
    const glyph = new ArcadeImage(6, 8);
    glyph.print('A', 0, 0, 1);
    assert.equal(glyph.getPixel(0, 3), 1, 'font8 A first column 0x78');
    assert.equal(glyph.getPixel(0, 0), 0);
    image.drawTransparentImage(glyph, 4, 0);
    assert.equal(image.getPixel(4, 3), 1);
    const rgba = new RgbaImage(30, 16);
    rgba.print('A', 4, 0, [255, 255, 255, 255]);
    const blit = new RgbaImage(30, 16);
    blit.drawIndexed(glyph, 4, 0, [0, 0xffffff]);
    assert.deepEqual(rgba.data, blit.data, 'same glyph pixels on indexed and RGBA surfaces');
    rgba.setPixel(4, 3, [0, 0, 0, 128]);
    assert.equal(rgba.data[(3 * 30 + 4) * 4], 127, 'source-over alpha compositing');
});

test('nine anchors, inward edge offsets, parent-relative layout and visibility', () => {
    const ui = new PortalUI();
    const api = ui.api;
    const positions = [[0, 0], [910, 0], [1820, 0], [0, 515], [910, 515], [1820, 515], [0, 1030], [910, 1030], [1820, 1030]];
    Object.values(UIAnchor).forEach((anchor, index) => {
        api.AddUIText(anchor, v(0, 0), v(100, 50), anchor, 'x');
        const box = ui.layout(api.FindUIWidgetWithName(anchor));
        assert.deepEqual([box.x, box.y], positions[index]);
    });
    api.AddUIContainer('panel', v(20, 30), v(700, 300), UIAnchor.TopRight);
    const parent = api.FindUIWidgetWithName('panel');
    api.AddUIText('child', v(10, 20), v(100, 40), UIAnchor.BottomRight, parent, true, 0,
        v(0, 0), 0, api.UIBgFill.None, 'child', 24, v(1, 1, 1), 1, UIAnchor.TopLeft);
    const child = api.FindUIWidgetWithName('child', parent);
    assert.deepEqual(ui.layout(child), { x: 1790, y: 270, width: 100, height: 40, visible: true });
    api.SetUIWidgetVisible(parent, false);
    assert.equal(ui.layout(child).visible, false);
    assert.throws(() => api.SetUIWidgetParent(parent, child), /cycle/);
    api.DeleteUIWidget(parent);
    assert.throws(() => api.FindUIWidgetWithName('child'), /not found/);
});

test('score panel rendering, label updates, text alignment, depth and clipping', () => {
    const ui = new PortalUI({ width: 100, height: 60 });
    const api = ui.api;
    api.AddUIText('text', v(0, 0), v(50, 20), UIAnchor.Center, api.GetUIRoot(), true, 2,
        v(0, 0), 0.85, api.UIBgFill.Solid, 'A', 8, v(1, 1, 1), 1, UIAnchor.Center);
    const widget = api.FindUIWidgetWithName('text');
    assert.equal(ui.render(), true);
    assert.equal(ui.render(), false, 'unchanged pixels are not uploaded');
    const before = ui.surface.data.slice();
    api.SetUITextLabel(widget, 'B');
    ui.render();
    assert.notDeepEqual(ui.surface.data, before);
    api.SetUITextAnchor(widget, UIAnchor.TopLeft);
    ui.render();
    const x = 27, y = 22;
    assert.equal(ui.surface.data[((y + 1) * 100 + x + 2) * 4], 255, 'B uses independent top-left text anchor');
    api.SetUIWidgetVisible(widget, false);
    ui.render();
    assert.ok(ui.surface.data.every(value => value === 0));
    api.SetUIWidgetVisible(widget, true);
    api.SetUITextLabel(widget, 'A'.repeat(80));
    ui.render();
    assert.equal(ui.surface.data[(30 * 100 + 80) * 4 + 3], 0, 'long text is clipped to widget');
    api.AddUIContainer('cover', v(0, 0), v(100, 60), UIAnchor.TopLeft, api.GetUIRoot(), true, 0, v(1, 0), 1, api.UIBgFill.Solid);
    api.SetUIWidgetDepth(api.FindUIWidgetWithName('cover'), 10);
    ui.render();
    assert.deepEqual([...ui.surface.data.slice(0, 4)], [255, 0, 0, 255]);
});

test('display input maps back through uniform scaling and letterboxing', () => {
    const ui = new PortalUI();
    assert.deepEqual(ui.fromDisplay(500, 400, { x: 0, y: 0, width: 1000, height: 800 }), { x: 960, y: 540 });
});
