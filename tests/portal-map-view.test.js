import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { MapView } from '../src/portal/map-view.js';

const square = (x, z, r) => [{ x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }];
const spatial = {
    Portal_Dynamic: [
        { type: 'PolygonVolume', id: 'combat', name: 'combat', points: [{ x: -200, y: 0, z: -100 }, { x: 400, y: 0, z: -100 }, { x: 400, y: 0, z: 100 }, { x: -200, y: 0, z: 100 }], height: 100 },
        { type: 'PolygonVolume', id: 'area', name: 'area', points: square(100, 0, 20), height: 50 },
        { type: 'CombatArea', id: 'ca', CombatVolume: 'combat', linked: ['CombatVolume'], position: { x: 0, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 's1', position: { x: -150, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 's2', position: { x: 350, y: 0, z: 0 } },
        { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: -150, y: 0, z: 0 }, InfantrySpawns: ['s1'], linked: ['InfantrySpawns'] },
        { type: 'HQ_PlayerSpawner', id: 'hq2', ObjId: 2, position: { x: 350, y: 0, z: 0 }, InfantrySpawns: ['s2'], linked: ['InfantrySpawns'] },
        { type: 'CapturePoint', id: 'cp', ObjId: 200, position: { x: 100, y: 0, z: 0 }, CaptureArea: 'area', linked: ['CaptureArea'] },
    ],
    Static: [],
};
const pixel = (view, p) => {
    const { x, y } = view.project(p);
    const i = (Math.round(y) * view.surface.width + Math.round(x)) * 4;
    return [...view.surface.data.slice(i, i + 4)];
};

test('the view fits the combat area into the surface and projects both ways', () => {
    const sim = new PortalSimulation({ spatial });
    const view = new MapView(sim, { width: 1000, height: 500, margin: 50 });
    const a = view.project({ x: -200, z: -100 }), b = view.project({ x: 400, z: 100 });
    assert.ok(a.x >= 50 - 1e-9 && a.y >= 50 - 1e-9 && b.x <= 950 + 1e-9 && b.y <= 450 + 1e-9);
    assert.equal(Math.round(view.scale * 1000), Math.round((900 / 600) * 1000));
    const world = view.unproject(view.project({ x: 123, z: -45 }));
    assert.ok(Math.abs(world.x - 123) < 1e-9 && Math.abs(world.z + 45) < 1e-9);
    sim.dispose();
});

test('an empty map cannot be shown', () => {
    const sim = new PortalSimulation({ spatial: { Portal_Dynamic: [] } });
    assert.throws(() => new MapView(sim), /no objects/);
    sim.dispose();
});

test('rendering draws capture point ownership, progress, soldiers and the controlled soldier', () => {
    const sim = new PortalSimulation({ spatial });
    const view = new MapView(sim, { width: 1000, height: 500, margin: 50 });
    const point = sim.world.find('CapturePoint', 200);
    const blue = sim.addSoldier({ team: 1, ai: false }), red = sim.addSoldier({ team: 2 });
    blue.alive = red.alive = true;
    blue.position = { x: 0, y: 0, z: 40 };
    red.position = { x: 200, y: 0, z: -40 };
    sim.human = blue;
    const near = { x: 100 + 9 / view.scale, y: 0, z: 0 }; // inside the disc, away from the label
    view.render();
    assert.deepEqual(pixel(view, near), [20, 28, 36, 255], 'a neutral point without progress is an empty dark disc');
    assert.deepEqual(pixel(view, blue.position).slice(0, 3), [64, 160, 255]);
    assert.deepEqual(pixel(view, red.position).slice(0, 3), [255, 84, 72]);
    point.owner = sim.world.team(2); point.progressTeam = point.owner; point.progress = 1;
    view.render();
    assert.deepEqual(pixel(view, near).slice(0, 3), [255, 84, 72], 'owned by red');
    point.owner = sim.world.team(0); point.progressTeam = sim.world.team(1); point.progress = 0.5;
    view.render();
    const left = { x: 100 - 9 / view.scale, y: 0, z: 0 }, right = { x: 100 + 9 / view.scale, y: 0, z: 0 };
    assert.deepEqual(pixel(view, right).slice(0, 3), [64, 160, 255], 'half captured: the right half is filled');
    assert.notDeepEqual(pixel(view, left).slice(0, 3), [64, 160, 255], 'the left half is not');
    red.alive = false;
    view.render();
    assert.notDeepEqual(pixel(view, red.position).slice(0, 3), [255, 84, 72], 'dead soldiers are not drawn');
    sim.dispose();
});

test('the controlled soldier moves at about 6 m/s along the input, diagonals are not faster', async () => {
    const sim = new PortalSimulation({ spatial });
    const human = sim.addSoldier({ team: 1, ai: false });
    sim.human = human;
    await sim.start();
    const start = { ...human.position };
    sim.input.x = 1;
    await sim.step(2);
    assert.ok(Math.abs(human.position.x - start.x - 12) < 1e-6);
    const before = { ...human.position };
    sim.input.x = 1; sim.input.z = 1;
    await sim.step(1);
    assert.ok(Math.abs(Math.hypot(human.position.x - before.x, human.position.z - before.z) - 6) < 1e-6);
    sim.input.x = 0; sim.input.z = 0;
    const rest = { ...human.position };
    await sim.step(1);
    assert.deepEqual(human.position, rest);
    sim.dispose();
});

test('zooming keeps the point under the pointer fixed, stays within the whole map and the closest zoom, and pans', () => {
    const sim = new PortalSimulation({ spatial: { Portal_Dynamic: [
        { type: 'PolygonVolume', id: 'v', points: [{ x: 0, y: 0, z: 0 }, { x: 600, y: 0, z: 0 }, { x: 600, y: 0, z: 200 }, { x: 0, y: 0, z: 200 }], height: 10 },
        { type: 'CombatArea', id: 'c', CombatVolume: 'v', linked: ['CombatVolume'] },
    ] } });
    const view = new MapView(sim, { width: 1000, height: 500, margin: 50 });
    const fit = view.scale, pixel = { x: 700, y: 120 };
    const before = view.unproject(pixel);
    view.zoomAt(pixel, 2);
    assert.equal(view.scale, fit * 2);
    const after = view.unproject(pixel);
    assert.ok(Math.abs(after.x - before.x) < 1e-9 && Math.abs(after.z - before.z) < 1e-9);
    view.zoomAt(pixel, 1e6);
    assert.equal(view.scale, view.maxScale);
    view.zoomAt(pixel, 1e-6);
    assert.equal(view.scale, fit);
    assert.deepEqual(view.offset, view.fit.offset);
    view.zoomAt(pixel, 2);
    const moved = view.project({ x: 0, z: 0 });
    view.pan(30, -10);
    assert.equal(view.project({ x: 0, z: 0 }).x, moved.x + 30);
    view.resetView();
    assert.equal(view.scale, fit);
    sim.dispose();
});
