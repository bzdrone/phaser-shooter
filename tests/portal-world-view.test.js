import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { ConquestHud } from '../src/portal/hud.js';
import { PALETTE } from '../src/core/palette.js';
import { PIXELS_PER_METRE, UI_WIDTH, WorldView, ZOOM_SIZES } from '../src/portal/world-view.js';
import { createSoldierImage } from '../src/shooter/engine.js';

const square = (x, z, r) => [{ x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }];
const spatial = {
    Portal_Dynamic: [
        { type: 'PolygonVolume', id: 'combat', points: square(0, 0, 100), height: 100 },
        { type: 'PolygonVolume', id: 'area', points: square(20, 0, 8), height: 50 },
        { type: 'CombatArea', id: 'ca', CombatVolume: 'combat', linked: ['CombatVolume'], position: { x: 0, y: 0, z: 0 } },
        { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: -90, y: 0, z: 0 } },
        { type: 'CapturePoint', id: 'cp', ObjId: 200, position: { x: 20, y: 0, z: 0 }, CaptureArea: 'area', linked: ['CaptureArea'] },
    ],
    Static: [],
};
const rgb = index => [PALETTE[index] >> 16 & 255, PALETTE[index] >> 8 & 255, PALETTE[index] & 255];
const at = (view, x, y) => [...view.surface.data.slice((y * view.width + x) * 4, (y * view.width + x) * 4 + 3)];

function setup() {
    const sim = new PortalSimulation({ spatial });
    const you = sim.addSoldier({ team: 1, ai: false, name: 'you' });
    you.alive = true; you.position = { x: 0, y: 0, z: 0 };
    sim.human = you;
    return { sim, you, view: new WorldView(sim) };
}

test('the zoom steps scale to the 1920 wide UI reference by whole factors', () => {
    for (const [width, height] of ZOOM_SIZES) {
        assert.equal(UI_WIDTH % width, 0);
        assert.equal(height * (UI_WIDTH / width), 1080);
    }
    const { sim, view } = setup();
    assert.equal(view.scale, 8);
    view.resize(...ZOOM_SIZES[0]);
    assert.equal(view.scale, 12);
    sim.dispose();
});

test('the camera follows the controlled soldier at 4 pixels per metre and holds still while it is down', () => {
    const { sim, you, view } = setup();
    view.render();
    assert.deepEqual(view.project(you.position), { x: 120, y: 67 });
    you.position = { x: 10, y: 0, z: -5 };
    view.render();
    assert.deepEqual(view.project(you.position), { x: 120, y: 67 }, 'still at the centre');
    assert.deepEqual(view.project({ x: 11, y: 0, z: -5 }), { x: 120 + PIXELS_PER_METRE, y: 67 });
    you.alive = false;
    you.position = { x: 50, y: 0, z: 50 };
    view.render();
    assert.deepEqual(view.camera, { x: 10, z: -5 }, 'the camera stays where the soldier fell');
    sim.dispose();
});

test('soldiers use the deathmatch sprites: your white helmet stripe, team colours, the same palette', () => {
    const { sim, view } = setup();
    const red = sim.addSoldier({ team: 2, name: 'red' }), blue = sim.addSoldier({ team: 1, name: 'blue' });
    red.alive = blue.alive = true;
    red.position = { x: 12, y: 0, z: 0 };
    blue.position = { x: -12, y: 0, z: 0 };
    view.render();
    const sprite = createSoldierImage({ human: true });
    assert.deepEqual(at(view, 120 - 4 + 3, 67 - 4), rgb(1), 'white stripe on the top row of your sprite');
    assert.equal(sprite.getPixel(3, 0), 1);
    const redPixel = view.project(red.position);
    assert.deepEqual(at(view, redPixel.x - 4 + 3, redPixel.y - 4 + 1), rgb(2), 'red soldiers are palette red');
    const bluePixel = view.project(blue.position);
    assert.deepEqual(at(view, bluePixel.x - 4 + 3, bluePixel.y - 4 + 1), rgb(8), 'blue soldiers are palette blue');
    sim.dispose();
});

