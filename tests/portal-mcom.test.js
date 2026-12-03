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

// Simulated players spread over the active MCOMs instead of all heading for the nearest one.
const twoMcoms = { Portal_Dynamic: [
    { type: 'SpawnPoint', id: 's1', position: { x: -100, y: 0, z: 0 } }, { type: 'SpawnPoint', id: 's2', position: { x: 300, y: 0, z: 0 } },
    hq(301, 'TEAM_1_HQ1', -100), hq(401, 'TEAM_2_HQ1', 300),
    { type: 'MCOM', id: 'a', ObjId: 201, position: { x: 50, y: 0, z: -40 } },
    { type: 'MCOM', id: 'b', ObjId: 202, position: { x: 60, y: 0, z: 40 } },
], Static: [] };
async function squads(perTeam = 8) {
    const sim = new PortalSimulation({ spatial: twoMcoms });
    await sim.start();
    const [a, b] = sim.world.all('MCOM').sort((x, y) => x.id - y.id);
    const team = id => Array.from({ length: perTeam }, () => { const s = at(sim, id, id === 1 ? -100 : 300, 5); s.simulated = true; return s; });
    return { sim, a, b, attackers: team(1), defenders: team(2) };
}
const active = sim => sim.world.all('MCOM').filter(m => m.enabled && m.state !== 'destroyed');
const split = (sim, team, a, b) => {
    const plan = sim.mcomAssignments(team, active(sim));
    return [[...plan.values()].filter(m => m === a).length, [...plan.values()].filter(m => m === b).length];
};

test('simulated players split evenly over MCOMs that are both still to be armed', async () => {
    const { sim, a, b } = await squads(8);
    assert.deepEqual(split(sim, sim.world.team(1), a, b), [4, 4], 'attackers');
    assert.deepEqual(split(sim, sim.world.team(2), a, b), [4, 4], 'defenders');
    sim.dispose();
});

test('once one MCOM is armed most defenders go to defuse it, most attackers go to arm the other, and some stay to protect it', async () => {
    const { sim, a, b } = await squads(8);
    Object.assign(a, { state: 'armed', fuse: 20 });
    const [defendersAtA, defendersAtB] = split(sim, sim.world.team(2), a, b);
    assert.ok(defendersAtA >= 5 && defendersAtB >= 1, `defenders: ${defendersAtA} to the armed one, ${defendersAtB} stay at the other`);
    const [attackersAtA, attackersAtB] = split(sim, sim.world.team(1), a, b);
    assert.ok(attackersAtB > attackersAtA && attackersAtA >= 2, `attackers: ${attackersAtA} protect the armed one, ${attackersAtB} go to arm the other`);
    sim.dispose();
});

test('with one MCOM left everyone heads for it, and a plan is kept until the MCOMs or the players change', async () => {
    const { sim, a, b } = await squads(6);
    const first = sim.mcomAssignments(sim.world.team(1), active(sim));
    assert.equal(sim.mcomAssignments(sim.world.team(1), active(sim)), first, 'the same plan while nothing changes');
    a.state = 'destroyed';
    const after = sim.mcomAssignments(sim.world.team(1), active(sim));
    assert.notEqual(after, first);
    assert.deepEqual([...new Set(after.values())], [b], 'everyone heads for the one that is left');
    sim.dispose();
});

test('simulated players walk to the MCOM they were given', async () => {
    const { sim, a, b, attackers } = await squads(8);
    for (const defender of sim.world.players.filter(p => p.team.id === 2)) defender.alive = false; // no fight on the way
    await sim.step(45);
    const near = mcom => attackers.filter(p => Math.hypot(p.position.x - mcom.position.x, p.position.z - mcom.position.z) <= 5).length;
    assert.ok(near(a) >= 3 && near(b) >= 3, `attackers at the two MCOMs: ${near(a)} and ${near(b)}`);
    sim.dispose();
});
