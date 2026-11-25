import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { NEAR_PLAYER_OFFSET, healHuman, respawnHuman, teleportTargets, teleportTo } from '../src/portal/debug.js';

const square = (x, z, r) => [{ x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }];
const spatial = {
    Portal_Dynamic: [
        { type: 'PolygonVolume', id: 'a', points: square(100, 0, 10), height: 50 },
        { type: 'PolygonVolume', id: 'b', points: square(300, 50, 10), height: 50 },
        { type: 'SpawnPoint', id: 's1', position: { x: -100, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 's2', position: { x: 400, y: 0, z: 0 } },
        { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: -100, y: 0, z: 0 }, InfantrySpawns: ['s1'], linked: ['InfantrySpawns'] },
        { type: 'HQ_PlayerSpawner', id: 'hq2', ObjId: 2, position: { x: 400, y: 0, z: 0 }, InfantrySpawns: ['s2'], linked: ['InfantrySpawns'] },
        { type: 'CapturePoint', id: 'cpA', ObjId: 200, position: { x: 100, y: 0, z: 0 }, CaptureArea: 'a', linked: ['CaptureArea'] },
        { type: 'CapturePoint', id: 'cpB', ObjId: 201, position: { x: 300, y: 0, z: 50 }, CaptureArea: 'b', linked: ['CaptureArea'] },
    ],
    Static: [],
};

function setup() {
    const sim = new PortalSimulation({ spatial });
    sim.host.load(() => ({}));
    const you = sim.addSoldier({ team: 1, ai: false, name: 'you' });
    you.alive = true; you.position = { x: 250, y: 0, z: 40 };
    sim.human = you;
    return { sim, you };
}

test('targets are sorted nearest first, with distances from the controlled soldier', () => {
    const { sim } = setup();
    const near = sim.addSoldier({ team: 2, name: 'near' }), far = sim.addSoldier({ team: 1, name: 'far' }), dead = sim.addSoldier({ team: 2, name: 'dead' });
    near.alive = far.alive = true; dead.alive = false;
    near.position = { x: 260, y: 0, z: 40 };
    far.position = { x: -50, y: 0, z: 0 };
    dead.position = { x: 250, y: 0, z: 41 };
    const { points, hqs, players } = teleportTargets(sim);
    assert.deepEqual(points.map(p => p.label), ['Point B', 'Point A'], 'point B is nearer than A');
    assert.ok(Math.abs(points[0].distance - Math.hypot(50, 10)) < 1e-9);
    assert.deepEqual(hqs.map(h => h.label), ['HQ 2', 'HQ 1']);
    assert.deepEqual(players.map(p => p.label), ['near', 'far'], 'no self, no dead players');
    assert.equal(players[0].team, 2);
    assert.equal(players[0].ai, true);
    assert.equal(players[0].health, 100);
    sim.dispose();
});

test('capture point letters follow ObjId order, whatever the distance order', () => {
    const { sim } = setup();
    const { points } = teleportTargets(sim);
    assert.equal(points.find(p => p.object.id === 200).label, 'Point A');
    assert.equal(points.find(p => p.object.id === 201).label, 'Point B');
    sim.dispose();
});

test('targets include the owner and progress of capture points', () => {
    const { sim } = setup();
    const a = sim.world.find('CapturePoint', 200);
    a.owner = sim.world.team(2); a.progressTeam = a.owner; a.progress = 1;
    const target = teleportTargets(sim).points.find(p => p.label === 'Point A');
    assert.equal(target.team, 2);
    assert.equal(target.progress, 1);
    sim.dispose();
});

test('teleporting to a point lands on it; to a player lands a few metres away; dead soldiers cannot teleport', () => {
    const { sim, you } = setup();
    const other = sim.addSoldier({ team: 2, name: 'other' });
    other.alive = true; other.position = { x: 0, y: 0, z: 0 };
    let targets = teleportTargets(sim);
    assert.equal(teleportTo(sim, targets.points.find(p => p.label === 'Point A')), true);
    assert.deepEqual(you.position, { x: 100, y: 0, z: 0 });
    targets = teleportTargets(sim);
    assert.equal(teleportTo(sim, targets.players[0]), true);
    assert.deepEqual(you.position, { x: NEAR_PLAYER_OFFSET.x, y: 0, z: NEAR_PLAYER_OFFSET.z });
    you.alive = false;
    assert.equal(teleportTo(sim, targets.points[0]), false);
    assert.equal(teleportTo(sim, undefined), false);
    sim.dispose();
});

