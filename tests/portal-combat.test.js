import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { CombatSystem, RIFLE } from '../src/portal/combat.js';

const square = (x, z, r) => [{ x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }];
const spatial = {
    Portal_Dynamic: [
        { type: 'PolygonVolume', id: 'area', points: square(100, 0, 10), height: 50 },
        { type: 'SpawnPoint', id: 'hq1/s', position: { x: -100, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 'hq2/s', position: { x: 300, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 'cp/b', position: { x: 90, y: 0, z: 5 } },
        { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: -100, y: 0, z: 0 }, InfantrySpawns: ['hq1/s'], linked: ['InfantrySpawns'] },
        { type: 'HQ_PlayerSpawner', id: 'hq2', ObjId: 2, position: { x: 300, y: 0, z: 0 }, InfantrySpawns: ['hq2/s'], linked: ['InfantrySpawns'] },
        { type: 'CapturePoint', id: 'cp', ObjId: 200, position: { x: 100, y: 0, z: 0 }, CaptureArea: 'area',
            InfantrySpawnPoints_Team1: ['cp/b'], linked: ['CaptureArea', 'InfantrySpawnPoints_Team1'] },
        { type: 'AI_Spawner', id: 'sp', ObjId: 901, position: { x: -90, y: 0, z: 0 } },
    ],
    Static: [],
};

function create() {
    const sim = new PortalSimulation({ spatial });
    const log = [];
    sim.host.load(() => ({
        OnPlayerDamaged: (victim, attacker) => log.push(['damaged', victim.name, attacker.name]),
        OnPlayerDied: (victim, killer) => log.push(['died', victim.name, killer.name]),
        OnPlayerEarnedKill: (killer, victim) => log.push(['kill', killer.name, victim.name]),
        OnPlayerDeployed: player => log.push(['deployed', player.name]),
        OnPlayerUndeploy: player => log.push(['undeploy', player.name]),
        OnPlayerLeaveGame: id => log.push(['left', id]),
    }));
    return { sim, log };
}
const place = (soldier, x) => { soldier.alive = true; soldier.health = 100; soldier.position = { x, y: 0, z: 0 }; soldier.behavior = undefined; };

test('soldiers do not shoot teammates or enemies out of range', async () => {
    const { sim, log } = create();
    const a = sim.addSoldier({ team: 1, name: 'a' }), friend = sim.addSoldier({ team: 1, name: 'f' }), far = sim.addSoldier({ team: 2, name: 'far' });
    place(a, 0); place(friend, 5); place(far, RIFLE.range + 20);
    await sim.step(10);
    assert.deepEqual(log, []);
    assert.equal(sim.combat.tracers.length, 0);
    sim.dispose();
});

test('an AI soldier stops to fight an enemy in range and eventually kills it, raising damage, died and kill events in order', async () => {
    const { sim, log } = create();
    const a = sim.addSoldier({ team: 1, name: 'a' }), b = sim.addSoldier({ team: 2, name: 'b' });
    place(a, 0); place(b, 20);
    a.behavior = { kind: 'moveTo', position: { x: 500, y: 0, z: 0 } };
    sim.human = undefined;
    await sim.step(0.1); // one tick to notice the enemy
    const start = a.position.x;
    await sim.step(0.2);
    assert.equal(a.engaging, b);
    assert.equal(a.position.x, start, 'engaged soldiers do not advance');
    for (let t = 0; t < 60 && a.alive && b.alive; t += 0.1) await sim.step(0.1);
    assert.ok(!a.alive || !b.alive, 'one of them died');
    const dead = a.alive ? 'b' : 'a', killer = a.alive ? 'a' : 'b';
    const events = log.map(e => e[0]);
    assert.ok(events.includes('damaged'));
    assert.deepEqual(log.slice(-2), [['died', dead, killer], ['kill', killer, dead]]);
    sim.dispose();
});

test('the controlled soldier shoots only while firing, at the nearest enemy', async () => {
    const { sim, log } = create();
    const you = sim.addSoldier({ team: 1, ai: false, name: 'you' });
    const near = sim.addSoldier({ team: 2, name: 'near' }), far = sim.addSoldier({ team: 2, name: 'far' });
    place(you, 0); place(near, 30); place(far, 50);
    near.behavior = far.behavior = undefined;
    sim.human = you;
    await sim.step(2);
    assert.deepEqual(log.filter(e => e[2] === 'you'), [], 'the enemies out of reach of their own engage range did not hit you');
    assert.equal(sim.combat.tracers.filter(t => t.team === 1).length, 0, 'no shots without the fire input');
    sim.firing = true;
    await sim.step(0.1);
    const shot = sim.combat.tracers.find(t => t.team === 1);
    assert.ok(shot, 'a shot was fired');
    assert.equal(shot.to.x, 30, 'at the nearest enemy');
    sim.dispose();
});

test('hit chance falls with distance and tracers age out', async () => {
    const { sim } = create();
    const combat = sim.combat;
    assert.ok(combat.hitChance(0) > combat.hitChance(30));
    assert.ok(combat.hitChance(30) > combat.hitChance(RIFLE.range));
    assert.ok(combat.hitChance(RIFLE.range) > 0);
    const a = sim.addSoldier({ team: 1, name: 'a' }), b = sim.addSoldier({ team: 2, name: 'b' });
    place(a, 0); place(b, 10);
    combat.update(0.1);
    assert.ok(combat.tracers.length >= 1);
    b.alive = false;
    combat.update(combat.tracerSeconds + 0.1);
    assert.equal(combat.tracers.length, 0);
    sim.dispose();
});

test('a dead human redeploys after the respawn delay, announced by undeploy then deployed', async () => {
    const { sim, log } = create();
    const you = sim.addSoldier({ team: 1, ai: false, name: 'you' });
    await sim.start();
    log.length = 0;
    place(you, 0);
    sim.damage(you, 1000, you);
    assert.equal(you.alive, false);
    await sim.step(sim.respawnDelay - 1);
    assert.equal(you.alive, false);
    await sim.step(1.5);
    assert.equal(you.alive, true);
    assert.equal(you.health, you.maxHealth);
    const tail = log.map(e => e[0]);
    assert.deepEqual(tail.slice(tail.indexOf('undeploy')), ['undeploy', 'deployed']);
    sim.dispose();
});

test('deploying uses a spawn point of an owned capture point, else the HQ', async () => {
    const { sim } = create();
    const team1 = sim.world.team(1);
    assert.deepEqual(sim.deployPosition(team1), { x: -100, y: 0, z: 0 });
    sim.world.find('CapturePoint', 200).owner = team1;
    assert.deepEqual(sim.deployPosition(team1), { x: 90, y: 0, z: 5 });
    assert.deepEqual(sim.deployPosition(sim.world.team(2)), { x: 300, y: 0, z: 0 });
    sim.dispose();
});

test('AI soldiers redeploy by default; with AISetUnspawnOnDead they leave the game after the spawner delay', async () => {
    const { sim, log } = create();
    const spawner = sim.world.find('Spawner', 901);
    const stays = sim.addSoldier({ team: 1, name: 'stays' }), leaves = sim.addSoldier({ team: 2, name: 'leaves' });
    stays.spawner = spawner; leaves.spawner = { unspawnOnDead: true, unspawnDelay: 2 };
    place(stays, 0); place(leaves, 400);
    sim.damage(stays, 1000, leaves);
    sim.damage(leaves, 1000, stays);
    await sim.step(1);
    assert.ok(sim.world.players.includes(leaves), 'still there before the delay');
    await sim.step(1.5);
    assert.ok(!sim.world.players.includes(leaves), 'removed after the delay');
    assert.ok(log.some(e => e[0] === 'left' && e[1] === leaves.id));
    await sim.step(sim.respawnDelay);
    assert.equal(stays.alive, true, 'redeployed');
    sim.dispose();
});

test('the combat module only needs the documented simulation surface', () => {
    const calls = [];
    const stand = {
        world: { alivePlayers: () => [] }, human: undefined, firing: false,
        damage: (...args) => calls.push(args), host: { core: { random: () => 0 } },
    };
    const combat = new CombatSystem(stand);
    combat.update(0.1);
    assert.deepEqual(calls, []);
});

test('the controlled soldier with no enemy in range fires along its facing, drawing a tracer that hits only what is on the line', async () => {
    const { sim } = create();
    const you = sim.addSoldier({ team: 1, ai: false, name: 'you' });
    place(you, 0);
    sim.human = you;
    sim.firing = true;
    you.rotation = { x: 0, y: Math.PI / 2, z: 0 }; // facing +x
    await sim.step(0.1);
    const shot = sim.combat.tracers.find(t => t.team === 1);
    assert.ok(shot, 'a shot with nothing to aim at');
    assert.ok(Math.abs(shot.to.x - RIFLE.range) < 1e-6 && Math.abs(shot.to.z) < 1e-6 && !shot.hit);

    sim.firing = false;
    await sim.step(1);
    const enemy = sim.addSoldier({ team: 2, name: 'enemy' }), aside = sim.addSoldier({ team: 2, name: 'aside' });
    place(enemy, 20); place(aside, 40); aside.position.z = 5; // out of the engage range of nobody, off the line
    enemy.behavior = aside.behavior = undefined;
    sim.combat.nearestEnemy = () => undefined; // as if neither were in range, so only the facing shot applies
    sim.combat.tracers = [];
    sim.firing = true;
    for (let i = 0; i < 10; i++) { sim.host.core.random = () => 0; await sim.step(0.1); }
    assert.ok(enemy.health < 100, 'the enemy on the line was hit');
    assert.equal(aside.health, 100, 'the one off the line was not');
    sim.dispose();
});
