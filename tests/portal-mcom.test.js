import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { MCOM_RULES } from '../src/portal/mcom.js';

const hq = (id, name, x) => ({ type: 'HQ_PlayerSpawner', id: `hq${id}`, ObjId: id, name, position: { x, y: 0, z: 0 }, InfantrySpawns: [`hq${id}/s`], linked: ['InfantrySpawns'] });
const spatial = {
    Portal_Dynamic: [
        { type: 'SpawnPoint', id: 'hq301/s', position: { x: -100, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 'hq302/s', position: { x: -80, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 'hq401/s', position: { x: 200, y: 0, z: 0 } },
        hq(301, 'TEAM_1_HQ1', -100), hq(302, 'TEAM_1_HQ2', -80), hq(401, 'TEAM_2_HQ1', 200),
        { type: 'MCOM', id: 'm', ObjId: 201, name: 'MCOM-A', position: { x: 50, y: 60, z: 0 } },
    ],
    Static: [],
};

async function create() {
    const sim = new PortalSimulation({ spatial });
    const log = [];
    sim.host.load(() => ({
        OnMCOMArmed: m => log.push(['armed', m.id]),
        OnMCOMDefused: m => log.push(['defused', m.id]),
        OnMCOMDestroyed: m => log.push(['destroyed', m.id]),
    }));
    await sim.start();
    return { sim, log, mcom: sim.world.all('MCOM')[0] };
}
const at = (sim, team, x, z = 0) => {
    const s = sim.addSoldier({ team, ai: false });
    s.alive = true; s.position = { x, y: 0, z }; s.behavior = undefined;
    return s;
};

test('an attacker who stays near an enabled MCOM arms it, and the fuse then destroys it', async () => {
    const { sim, log, mcom } = await create();
    at(sim, 1, 50);
    await sim.step(MCOM_RULES.armSeconds + 0.5);
    assert.equal(mcom.state, 'armed');
    assert.deepEqual(log, [['armed', 201]]);
    await sim.step(MCOM_RULES.fuseSeconds + 0.5);
    assert.equal(mcom.state, 'destroyed');
    assert.deepEqual(log.map(e => e[0]), ['armed', 'destroyed']);
    sim.dispose();
});

test('arming needs the attacker to stay, no defender nearby, and the MCOM enabled', async () => {
    const { sim, mcom } = await create();
    const attacker = at(sim, 1, 50);
    const defender = at(sim, 2, 52);
    await sim.step(MCOM_RULES.armSeconds + 1);
    assert.equal(mcom.state, 'idle', 'a defender nearby stops the arming');
    defender.alive = false;
    attacker.position = { x: 90, y: 0, z: 0 };
    await sim.step(MCOM_RULES.armSeconds + 1);
    assert.equal(mcom.state, 'idle', 'too far away');
    attacker.position = { x: 50, y: 0, z: 0 };
    mcom.enabled = false;
    await sim.step(MCOM_RULES.armSeconds + 1);
    assert.equal(mcom.state, 'idle', 'disabled');
    sim.dispose();
});

test('a defender who stays near an armed MCOM defuses it, and the fuse time can be set', async () => {
    const { sim, log, mcom } = await create();
    sim.host.mod.SetMCOMFuseTime(mcom, 10);
    at(sim, 1, 50);
    await sim.step(MCOM_RULES.armSeconds + 0.5);
    assert.equal(mcom.state, 'armed');
    assert.equal(mcom.fuseTime, 10);
    assert.ok(mcom.fuse <= 10 && mcom.fuse > 9, 'the fuse started from the set time');
    at(sim, 2, 51);
    await sim.step(MCOM_RULES.defuseSeconds + 0.5);
    assert.equal(mcom.state, 'idle');
    assert.ok(log.some(e => e[0] === 'defused'));
    assert.ok(!log.some(e => e[0] === 'destroyed'));
    sim.dispose();
});

test('a call on a missing object (such as EnableHQ for a sector the map lacks) does nothing and is recorded', async () => {
    const { sim } = await create();
    assert.equal(sim.host.mod.EnableHQ(undefined, false), undefined);
    assert.match(sim.host.warnings.at(-1), /EnableHQ/);
    sim.dispose();
});

test('soldiers start at the first enabled HQ of their team, which scripts can switch', async () => {
    const { sim } = await create();
    const team1 = sim.world.team(1);
    assert.deepEqual(sim.spawnPosition(team1), { x: -100, y: 0, z: 0 });
    sim.host.mod.EnableHQ(sim.world.find('HQ', 301), false);
    assert.deepEqual(sim.spawnPosition(team1), { x: -80, y: 0, z: 0 });
    assert.deepEqual(sim.spawnPosition(sim.world.team(2)), { x: 200, y: 0, z: 0 });
    sim.dispose();
});

test('simulated players fill the teams, head for enabled MCOMs and fight on their own', async () => {
    const { sim, mcom } = await create();
    sim.fillTeams(3);
    const counts = [1, 2].map(t => sim.world.players.filter(p => p.team.id === t).length);
    assert.deepEqual(counts, [3, 3]);
    const attacker = sim.world.players.find(p => p.team.id === 1);
    assert.equal(sim.objectiveGoal(attacker), mcom);
    mcom.state = 'armed'; mcom.fuse = 30;
    const defender = sim.world.players.find(p => p.team.id === 2);
    assert.equal(sim.objectiveGoal(defender), mcom, 'defenders go to the armed MCOM');
    for (const p of sim.world.players) { p.alive = true; p.position = { ...sim.spawnPosition(p.team) }; }
    mcom.state = 'idle'; // the attacker has an objective to walk to
    const before = attacker.position.x;
    await sim.step(2);
    assert.ok(attacker.position.x > before, 'the attacker moved toward the MCOM with no orders');
    sim.dispose();
});

test('a simulated defender holds a ring around an MCOM that is not armed, and closes in to defuse once it is armed', async () => {
    const { sim, mcom } = await create();
    const defender = at(sim, 2, 200);
    defender.simulated = true;
    await sim.step(60);
    const held = Math.hypot(defender.position.x - mcom.position.x, defender.position.z - mcom.position.z);
    assert.ok(held > 10 && held <= 16, `stands about 15 m away, not on it (${held.toFixed(1)} m)`);
    Object.assign(mcom, { state: 'armed', fuse: 100 }); // armed by someone, with no fight to stop the defender on the way
    await sim.step(10);
    assert.ok(Math.hypot(defender.position.x - mcom.position.x, defender.position.z - mcom.position.z) <= 4, 'the defender closed in on the armed MCOM');
});
