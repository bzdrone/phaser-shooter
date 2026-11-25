import test from 'node:test';
import assert from 'node:assert/strict';
import { PhaserUIRenderer } from '../src/phaser/ui-phaser.js';
import { PortalUI, UIAnchor } from '../src/portal/ui.js';

// A stand-in for the parts of a Phaser scene the renderer uses; every call is recorded.
function fakeScene() {
    const made = [];
    const make = (kind, extra = {}) => {
        const object = { kind, calls: [], destroyed: false, visible: true, depth: 0, text: '', width: 0, style: {}, x: 0, y: 0, ...extra };
        const wrapper = new Proxy(object, {
            get: (target, key) => {
                if (key in target) return target[key];
                return (...args) => {
                    target.calls.push([key, ...args]);
                    if (key === 'setVisible') target.visible = args[0];
                    if (key === 'setDepth') target.depth = args[0];
                    if (key === 'setText') { target.text = args[0]; target.width = args[0].length * 10; }
                    if (key === 'setFontSize') { target.style.fontSize = args[0]; target.width = target.text.length * parseInt(args[0]) * 0.5; }
                    if (key === 'setPosition') [target.x, target.y] = args;
                    if (key === 'destroy') target.destroyed = true;
                    return wrapper;
                };
            },
        });
        made.push(object);
        return wrapper;
    };
    return { made, add: { graphics: () => make('graphics'), text: () => make('text') } };
}
const v = (x, y, z = 0) => ({ x, y, z });

test('the Phaser renderer makes one fill and one text per widget, hides, fits long text and cleans up', () => {
    const scene = fakeScene();
    const ui = new PortalUI({ width: 400, height: 200 });
    ui.renderer = new PhaserUIRenderer(scene);
    const api = ui.api;
    api.AddUIText('title', v(0, 0), v(100, 40), UIAnchor.TopLeft, api.GetUIRoot(), true, 0, v(0, 0, 0), 1, api.UIBgFill.Solid,
        'A long title that does not fit', 40, v(1, 1, 1), 1, UIAnchor.Center);
    api.AddUIContainer('panel', v(0, 50), v(100, 40), UIAnchor.TopLeft, api.GetUIRoot(), true, 0, v(1, 0, 0), 1, api.UIBgFill.GradientLeft);
    assert.equal(ui.render(), true);
    const [fillA, textA, fillB] = scene.made;
    assert.deepEqual([fillA.kind, textA.kind, fillB.kind], ['graphics', 'text', 'graphics']);
    assert.equal(textA.text, 'A long title that does not fit');
    assert.ok(parseInt(textA.style.fontSize) < 40, 'text wider than its widget is drawn smaller');
    assert.ok(fillB.calls.some(([name]) => name === 'fillGradientStyle'), 'gradient fill');
    assert.ok(fillB.depth > fillA.depth, 'later widgets are drawn on top');
    api.SetUIWidgetVisible(api.FindUIWidgetWithName('title'), false);
    ui.render();
    assert.equal(textA.visible, false);
    api.DeleteUIWidget(api.FindUIWidgetWithName('panel'));
    ui.render();
    assert.equal(fillB.destroyed, true, 'deleted widgets lose their Phaser objects');
    assert.match(ui.renderer.dump(), /title \[text\] gfx depth/);
    ui.renderer.destroy();
    assert.equal(fillA.destroyed && textA.destroyed, true);
});
