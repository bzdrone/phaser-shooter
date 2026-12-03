import test from 'node:test';
import assert from 'node:assert/strict';
import { propFootprint } from '../src/portal/props.js';
import { PortalSimulation } from '../src/portal/simulation.js';

// Objects a script creates at runtime with mod.SpawnObject: props with a size are drawn and solid, interact points, AI spawners and
// world icons are found by the mod.Get* lookups, and everything can be moved and removed again.

const sizes = {
    Wall: { x: 4, y: 3, z: 1 },
    Tile: { x: 20, y: 0, z: 20, cx: 10, cz: 10 }, // a flat floor tile whose origin is at one corner
};
const spatial = { Portal_Dynamic: [
    { type: 'SpawnPoint', id: 's', position: { x: 0, y: 0, z: 0 } },
    { type: 'HQ_PlayerSpawner', id: 'hq', ObjId: 1, position: { x: 0, y: 0, z: 0 }, InfantrySpawns: ['s'], linked: ['InfantrySpawns'] },
], Static: [] };

const newSim = () => new PortalSimulation({ spatial, propSizes: sizes });
const mod = sim => sim.host.mod;

test('a model whose origin is at a corner is drawn where its middle is, and scales with the spawn', () => {
    const prop = propFootprint({ position: { x: 100, y: 0, z: 50 } }, sizes.Tile, 'Tile', 0.25);
    assert.deepEqual(prop.center, { x: 102.5, z: 52.5 });
    assert.equal(prop.hx, 2.5);
    assert.equal(prop.blocks, false, 'a flat tile is walked over');
});

test('a spawned wall is solid until it is unspawned', () => {
    const sim = newSim();
    const wall = mod(sim).SpawnObject('Wall', { x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    assert.equal(sim.props.length, 1);
    assert.equal(sim.propIndex.blocked(10, 0), true, 'inside the wall');
    assert.equal(sim.propIndex.blocked(14, 0), false, 'clear of it');
    assert.equal(sim.propIndex.clear({ x: 0, z: 0 }, { x: 20, z: 0 }), false, 'a tall wall stops shots');
    mod(sim).UnspawnObject(wall);
    assert.equal(sim.props.length, 0);
    assert.equal(sim.propIndex.blocked(10, 0), false);
    assert.equal(sim.propIndex.clear({ x: 0, z: 0 }, { x: 20, z: 0 }), true);
    mod(sim).UnspawnObject(wall); // a second unspawn is ignored
    assert.equal(sim.host.errors.length, 0);
});

test('scale applies to the footprint and to what it blocks', () => {
    const sim = newSim();
    mod(sim).SpawnObject('Wall', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 2, y: 2, z: 2 });
    assert.equal(sim.propIndex.blocked(3.5, 0), true, 'a 4 m wall at scale 2 is 8 m wide: 3.5 m is inside');
    assert.equal(sim.props[0].height, 6);
});

test('a type with no model size is not drawn, and the first one is reported once', () => {
    const sim = newSim();
    mod(sim).SpawnObject('Mystery', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    mod(sim).SpawnObject('Mystery', { x: 5, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    assert.equal(sim.props.length, 0);
    assert.equal(sim.host.warnings.filter(w => w.includes('Mystery')).length, 1);
});

test('a sound or effect object spawned by a script is accepted without a report', () => {
    const sim = newSim();
    for (const type of ['SFX_Beep_OneShot2D', 'VFX_Sparks', 'FX_Smoke']) mod(sim).SpawnObject(type, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    assert.equal(sim.props.length, 0);
    assert.deepEqual(sim.host.warnings, []);
});

test('spawned interact points, spawners and icons are found, move, and go away', () => {
    const sim = newSim();
    const m = mod(sim);
    const point = m.SpawnObject('InteractPoint', { x: 5, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    const spawner = m.SpawnObject('AI_Spawner', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    const icon = m.SpawnObject('WorldIcon', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    assert.equal(m.GetInteractPoint(m.GetObjId(point)), point);
    assert.equal(m.GetSpawner(m.GetObjId(spawner)), spawner);
    assert.equal(m.GetWorldIcon(m.GetObjId(icon)), icon);
    assert.equal(sim.world.nextRuntimeId > 100000, true);

    const soldier = sim.addSoldier({ team: 1, ai: false });
    soldier.alive = true;
    soldier.position = { x: 5, y: 0, z: 1 };
    assert.equal(sim.nearbyInteractPoint(soldier), point, 'a spawned interact point can be used');
    m.SetObjectTransform(point, m.CreateTransform(m.CreateVector(50, 0, 0), m.CreateVector(0, 0, 0)));
    assert.deepEqual(m.GetObjectPosition(point), { x: 50, y: 0, z: 0 });
    assert.equal(sim.nearbyInteractPoint(soldier), undefined, 'moved out of reach');

    m.UnspawnObject(point);
    assert.equal(m.GetInteractPoint(m.GetObjId(point)), undefined);
    assert.equal(sim.host.errors.length, 0);
});

test('a world icon keeps the text, colour and visibility the script gives it', () => {
    const sim = newSim();
    const m = mod(sim);
    const icon = m.SpawnObject('WorldIcon', { x: 1, y: 0, z: 2 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    m.SetWorldIconText(icon, m.Message('Found {}', 'a sword'));
    m.SetWorldIconColor(icon, m.CreateVector(1, 0.5, 0));
    m.EnableWorldIconImage(icon, true);
    m.EnableWorldIconText(icon, false);
    assert.equal(icon.text, 'Found a sword', 'a message is turned into its text');
    assert.deepEqual(icon.color, { x: 1, y: 0.5, z: 0 });
    assert.equal(icon.imageVisible, true);
    assert.equal(icon.textVisible, false);
    m.SetObjectTransform(icon, m.CreateTransform(m.CreateVector(9, 3, 9), m.CreateVector(0, 0, 0)));
    assert.deepEqual(icon.position, { x: 9, y: 3, z: 9 });
    m.SetWorldIconText(undefined, 'ignored'); // no such icon: nothing happens
    assert.equal(sim.host.errors.length, 0);
});

test('moving a spawned prop moves its footprint', () => {
    const sim = newSim();
    const m = mod(sim);
    const wall = m.SpawnObject('Wall', { x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    m.SetObjectTransform(wall, m.CreateTransform(m.CreateVector(40, 0, 0), m.CreateVector(0, 0, 0)));
    assert.equal(sim.propIndex.blocked(10, 0), false);
    assert.equal(sim.propIndex.blocked(40, 0), true);
    assert.equal(sim.props.length, 1);
});

test('UnspawnAllAIsFromAISpawner removes that spawner\'s bots and pending requests, and no others', async () => {
    const sim = newSim();
    const m = mod(sim);
    const a = m.SpawnObject('AI_Spawner', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    const b = m.SpawnObject('AI_Spawner', { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    sim.load(() => ({}));
    m.SpawnAIFromAISpawner(a, m.Message('x'), m.GetTeam(2));
    m.SpawnAIFromAISpawner(a, m.Message('y'), m.GetTeam(2));
    m.SpawnAIFromAISpawner(b, m.Message('z'), m.GetTeam(2));
    await sim.spawnRequestedBots();
    assert.equal(sim.world.players.filter(p => p.ai).length, 3);
    m.SpawnAIFromAISpawner(a, m.Message('pending'), m.GetTeam(2)); // not spawned yet
    m.UnspawnAllAIsFromAISpawner(a);
    await sim.spawnRequestedBots();
    assert.deepEqual(sim.world.players.filter(p => p.ai).map(p => p.spawner), [b]);
});
