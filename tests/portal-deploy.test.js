import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';

const spatial = {
    Portal_Dynamic: [
        { type: 'SpawnPoint', id: 'hq1/s', position: { x: 0, y: 0, z: 0 } },
        { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: 0, y: 0, z: 0 }, InfantrySpawns: ['hq1/s'], linked: ['InfantrySpawns'] },
    ],
    Static: [],
};

async function create(events = {}) {
    const sim = new PortalSimulation({ spatial });
    const log = [];
    sim.host.load(() => ({
        OnPlayerDeployed: p => log.push(['deployed', p.name]),
        OnPlayerUndeploy: p => log.push(['undeploy', p.name]),
        ...events,
    }));
    return { sim, log, mod: sim.host.mod };
}
const human = (sim, name = 'you') => sim.addSoldier({ team: 1, ai: false, name });

test('with deploying switched off in OnGameModeStarted, players wait until they are deployed by the script', async () => {
    const { sim, log, mod } = await create({ OnGameModeStarted: () => mod.EnableAllPlayerDeploy(false) });
    const a = human(sim, 'a'), b = human(sim, 'b');
    await sim.start();
    assert.equal(a.alive || b.alive, false, 'nobody deployed on their own');
    mod.DeployPlayer(a);
    await sim.step(0.1);
    assert.equal(a.alive, true);
    assert.equal(b.alive, false, 'only the one the script deployed');
    assert.deepEqual(log, [['deployed', 'a']]);
    sim.dispose();
});

test('switching deploying back on lets waiting players deploy after the redeploy time', async () => {
    const { sim, mod } = await create();
    const a = human(sim);
    await sim.start();
    sim.damage(a, 1000);
    mod.EnableAllPlayerDeploy(false);
    await sim.step(10);
    assert.equal(a.alive, false, 'no respawn while deploying is off');
    mod.EnableAllPlayerDeploy(true);
    await sim.step(0.2);
    assert.equal(a.alive, true, 'deploys once allowed again');
    sim.dispose();
});

test('EnablePlayerDeploy holds back one player, and EnableAllPlayerDeploy replaces per-player settings', async () => {
    const { sim, mod } = await create();
    const a = human(sim, 'a'), b = human(sim, 'b');
    await sim.start();
    sim.damage(a, 1000); sim.damage(b, 1000);
    mod.EnablePlayerDeploy(a, false);
    await sim.step(6);
    assert.equal(b.alive, true);
    assert.equal(a.alive, false);
    mod.EnableAllPlayerDeploy(true);
    await sim.step(0.2);
    assert.equal(a.alive, true, 'the global setting applies to everyone');
    sim.dispose();
});

test('AI are not held back by deploy settings', async () => {
    const { sim, mod } = await create();
    const bot = sim.addSoldier({ team: 2, name: 'bot' });
    await sim.start();
    mod.EnableAllPlayerDeploy(false);
    sim.damage(bot, 1000);
    await sim.step(6);
    assert.equal(bot.alive, true);
    sim.dispose();
});

test('SetRedeployTime overrides the delay for one player, between 0 and 60 seconds', async () => {
    const { sim, mod } = await create();
    const fast = human(sim, 'fast'), slow = human(sim, 'slow');
    await sim.start();
    mod.SetRedeployTime(fast, 1);
    mod.SetRedeployTime(slow, 500);
    assert.equal(slow.redeployTime, 60, 'capped at 60 s');
    sim.damage(fast, 1000); sim.damage(slow, 1000);
    await sim.step(2);
    assert.equal(fast.alive, true);
    assert.equal(slow.alive, false);
    sim.dispose();
});

test('an undeployed human goes back to the deploy screen and deploys again; DeployPlayer on a living player does nothing', async () => {
    const { sim, log, mod } = await create();
    const a = human(sim);
    await sim.start();
    mod.UndeployPlayer(a);
    assert.equal(a.alive, false);
    await sim.step(6);
    assert.equal(a.alive, true);
    assert.equal(log.filter(e => e[0] === 'undeploy').length, 1, 'announced once');
    const before = log.length;
    mod.DeployPlayer(a);
    await sim.step(0.1);
    assert.equal(log.length, before);
    sim.dispose();
});