test('ground is the floor tile inside the combat area and black outside it', () => {
    const { sim, you, view } = setup();
    view.render();
    const inside = view.floorColor(30, 30);
    assert.ok([11, 12].includes(inside));
    assert.deepEqual(at(view, 30, 30), rgb(inside));
    you.position = { x: 100 + 20, y: 0, z: 0 }; // the camera is now 20 m beyond the east edge
    view.render();
    assert.deepEqual(at(view, 239, 10), [0, 0, 0], 'outside the combat area');
    assert.deepEqual(at(view, 5, 10), rgb(view.floorColor(5, 10)), 'inside the combat area');
    sim.dispose();
});

test('capture flags show the owner and the capture progress', () => {
    const { sim, view } = setup();
    const point = sim.world.find('CapturePoint', 200);
    const centre = () => view.project(point.position);
    const bannerPixel = () => at(view, centre().x + 4, centre().y - 13);
    view.render();
    assert.deepEqual(bannerPixel(), rgb(11), 'neutral banner');
    point.owner = sim.world.team(2); point.progressTeam = point.owner; point.progress = 1;
    view.render();
    assert.deepEqual(bannerPixel(), rgb(2), 'red banner');
    const barPixel = i => at(view, centre().x - 5 + i, centre().y - 15 - 4);
    assert.deepEqual(barPixel(11), rgb(2), 'full progress bar');
    point.owner = sim.world.team(1); point.progressTeam = point.owner; point.progress = 0.5;
    view.render();
    assert.deepEqual(bannerPixel(), rgb(8), 'blue banner');
    assert.deepEqual(barPixel(2), rgb(8));
    assert.notDeepEqual(barPixel(10), rgb(8), 'half full');
    sim.dispose();
});

test('shots travel as small projectiles in the deathmatch shot colours', () => {
    const { sim, view } = setup();
    sim.combat.tracers.push({ from: { x: 10, y: 0, z: -10 }, to: { x: 10, y: 0, z: 10 }, team: 1, hit: true, age: sim.combat.tracerSeconds / 2 });
    sim.combat.tracers.push({ from: { x: -10, y: 0, z: 5 }, to: { x: 10, y: 0, z: 5 }, team: 2, hit: false, age: sim.combat.tracerSeconds / 2 });
    view.render();
    assert.deepEqual(at(view, 120 + 40 - 1, 67 - 1), rgb(5), 'blue shots are yellow, halfway between shooter and target');
    assert.deepEqual(at(view, 120, 67 + 20 - 1), rgb(3), 'red shots are pink');
    sim.dispose();
});

test('the HUD stand-in is built from Portal UI widgets and shows tickets and health', () => {
    const { sim, you } = setup();
    const hud = new ConquestHud(sim);
    const label = name => sim.ui.messageText(sim.ui.widgets.find(w => w.name === name).message);
    const visible = name => sim.ui.widgets.find(w => w.name === name).visible;
    hud.update();
    assert.equal(label('hud-you'), 'HP 100');
    assert.equal(visible('hud-blue') || visible('hud-red'), false, 'no tickets until the script sets a score');
    sim.scores.set(sim.world.team(1), 0);
    hud.update();
    assert.equal(visible('hud-blue') && visible('hud-red'), true);
    assert.equal(label('hud-blue'), 'BLUE 0');
    sim.scores.set(sim.world.team(1), 1474.4);
    sim.scores.set(sim.world.team(2), 1500);
    you.health = 37.2;
    hud.update();
    assert.equal(label('hud-blue'), 'BLUE 1474');
    assert.equal(label('hud-red'), 'RED 1500');
    assert.equal(label('hud-you'), 'HP 37');
    you.alive = false; you.health = 0; you.diedAt = sim.time;
    hud.update();
    assert.match(label('hud-you'), /^DOWN · redeploying in 5$/);
    assert.ok(sim.ui.widgets.filter(w => w.name.startsWith('hud-')).every(w => w.parent === sim.ui.root), 'ordinary root widgets');
    sim.dispose();
});