test('teleporting onto a capture point puts the soldier on it for the capture rules', async () => {
    const { sim, you } = setup();
    teleportTo(sim, teleportTargets(sim).points.find(p => p.label === 'Point A'));
    await sim.step(0.2);
    assert.ok(sim.world.find('CapturePoint', 200).present.includes(you));
    sim.dispose();
});

test('respawn redeploys the soldier at once, healing and announcing it', async () => {
    const { sim, you } = setup();
    const seen = [];
    sim.host.events.OnPlayerUndeploy = () => seen.push('undeploy');
    sim.host.events.OnPlayerDeployed = () => seen.push('deployed');
    you.alive = false; you.health = 0; you.diedAt = sim.time;
    assert.equal(await respawnHuman(sim), true);
    assert.equal(you.alive, true);
    assert.equal(you.health, you.maxHealth);
    assert.equal(you.diedAt, undefined);
    assert.deepEqual(seen, ['deployed']);
    assert.deepEqual(you.position, { x: -100, y: 0, z: 0 }, 'at the HQ when the team owns no point');
    sim.dispose();
});

test('heal restores health only to a live soldier', () => {
    const { sim, you } = setup();
    you.health = 12;
    assert.equal(healHuman(sim), true);
    assert.equal(you.health, 100);
    you.alive = false; you.health = 0;
    assert.equal(healHuman(sim), false);
    assert.equal(you.health, 0);
    sim.dispose();
});

test('with no controlled soldier, the actions do nothing and targets are measured from the origin', async () => {
    const sim = new PortalSimulation({ spatial });
    assert.equal(teleportTo(sim, { position: { x: 1, y: 0, z: 1 }, kind: 'point' }), false);
    assert.equal(healHuman(sim), false);
    assert.equal(await respawnHuman(sim), false);
    assert.equal(teleportTargets(sim).points.length, 2);
    sim.dispose();
});

test('teleporting to a ground position moves the controlled soldier there, only while alive and for finite positions', async () => {
    const { teleportToPosition } = await import('../src/portal/debug.js');
    const human = { alive: true, position: { x: 1, y: 5, z: 2 } };
    const sim = { human };
    assert.equal(teleportToPosition(sim, { x: 40, z: -30 }), true);
    assert.deepEqual(human.position, { x: 40, y: 5, z: -30 });
    assert.equal(teleportToPosition(sim, { x: NaN, z: 0 }), false);
    human.alive = false;
    assert.equal(teleportToPosition(sim, { x: 0, z: 0 }), false);
    assert.equal(teleportToPosition({}, { x: 0, z: 0 }), false);
});

test('interact points are teleport targets, named by the map, nearest first, with whether they are enabled', async () => {
    const { PortalSimulation } = await import('../src/portal/simulation.js');
    const sim = new PortalSimulation({ spatial: { Portal_Dynamic: [
        { type: 'InteractPoint', name: 'CashRegister_02/InteractPoint_Shop', ObjId: 1, position: { x: 10, y: 0, z: 0 } },
        { type: 'InteractPoint', name: 'Test', ObjId: 66, position: { x: 100, y: 0, z: 0 } }] } });
    sim.human = sim.addSoldier({ team: 1, ai: false, name: 'You' });
    sim.human.alive = true;
    sim.human.position = { x: 0, y: 0, z: 0 };
    sim.world.find('InteractPoint', 66).enabled = false;
    const { interacts } = teleportTargets(sim);
    assert.deepEqual(interacts.map(t => [t.label, t.enabled]), [['InteractPoint_Shop', true], ['Test', false]]);
    assert.equal(teleportTo(sim, interacts[0]), true);
    assert.equal(sim.nearbyInteractPoint(sim.human)?.id, 1);
    sim.dispose();
});
