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

const players = [{ type: 'Player', id: 1, ai: false, team: { type: 'Team', id: 1 } }, { type: 'Player', id: 2, ai: false, team: { type: 'Team', id: 2 } }];

function buttonUi(options = {}) {
    const ui = new PortalUI({ width: 200, height: 100, ...options });
    const api = ui.api;
    const A = UIAnchor;
    api.AddUIContainer('panel', v(0, 0), v(200, 100), A.TopLeft, api.GetUIRoot(), true, 0, v(0, 0, 0), 1, api.UIBgFill.Solid);
    const panel = api.FindUIWidgetWithName('panel');
    // the long button form: base, disabled, pressed, hover and focused colours and alphas
    api.AddUIButton('buy', v(10, 10), v(80, 40), A.TopLeft, panel, true, 0, v(1, 0.5, 0), 1, api.UIBgFill.Solid, true,
        v(0.5, 0.5, 0.5), 1, v(0.1, 0.1, 0.1), 0.5, v(0.25, 0.25, 0.25), 1, v(1, 1, 1), 1, v(1, 1, 1), 1);
    return { ui, api, panel, buy: api.FindUIWidgetWithName('buy', panel) };
}

test('buttons send ButtonUp on a click in input mode, and only then', () => {
    const { ui, api, buy } = buttonUi();
    const events = [];
    ui.onButtonEvent = (widget, event) => events.push([api.GetUIWidgetName(widget), event]);
    ui.pointerDown(20, 20); ui.pointerUp(20, 20);
    assert.deepEqual(events, [], 'no clicks until input mode is enabled');
    api.EnableUIInputMode(true);
    ui.pointerMove(20, 20); ui.pointerDown(20, 20);
    assert.equal(ui.buttonState(buy), 'pressed');
    ui.pointerUp(20, 20);
    assert.deepEqual(events, [['buy', 'ButtonUp']], 'ButtonUp only by default');
    api.EnableUIButtonEvent(buy, api.UIButtonEvent.HoverIn, true);
    api.EnableUIButtonEvent(buy, api.UIButtonEvent.ButtonDown, true);
    ui.pointerMove(150, 80); ui.pointerMove(20, 20); ui.pointerDown(20, 20); ui.pointerUp(20, 20);
    assert.deepEqual(events.slice(1), [['buy', 'HoverIn'], ['buy', 'ButtonDown'], ['buy', 'ButtonUp']]);
    ui.pointerDown(20, 20); ui.pointerMove(150, 80); ui.pointerUp(150, 80);
    assert.equal(events.length, 5, 'releasing off the button is not a click');
    api.SetUIButtonEnabled(buy, false);
    ui.pointerDown(20, 20); ui.pointerUp(20, 20);
    assert.equal(events.length, 5, 'a disabled button sends nothing');
    assert.equal(ui.click('buy'), false);
    api.SetUIButtonEnabled(buy, true);
    api.EnableUIInputMode(false);
    assert.equal(ui.click('buy'), false, 'no clicks outside input mode');
});

test('buttons draw with their state colour times their own colour, and the dump lists them', () => {
    const { ui, api, buy } = buttonUi();
    ui.render();
    const at = (x, y) => [...ui.surface.data.slice((y * 200 + x) * 4, (y * 200 + x) * 4 + 4)];
    assert.deepEqual(at(20, 20), [128, 64, 0, 255].map(n => Math.round(n)), 'base: 0.5 of the button colour');
    api.EnableUIInputMode(true);
    ui.pointerMove(20, 20); ui.render();
    assert.deepEqual(at(20, 20), [255, 128, 0, 255], 'hover: the button colour itself');
    api.SetUIButtonEnabled(buy, false); ui.render();
    assert.ok(at(20, 20)[0] < 128 && at(20, 20)[0] > 0, 'disabled is darker than base (translucent over the panel)');
    const dump = ui.dump();
    assert.match(dump, /buy \[button\] · 10,10 80x40 · Solid 1,0.5,0 a1 · button disabled/);
    assert.match(dump, /^\$root 200x100 \(input mode\)/);
});

