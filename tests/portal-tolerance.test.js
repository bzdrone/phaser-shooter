import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { PortalUI } from '../src/portal/ui.js';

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
        OnPlayerUndeploy: p => log.push(['undeploy', p.name]),
        OnPlayerLeaveGame: id => log.push(['left', id]),
        ...events,
    }));
    await sim.start();
    return { sim, log };
}

test('undeploying an AI soldier removes it from the game, while a human stays and can redeploy', async () => {
    const { sim, log } = await create();
    const bot = sim.addSoldier({ team: 1, name: 'bot' }), you = sim.addSoldier({ team: 1, ai: false, name: 'you' });
    bot.alive = you.alive = true;
    sim.undeploy(bot);
    sim.undeploy(you);
    await sim.step(0.1);
    assert.ok(!sim.world.players.includes(bot));
    assert.ok(sim.world.players.includes(you) && !you.alive);
    assert.deepEqual(log.filter(e => e[1] === 'bot' || e[0] === 'left').map(e => e[0]), ['undeploy', 'left']);
    sim.dispose();
});

test('looking up a UI widget that does not exist yet is tolerated in a match and recorded, but strict elsewhere', async () => {
    const { sim } = await create();
    const widget = sim.host.mod.FindUIWidgetWithName('Time');
    sim.host.mod.SetUITextLabel(widget, 'x'); // does not throw, draws nothing
    assert.equal(sim.ui.widgets.length, 0);
    assert.match(sim.host.warnings.at(-1), /Time/);
    assert.throws(() => new PortalUI().api.FindUIWidgetWithName('Time'), /not found/);
    sim.dispose();
});

test('array helpers treat a variable that was never set (reads as 0) as an empty array', async () => {
    const { sim } = await create();
    const { modlib, mod } = sim.host;
    const unset = mod.GetVariable(mod.GlobalVariable(7));
    assert.equal(unset, 0);
    assert.equal(modlib.IsTrueForAll(unset, () => false), true);
    assert.equal(modlib.IsTrueForAny(unset, () => true), false);
    assert.deepEqual(modlib.FilteredArray(unset, () => true), []);
    assert.equal(mod.CountOf(unset), 0);
    assert.equal(mod.ValueInArray(unset, 0), undefined);
    sim.dispose();
});

test("a script can set the soldier maximum health, which cuts health back; scoreboard sorting is accepted and counted", async () => {
    const { sim } = await create();
    const soldier = sim.addSoldier({ team: 1 });
    soldier.alive = true;
    sim.host.mod.SetPlayerMaxHealth(soldier, 60);
    assert.equal(soldier.maxHealth, 60);
    assert.equal(soldier.health, 60, 'health above the new maximum is cut back');
    sim.host.mod.SetPlayerMaxHealth(soldier, 200);
    assert.equal(soldier.health, 60, 'raising the maximum does not heal');
    sim.host.mod.SetScoreboardSorting(1);
    assert.equal(sim.host.ignored.get('SetScoreboardSorting'), 1);
    sim.dispose();
});

test('a rule that loops on Wait(0) lets simulated time move, one frame at a time', async () => {
    const { sim } = await create();
    let loops = 0;
    const looping = (async () => { for (;;) { await sim.host.mod.Wait(0); loops++; } })();
    looping.catch(() => {});
    await sim.step(1);
    assert.ok(loops >= 25 && loops <= 35, 'about 30 frames in a simulated second, got ' + loops);
    sim.dispose();
});

test('an experience can use more than two teams; a player is only moved to a team that exists', async () => {
    const { sim } = await create();
    const mod = sim.host.mod;
    const fourth = mod.GetTeam(4);
    assert.equal(fourth.id, 4);
    assert.equal(mod.GetTeam(4), fourth, 'the same team each time');
    const soldier = sim.addSoldier({ team: 1 });
    mod.SetTeam(soldier, fourth);
    assert.equal(soldier.team, fourth);
    mod.SetTeam(soldier, undefined);
    mod.SetTeam(soldier, mod.GetTeam(500));
    assert.equal(soldier.team, fourth, 'something that is not a team is ignored');
    assert.equal(sim.host.warnings.filter(w => /not a team/.test(w)).length, 2);
    await sim.step(1); // combat and capture cope with a soldier on a team of its own
    sim.dispose();
});
