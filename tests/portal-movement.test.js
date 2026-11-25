import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { createWorldApi } from '../src/portal/api.js';

const square = (x, z, r) => [{ x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }];
const point = (id, objId, x) => ({ type: 'CapturePoint', id, ObjId: objId, position: { x, y: 0, z: 0 }, CaptureArea: `${id}/area`, linked: ['CaptureArea'] });
const spatial = {
    Portal_Dynamic: [
        { type: 'PolygonVolume', id: 'near/area', points: square(50, 0, 10), height: 50 },
        { type: 'PolygonVolume', id: 'far/area', points: square(200, 0, 10), height: 50 },
        { type: 'SpawnPoint', id: 'hq1/s', position: { x: 0, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 'hq2/s', position: { x: 300, y: 0, z: 0 } },
        { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: 0, y: 0, z: 0 }, InfantrySpawns: ['hq1/s'], linked: ['InfantrySpawns'] },
        { type: 'HQ_PlayerSpawner', id: 'hq2', ObjId: 2, position: { x: 300, y: 0, z: 0 }, InfantrySpawns: ['hq2/s'], linked: ['InfantrySpawns'] },
        point('near', 200, 50),
        point('far', 201, 200),
    ],
    Static: [],
};

async function create() {
    const sim = new PortalSimulation({ spatial });
    sim.host.load(() => ({}));
    await sim.start();
    return sim;
}
const soldier = (sim, team, x, z = 0) => {
    const s = sim.addSoldier({ team });
    s.alive = true;
    s.position = { x, y: 0, z };
    return s;
};

test('a battlefield soldier walks to the nearest capture point its team does not hold, captures it, then moves on', async () => {
    const sim = await create();
    const s = soldier(sim, 1, 0);
    s.behavior = { kind: 'battlefield' };
    const [near, far] = sim.world.all('CapturePoint');
    await sim.step(10);
    assert.ok(Math.abs(s.position.x - 50) < 10, `at ${s.position.x}`); // on the near point, capturing
    assert.equal(near.owner, sim.world.team(0));
    await sim.step(10);
    assert.equal(near.owner, sim.world.team(1));
    await sim.step(30);
    assert.ok(Math.abs(s.position.x - 200) < 10, `then at ${s.position.x}`); // moved on to the far point
    assert.equal(far.owner, sim.world.team(0));
    sim.dispose();
});

test('a battlefield soldier moves on to the next point once the first is held, and idles when everything is held', async () => {
    const sim = await create();
    const [near, far] = sim.world.all('CapturePoint');
    sim.capture.setOwner(near, sim.world.team(1));
    const s = soldier(sim, 1, 0);
    s.behavior = { kind: 'battlefield' };
    assert.equal(sim.battlefieldTarget(s), far);
    sim.capture.setOwner(far, sim.world.team(1));
    assert.equal(sim.battlefieldTarget(s), undefined);
    const before = { ...s.position };
    await sim.step(2);
    assert.deepEqual(s.position, before);
    sim.dispose();
});

test('soldiers have a velocity and face their movement, or the enemy they are shooting', async () => {
    const sim = await create();
    const s = soldier(sim, 1, 0);
    s.behavior = { kind: 'moveTo', position: { x: 0, y: 0, z: 100 } };
    await sim.step(1);
    assert.ok(Math.abs(s.velocity.z - 5) < 1e-6 && Math.abs(s.velocity.x) < 1e-6);
    assert.ok(Math.abs(s.rotation.y) < 1e-6); // facing +z
    const api = createWorldApi(sim.world, sim);
    assert.equal(api.GetSoldierState(s, 'GetLinearVelocity'), s.velocity);

    s.behavior = undefined;
    const enemy = soldier(sim, 2, 20, 0);
    enemy.behavior = undefined;
    await sim.step(0.2); // combat picks the target after the first move
    assert.ok(s.engaging);
    const toEnemy = Math.atan2(enemy.position.x - s.position.x, enemy.position.z - s.position.z);
    assert.ok(Math.abs(s.rotation.y - toEnemy) < 1e-6); // facing the enemy, not the way it was walking
    sim.dispose();
});

test('soldiers on the same spot are pushed apart', async () => {
    const sim = await create();
    const a = soldier(sim, 1, 10), b = soldier(sim, 1, 10);
    await sim.step(0.1);
    const gap = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
    assert.ok(gap >= 0.8 - 1e-9, `gap ${gap}`);
    sim.dispose();
});

test('reading the position of a missing object (such as the closest player of a team with nobody alive) does not throw', async () => {
    const sim = await create();
    const api = createWorldApi(sim.world, { ...sim, host: sim.host });
    const nobody = api.ClosestPlayerTo({ x: 0, y: 0, z: 0 }, sim.world.team(2));
    assert.equal(nobody, undefined);
    assert.deepEqual(api.GetObjectPosition(nobody), { x: 0, y: 0, z: 0 });
    assert.deepEqual(api.GetObjectRotation(nobody), { x: 0, y: 0, z: 0 });
    assert.equal(sim.host.warnings.length, 2);
    const s = soldier(sim, 1, 5);
    assert.equal(api.GetObjectPosition(s), s.position);
    assert.equal(sim.host.warnings.length, 2);
    sim.dispose();
});
