import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePortal } from '../tools/prepare-portal.mjs';
import { PortalSimulation } from '../src/portal/simulation.js';

// A mode that tops its teams up with its own AI soldiers, the way the template modes do: whenever fewer than CAP soldiers are in
// the match, the team with fewer soldiers gets one more. Every five seconds one bot is sent away, standing in for bots that die or
// leave, so that the top-up has to replace them. Written for this repository; it exercises the simulator's handling of
// script-spawned AI with different numbers of people.
const CAP = 12;
const script = `import * as modlib from 'modlib';
const Cap = ${CAP};
function Count(team: mod.Team): number {
    return mod.CountOf(modlib.FilteredArray(mod.AllPlayers(), (p: mod.Player) => mod.Equals(mod.GetTeam(p), team)));
}
function TopUp(): void {
    if (mod.CountOf(mod.AllPlayers()) >= Cap) return;
    if (Count(mod.GetTeam(1)) > Count(mod.GetTeam(2))) mod.SpawnAIFromAISpawner(mod.GetSpawner(902), mod.Message('Bot'), mod.GetTeam(2));
    else mod.SpawnAIFromAISpawner(mod.GetSpawner(901), mod.Message('Bot'), mod.GetTeam(1));
}
function SendOneBotAway(): void {
    const bots = modlib.FilteredArray(mod.AllPlayers(), (p: mod.Player) => mod.GetSoldierState(p, mod.SoldierStateBool.IsAISoldier));
    if (mod.CountOf(bots) > 0) mod.UndeployPlayer(mod.ValueInArray(bots, 0));
}
export async function OnGameModeStarted(): Promise<void> {
    let seconds = 0;
    while (true) {
        await mod.Wait(1);
        seconds += 1;
        if (seconds % 5 === 0) SendOneBotAway();
        TopUp();
    }
}
export function OnPlayerDeployed(eventPlayer: mod.Player): void {
    if (mod.GetSoldierState(eventPlayer, mod.SoldierStateBool.IsAISoldier)) mod.AIBattlefieldBehavior(eventPlayer);
}`;

// Two spawn areas far apart, so nobody fights and the only bots that leave are the ones the script sends away.
const spatial = { Portal_Dynamic: [
    { type: 'SpawnPoint', id: 'a', name: 'a', position: { x: -400, y: 0, z: 0 } },
    { type: 'SpawnPoint', id: 'b', name: 'b', position: { x: 400, y: 0, z: 0 } },
    { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: -400, y: 0, z: 0 }, InfantrySpawns: ['a'], linked: ['InfantrySpawns'] },
    { type: 'HQ_PlayerSpawner', id: 'hq2', ObjId: 2, position: { x: 400, y: 0, z: 0 }, InfantrySpawns: ['b'], linked: ['InfantrySpawns'] },
    { type: 'AI_Spawner', id: 's1', ObjId: 901, position: { x: -398, y: 0, z: 0 } },
    { type: 'AI_Spawner', id: 's2', ObjId: 902, position: { x: 398, y: 0, z: 0 } },
], Static: [] };

async function play(humans, seconds = 240) {
    const module = await import(`data:text/javascript;base64,${Buffer.from(preparePortal(script, {})).toString('base64')}`);
    const sim = new PortalSimulation({ strings: module.strings, spatial, probe: true });
    sim.host.captureRejections();
    sim.load(module.createEvents);
    sim.human = sim.addSoldier({ team: 1, ai: false, name: 'You' });
    sim.fillTeams(humans);
    await sim.start();
    const created = new Set();
    let left = 0, known = new Set(), low = Infinity, high = 0;
    for (let t = 0; t < seconds; t += 0.5) {
        await sim.step(0.5);
        const ai = new Set(sim.world.players.filter(p => p.ai).map(p => p.id));
        for (const id of known) if (!ai.has(id)) left++;
        for (const id of ai) created.add(id);
        known = ai;
        if (t > 20) { low = Math.min(low, sim.world.players.length); high = Math.max(high, sim.world.players.length); }
    }
    const players = sim.world.players;
    const result = { people: players.filter(p => !p.ai).length, bots: players.filter(p => p.ai).length, created: created.size, left, low, high,
        errors: sim.host.errors.length, unsupported: sim.host.unsupported.size,
        team1: players.filter(p => p.team.id === 1).length, team2: players.filter(p => p.team.id === 2).length };
    sim.dispose();
    return result;
}

test('with one person the script fills the match with bots, balanced between the teams, and replaces the ones that are sent away', async () => {
    const r = await play({ 1: 1, 2: 0 });
    assert.equal(r.errors, 0);
    assert.equal(r.unsupported, 0);
    assert.equal(r.people, 1);
    assert.ok(r.low >= CAP - 1 && r.high <= CAP, `the match stays at the cap (${r.low} to ${r.high})`);
    assert.ok(Math.abs(r.team1 - r.team2) <= 1, `teams are balanced (${r.team1} v ${r.team2})`);
    assert.ok(r.left > 0 && r.created > CAP - 1, `bots died, left and were replaced (${r.created} created, ${r.left} left)`);
});

test('with more people the script needs fewer bots, still keeps the cap, and still replaces the ones that are sent away', async () => {
    const r = await play({ 1: 3, 2: 3 });
    assert.equal(r.errors, 0);
    assert.equal(r.people, 6);
    assert.ok(r.low >= CAP - 1 && r.high <= CAP, `the match stays at the cap (${r.low} to ${r.high})`);
    assert.equal(r.bots + r.people, r.team1 + r.team2);
    assert.ok(r.left > 0 && r.created > CAP - 6, `bots were replaced (${r.created} created, ${r.left} left)`);
});

test('with the teams full of people the script spawns no bots at all', async () => {
    const r = await play({ 1: CAP / 2, 2: CAP / 2 }, 120);
    assert.equal(r.errors, 0);
    assert.equal(r.created, 0);
    assert.equal(r.bots, 0);
    assert.equal(r.people, CAP);
});
