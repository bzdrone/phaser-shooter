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
