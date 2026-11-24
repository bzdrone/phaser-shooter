import test from 'node:test';
import assert from 'node:assert/strict';
import { World, insidePolygon } from '../src/portal/world.js';
import { PortalSimulation } from '../src/portal/simulation.js';
import { preparePortal } from '../tools/prepare-portal.mjs';

// A small experience: two HQs, one capture point with a square capture area, and one AI spawner.
const square = (x, z, r) => [{ x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }];
const spatial = {
    Portal_Dynamic: [
        { type: 'PolygonVolume', id: 'vol/point', name: 'area', points: square(100, 0, 10), height: 50 },
        { type: 'SpawnPoint', id: 'hq1/s', name: 's', position: { x: -100, y: 0, z: 0 } },
        { type: 'SpawnPoint', id: 'hq2/s', name: 's', position: { x: 300, y: 0, z: 0 } },
        { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: -100, y: 0, z: 0 }, InfantrySpawns: ['hq1/s'], linked: ['InfantrySpawns'] },
        { type: 'HQ_PlayerSpawner', id: 'hq2', ObjId: 2, position: { x: 300, y: 0, z: 0 }, InfantrySpawns: ['hq2/s'], linked: ['InfantrySpawns'] },
        { type: 'CapturePoint', id: 'cp', ObjId: 200, position: { x: 100, y: 0, z: 0 }, CaptureArea: 'vol/point', linked: ['CaptureArea'] },
        { type: 'AI_Spawner', id: 'sp', ObjId: 901, position: { x: -90, y: 0, z: 0 } },
    ],
    Static: [],
};

const script = `import * as modlib from 'modlib';
const Ready = mod.GlobalVariable(0);
const Deploys = mod.GlobalVariable(1);
const Pulses = mod.GlobalVariable(2);
const Phase = mod.GlobalVariable(3);
export function OngoingGlobal() {
    const eventInfo = {};
    Setup(modlib.getGlobalCondition(0));
    Pulse(modlib.getGlobalCondition(1));
}
function Setup(conditionState) {
    if (!conditionState.update(true)) return;
    mod.SetVariable(Ready, true);
}
function Pulse(conditionState) {
    const phase = mod.GetVariable(Phase);
    if (!conditionState.update(mod.Equals(phase, 1))) return;
    mod.SetVariable(Pulses, mod.Add(mod.GetVariable(Pulses), 1));
}
export function OnGameModeStarted() {
    mod.AddUIText('status', mod.CreateVector(0, 0, 0), mod.CreateVector(300, 40, 0), mod.UIAnchor.TopCenter,
        mod.Message(mod.GetVariable(Ready) ? 'ready' : 'not ready'));
    mod.SetCapturePointCapturingTime(mod.GetCapturePoint(200), 4);
    mod.SetCapturePointNeutralizationTime(mod.GetCapturePoint(200), 2);
    mod.SpawnAIFromAISpawner(mod.GetSpawner(901), mod.Message('Bot'), mod.GetTeam(2));
}
export function OnPlayerDeployed(eventPlayer) {
    modlib.getSimpleCondition().update(true);
    mod.SetVariable(Deploys, mod.Add(mod.GetVariable(Deploys), 1));
    if (mod.GetSoldierState(eventPlayer, mod.SoldierStateBool.IsAISoldier)) {
        mod.AIMoveToBehavior(eventPlayer, mod.GetObjectPosition(mod.GetCapturePoint(200)));
    }
}
export function OnCapturePointCaptured(eventCapturePoint) {
    mod.SetGameModeScore(mod.GetCurrentOwnerTeam(eventCapturePoint), 1);
}
export function OnCapturePointLost(eventCapturePoint) {
    mod.SetVariable(Phase, 9);
}
export async function OnPlayerEarnedKill(eventPlayer) {
    await mod.Wait(2);
    mod.SetVariable(Phase, 5);
}
export function OnAIMoveToSucceeded(eventPlayer) {
    mod.SetVariable(Phase, 7);
}
export function Peek(name) { return mod.GetVariable({ Ready, Deploys, Pulses, Phase }[name]); }
export function Poke(name, value) { mod.SetVariable({ Phase }[name], value); }
`;

async function create() {
    const generated = preparePortal(script.replace(/export function (Peek|Poke)/g, 'export function On$1'), {});
    const module = await import(`data:text/javascript;base64,${Buffer.from(generated).toString('base64')}`);
    const sim = new PortalSimulation({ strings: module.strings, spatial });
    sim.host.captureRejections();
    sim.load(module.createEvents);
    return { sim, events: sim.host.events };
}
const peek = (sim, name) => sim.host.events.OnPeek(name);

test('spatial loading resolves links, finds objects and keeps volumes out of the object list', () => {
    const world = new World().loadSpatial(spatial);
    const point = world.find('CapturePoint', 200);
    assert.equal(point.CaptureArea.points.length, 4);
    assert.equal(world.find('HQ', 2).InfantrySpawns[0].position.x, 300);
    assert.equal(world.find('Spawner', 901).type, 'Spawner');
    assert.equal(world.spatialObject(200), point);
    assert.equal(world.all('PolygonVolume').length, 0);
});

test('point in polygon uses the ground plane', () => {
    const polygon = square(0, 0, 10);
    assert.equal(insidePolygon({ x: 5, y: 999, z: -5 }, polygon), true);
    assert.equal(insidePolygon({ x: 11, y: 0, z: 0 }, polygon), false);
});