test('mod.SpawnPlayerFromSpawnPoint called from OnPlayerUndeploy deploys the player at that spawner once', async () => {
    const spatial = { Portal_Dynamic: [
        { type: 'HQ_PlayerSpawner', name: 'TEAM_1_HQ', ObjId: 1, position: { x: 0, y: 0, z: 0 }, InfantrySpawns: [] },
        { type: 'PlayerSpawner', name: 'Jail', ObjId: 5000, position: { x: 500, y: 74, z: -26 }, SpawnPoints: ['a'], linked: ['SpawnPoints'] },
        { type: 'SpawnPoint', name: 'a', id: 'a', position: { x: 505, y: 74, z: -24 } }] };
    const sim = new PortalSimulation({ spatial });
    const deployed = [];
    sim.load(mod => ({
        OnPlayerUndeploy: player => { mod.SpawnPlayerFromSpawnPoint(player, 5000); },
        OnPlayerDeployed: player => { deployed.push({ ...player.position }); },
    }));
    const player = sim.addSoldier({ team: 1, ai: false, name: 'You' });
    sim.human = player;
    await sim.start();
    assert.equal(deployed.length, 1);
    sim.damage(player, 1000);
    await sim.step(6);
    assert.equal(player.alive, true, 'sent to the jail');
    assert.deepEqual([player.position.x, player.position.y, player.position.z], [505, 74, -24]);
    assert.equal(deployed.length, 2, 'deployed once, not twice');
    sim.host.api.SpawnPlayerFromSpawnPoint(player, 5000);
    assert.equal(deployed.length, 2, 'a living player is not redeployed');
    sim.host.api.SpawnPlayerFromSpawnPoint(sim.addSoldier({ team: 1 }), 424242);
    assert.ok(sim.host.warnings.some(w => /no such spawn point/.test(w)));
    sim.dispose();
});

test('a person who could not deploy when the match started deploys once deploying is switched on', async () => {
    const { sim, log, mod } = await create({ OnGameModeStarted: () => mod.EnableAllPlayerDeploy(false) });
    const a = human(sim, 'a');
    await sim.start();
    await sim.step(5);
    assert.equal(a.alive, false, 'still waiting while deploying is off');
    mod.EnableAllPlayerDeploy(true);
    await sim.step(0.1);
    assert.equal(a.alive, true);
    assert.deepEqual(log, [['deployed', 'a']], 'deployed once');
    await sim.step(5);
    assert.deepEqual(log, [['deployed', 'a']], 'and not again');
    sim.dispose();
});

test('UndeployPlayer makes an AI soldier leave the game whether it is alive or lying dead, and a person who is down just waits', async () => {
    const { sim, log, mod } = await create();
    const alive = sim.addSoldier({ team: 2, ai: true, name: 'alive bot' });
    const dead = sim.addSoldier({ team: 2, ai: true, name: 'dead bot' });
    const person = human(sim, 'person');
    await sim.start();
    sim.damage(dead, 1000);
    sim.damage(person, 1000);
    mod.UndeployPlayer(alive);
    mod.UndeployPlayer(dead);
    mod.UndeployPlayer(person);
    await sim.step(0.1);
    assert.equal(sim.world.players.includes(alive), false, 'the living bot left');
    assert.equal(sim.world.players.includes(dead), false, 'the dead bot left too');
    assert.equal(sim.world.players.includes(person), true, 'a person stays in the game');
    mod.UndeployPlayer(dead); // a second call on a bot that is gone does nothing
    assert.equal(log.filter(e => e[0] === 'undeploy' && e[1] === 'dead bot').length, 1, 'announced once');
    await sim.step(6);
    assert.equal(person.alive, true, 'the person deploys again after the redeploy time');
    sim.dispose();
});
