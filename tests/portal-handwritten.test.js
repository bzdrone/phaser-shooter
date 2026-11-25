import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePortal } from '../tools/prepare-portal.mjs';
import { PortalSimulation } from '../src/portal/simulation.js';

// A script in the style people write by hand: types, interfaces, exported helpers, constants and classes beside the events,
// and handlers that wait.
const script = `import * as modlib from 'modlib';
export interface Marker { name: string; score: number }
export type Score = number | undefined;
export const START_DELAY: number = 2;
export enum Phase { Lobby, Running }
export class Counter {
    count: number = 0;
    bump(): number { return ++this.count; }
}
const counter = new Counter();
export function Describe(player: mod.Player): string { return 'player ' + mod.GetObjId(player); }
export async function OnGameModeStarted(): Promise<void> {
    await mod.Wait(START_DELAY);
    mod.SetVariable(mod.GlobalVariable(0), Phase.Running);
}
export async function OnPlayerDeployed(eventPlayer: mod.Player): Promise<void> {
    await mod.Wait(1);
    counter.bump();
    mod.SetVariable(mod.GlobalVariable(1), counter.count);
}
export function Peek(index: number) { return mod.GetVariable(mod.GlobalVariable(index)); }
`;

test('exported helpers, constants, enums, classes and interfaces are accepted beside the events', () => {
    const module = preparePortal(script, {});
    assert.ok(!/^export (?!function createEvents|const (strings|level|map|settings|maps|propSizes))/m.test(module), 'no stray export keywords');
    assert.ok(module.includes('return { OnGameModeStarted, OnPlayerDeployed }'), 'only the On* functions are events');
});

test('a script with no OnGameModeStarted is fine as long as it has an event; with none it is refused clearly', () => {
    assert.doesNotThrow(() => preparePortal('export function OnPlayerDeployed() {}', {}));
    assert.throws(() => preparePortal('export function Helper() {}', {}), /at least one exported event/);
    assert.throws(() => preparePortal('function a() {}\nexport { a };\nexport function OnGameModeStarted() {}', {}), /export lists or default exports/);
});

test('handlers that wait do not stall the match: start returns, and the waits finish as time passes', async () => {
    const module = preparePortal(script, {});
    const { createEvents } = await import(`data:text/javascript;base64,${Buffer.from(module).toString('base64')}`);
    const sim = new PortalSimulation({ spatial: { Portal_Dynamic: [{ type: 'SpawnPoint', id: 's', position: { x: 0, y: 0, z: 0 } },
        { type: 'HQ_PlayerSpawner', id: 'hq', ObjId: 1, position: { x: 0, y: 0, z: 0 }, InfantrySpawns: ['s'], linked: ['InfantrySpawns'] }], Static: [] } });
    sim.host.captureRejections();
    sim.load(createEvents);
    sim.addSoldier({ team: 1, ai: false });
    const started = await Promise.race([sim.start().then(() => 'returned'), new Promise(resolve => setTimeout(() => resolve('hung'), 2000))]);
    assert.equal(started, 'returned');
    const get = index => sim.host.mod.GetVariable(sim.host.mod.GlobalVariable(index));
    assert.equal(get(0), 0, 'the wait in OnGameModeStarted has not finished yet');
    await sim.step(1.5);
    assert.equal(get(1), 1, 'the deployed handler finished its one-second wait');
    assert.equal(get(0), 0);
    await sim.step(1);
    assert.equal(get(0), 1, 'the two-second wait finished');
    assert.equal(sim.host.errors.length, 0);
    sim.dispose();
});