test('Ongoing rules tick before OnGameModeStarted, so variables set by Ongoing rules are visible to it', async () => {
    const { sim } = await create();
    await sim.start();
    assert.equal(sim.ui.messageText(sim.ui.widgets[0].message), 'ready');
    sim.dispose();
});

test('event rules fire on every event; Ongoing rules fire on the condition edge', async () => {
    const { sim } = await create();
    const player = sim.addSoldier({ team: 1, ai: false });
    await sim.start();
    assert.equal(peek(sim, 'Deploys'), 2, 'the human and the bot spawned by the script');
    await sim.deploy(player);
    await sim.deploy(player);
    assert.equal(peek(sim, 'Deploys'), 4, 'an event rule runs on every deploy');
    sim.host.events.OnPoke('Phase', 1);
    await sim.step(0.1);
    await sim.step(0.1);
    await sim.step(0.1);
    assert.equal(peek(sim, 'Pulses'), 1, 'held condition fires once');
    sim.host.events.OnPoke('Phase', 0);
    await sim.step(0.1);
    sim.host.events.OnPoke('Phase', 1);
    await sim.step(0.1);
    assert.equal(peek(sim, 'Pulses'), 2, 'fires again after the condition goes false and true');
    assert.deepEqual(sim.host.errors, []);
    sim.dispose();
});

test('a script-spawned bot walks to the capture point and captures it', async () => {
    const { sim } = await create();
    await sim.start();
    const point = sim.world.find('CapturePoint', 200);
    assert.equal(point.owner.id, 0);
    const bot = sim.world.players.find(p => p.ai);
    assert.equal(bot.team.id, 2);
    assert.equal(bot.name, 'Bot');
    for (let t = 0; t < 60 && point.owner.id === 0; t += 0.25) await sim.step(0.25);
    assert.equal(peek(sim, 'Phase'), 7, 'OnAIMoveToSucceeded ran');
    assert.equal(point.owner.id, 2);
    assert.equal(point.progress, 1);
    assert.equal(sim.scores.get(sim.world.team(2)), 1, 'OnCapturePointCaptured ran and read the owner');
    assert.deepEqual(sim.host.errors, []);
    sim.dispose();
});

test('capture point rules: neutralize then capture, contested points hold, owners may be set by the script', async () => {
    const { sim } = await create();
    await sim.start();
    const point = sim.world.find('CapturePoint', 200);
    const red = sim.world.players.find(p => p.ai);
    const blue = sim.addSoldier({ team: 1, ai: false, name: 'Blue' });
    await sim.deploy(blue);
    red.behavior = undefined; // hold the bot where we put it
    red.position = { x: 100, y: 0, z: 0 };
    blue.position = { x: 105, y: 0, z: 5 };
    await sim.step(0.5);
    const before = point.progress;
    await sim.step(2);
    assert.equal(point.progress, before, 'both teams on the point: no change');
    blue.position = { x: 0, y: 0, z: 0 };
    await sim.step(5);
    assert.equal(point.owner.id, 2);
    red.position = { x: 0, y: 0, z: 0 };
    blue.position = { x: 100, y: 0, z: 0 };
    await sim.step(2.5);
    assert.equal(point.owner.id, 0, 'the owner is neutralized first');
    assert.equal(peek(sim, 'Phase'), 9, 'OnCapturePointLost ran');
    await sim.step(5);
    assert.equal(point.owner.id, 1);
    sim.host.api.SetCapturePointOwner(point, sim.world.team(2));
    assert.equal(point.owner.id, 2);
    assert.equal(point.previousOwner.id, 1);
    sim.dispose();
});

test('rules that wait are resumed by simulated time and failures are recorded', async () => {
    const { sim } = await create();
    const human = sim.addSoldier({ team: 1, ai: false });
    await sim.start();
    sim.host.events.OnPoke('Phase', 0);
    sim.fire('OnPlayerEarnedKill', human);
    await sim.step(1);
    assert.equal(peek(sim, 'Phase'), 0, 'still waiting');
    await sim.step(1.5);
    assert.equal(peek(sim, 'Phase'), 5);
    sim.dispose();
});

test('damage kills a soldier and dispatches death and kill events', async () => {
    const { sim } = await create();
    const a = sim.addSoldier({ team: 1, ai: false }), b = sim.addSoldier({ team: 2, ai: false });
    await sim.start();
    const seen = [];
    sim.host.events.OnPlayerDied = (victim, killer) => seen.push(['died', victim.id, killer.id]);
    sim.host.events.OnPlayerEarnedKill = (killer, victim) => seen.push(['kill', killer.id, victim.id]);
    sim.host.api.DealDamage(b, 40, a);
    assert.equal(b.alive, true);
    sim.host.api.DealDamage(b, 60, a);
    assert.equal(b.alive, false);
    await sim.step(0);
    assert.deepEqual(seen, [['died', b.id, a.id], ['kill', a.id, b.id]]);
    sim.dispose();
});

test('ending the game mode stops the simulation', async () => {
    const { sim } = await create();
    await sim.start();
    sim.host.api.EndGameMode(sim.world.team(1));
    assert.equal(sim.ended, true);
    const time = sim.time;
    await sim.step(1);
    assert.equal(sim.time, time);
    sim.dispose();
});