test('a widget made for a player or a team is drawn only for the controlled soldier', () => {
    let viewer = players[0];
    const ui = new PortalUI({ width: 100, height: 50,
        receiver: target => (target.type === 'Team' ? target === viewer.team : target === viewer), viewer: () => `${viewer.id}:${viewer.team.id}` });
    const api = ui.api;
    api.AddUIContainer('mine', v(0, 0), v(50, 50), UIAnchor.TopLeft, api.GetUIRoot(), true, 0, v(1, 0, 0), 1, api.UIBgFill.Solid, players[0]);
    api.AddUIContainer('theirs', v(50, 0), v(50, 50), UIAnchor.TopLeft, api.GetUIRoot(), true, 0, v(0, 1, 0), 1, api.UIBgFill.Solid, players[1]);
    api.AddUIContainer('team2', v(50, 0), v(50, 25), UIAnchor.TopLeft, api.GetUIRoot(), true, 0, v(0, 0, 1), 1, api.UIBgFill.Solid, players[1].team);
    api.AddUIButton('child', v(0, 0), v(10, 10), UIAnchor.TopLeft, api.FindUIWidgetWithName('theirs'), true, 0, v(1, 1, 1), 1, api.UIBgFill.Solid, true,
        v(1, 1, 1), 1, v(1, 1, 1), 1, v(1, 1, 1), 1, v(1, 1, 1), 1, v(1, 1, 1), 1);
    ui.render();
    const px = (x, y) => [...ui.surface.data.slice((y * 100 + x) * 4, (y * 100 + x) * 4 + 4)];
    assert.deepEqual(px(10, 10), [255, 0, 0, 255]);
    assert.deepEqual(px(60, 10)[3], 0, 'another player\'s widget and its children are not drawn');
    assert.equal(ui.layout(api.FindUIWidgetWithName('child')).visible, false);
    api.EnableUIInputMode(true);
    assert.equal(ui.hit(52, 2), undefined, 'and cannot be clicked');
    assert.match(ui.dump(), /theirs .*hidden \(parent or receiver\).* for player 2/);
    viewer = players[1];   // the viewer changes (a team change, say): the UI redraws
    assert.equal(ui.render(), true);
    assert.deepEqual(px(60, 10), [0, 0, 255, 255]);
    assert.deepEqual(px(10, 10)[3], 0);
    api.EnableUIInputMode(true, players[0]);
    api.EnableUIInputMode(false, players[0]);
    assert.equal(ui.inputMode, true, 'input mode for another player does not change this viewer');
});

test('images draw labelled placeholders; gradients fade; outlines are hollow; weapon images take a package or a receiver', () => {
    const ui = new PortalUI({ width: 100, height: 60 });
    const api = ui.api;
    const A = UIAnchor;
    api.AddUIContainer('grad', v(0, 0), v(100, 10), A.TopLeft, api.GetUIRoot(), true, 0, v(1, 1, 1), 1, api.UIBgFill.GradientLeft);
    api.AddUIContainer('box', v(0, 10), v(40, 40), A.TopLeft, api.GetUIRoot(), true, 0, v(1, 1, 1), 1, api.UIBgFill.OutlineThin);
    api.AddUIWeaponImage('gun', v(50, 10), v(40, 40), A.TopLeft, 'AK_4D', api.GetUIRoot(), undefined, players[0]);
    api.AddUIGadgetImage('gadget', v(50, 10), v(10, 10), A.TopLeft, 'Medkit', api.GetUIRoot());
    api.AddUIImage('icon', v(0, 0), v(10, 10), A.BottomLeft, api.UIImageType.SelfHeal);
    const gun = api.FindUIWidgetWithName('gun');
    assert.deepEqual([gun.item, gun.target, gun.package], ['AK_4D', players[0], undefined]);
    ui.render();
    const alpha = (x, y) => ui.surface.data[(y * 100 + x) * 4 + 3];
    assert.ok(alpha(0, 2) > alpha(60, 2) && alpha(60, 2) > alpha(99, 2), 'GradientLeft is opaque at the left edge');
    assert.equal(alpha(20, 30), 0, 'an outline leaves the middle empty');
    assert.equal(alpha(20, 10), 255);
    assert.match(ui.dump(), /gun \[image Weapon AK_4D\]/);
    assert.match(ui.dump(), /icon \[image SelfHeal\]/);
});

test('the interact key reaches OnPlayerInteract for a nearby enabled point, and UI input mode blocks it', async () => {
    const { PortalSimulation } = await import('../src/portal/simulation.js');
    const sim = new PortalSimulation({ spatial: { Portal_Dynamic: [
        { type: 'InteractPoint', name: 'shop', ObjId: 1, position: { x: 0, y: 0, z: 0 } },
        { type: 'InteractPoint', name: 'far', ObjId: 2, position: { x: 50, y: 0, z: 0 } }] } });
    const seen = [];
    sim.load(mod => ({
        OnPlayerInteract: (player, point) => { seen.push(mod.GetObjId(point)); mod.EnableUIInputMode(true, player); },
    }));
    sim.human = sim.addSoldier({ team: 1, ai: false, name: 'You' });
    sim.human.alive = true;
    sim.human.position = { x: 40, y: 0, z: 0 };
    assert.equal(sim.nearbyInteractPoint(sim.human), undefined, 'out of reach');
    sim.human.position = { x: 1, y: 0, z: 1 };
    assert.equal(sim.interact(), true);
    await sim.host.scheduler.advance(0);
    assert.deepEqual(seen, [1]);
    assert.equal(sim.ui.inputMode, true, 'the script turned UI input mode on for the controlled soldier');
    assert.equal(sim.interact(), false, 'no interacting while the pointer drives the UI');
    sim.ui.api.EnableUIInputMode(false);
    sim.host.api.EnableInteractPoint(sim.world.find('InteractPoint', 1), false);
    assert.equal(sim.interact(), false, 'a disabled point does nothing');
    assert.deepEqual(sim.host.errors, []);
});
