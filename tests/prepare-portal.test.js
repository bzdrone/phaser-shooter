import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePortal } from '../tools/prepare-portal.mjs';
import { PortalSimulation } from '../src/portal/simulation.js';

// A script in the style a creator writes: a TypeScript namespace, typed events, and a modlib import.
const source = `import * as modlib from 'modlib';
namespace Rules { export let score = 0; }
export function OnGameModeStarted(): void {
    mod.AddUIText('score', mod.CreateVector(0, 85, 0), mod.CreateVector(680, 64, 0), mod.UIAnchor.TopCenter, mod.Message(mod.stringkeys.score, Rules.score));
}
export function OnPlayerEarnedKill(player: mod.Player, other: mod.Player): void {
    Rules.score++;
    mod.SetUITextLabel(mod.FindUIWidgetWithName('score'), mod.Message(mod.stringkeys.score, Rules.score));
    if (Rules.score >= 2) mod.EndGameMode(mod.GetTeam(player));
}`;

const load = (generated) => import(`data:text/javascript;base64,${Buffer.from(generated).toString('base64')}`);

test('a prepared module exports the strings, the map, the settings, the maps and the events', async () => {
    const map = { Portal_Dynamic: [], Static: [] };
    const module = await load(preparePortal(source, { score: 'SCORE {}' }, map, { settings: { name: 'X' }, maps: [{ id: 'a', map }] }));
    assert.deepEqual(module.strings, { score: 'SCORE {}' });
    assert.deepEqual(module.map, map);
    assert.deepEqual(module.settings, { name: 'X' });
    assert.equal(module.maps.length, 1);
    assert.deepEqual(Object.keys(module.createEvents({}, {})).sort(), ['OnGameModeStarted', 'OnPlayerEarnedKill']);
});

test('without a map, settings or maps the module says so', async () => {
    const module = await load(preparePortal(source, {}));
    assert.equal(module.map, null);
    assert.equal(module.settings, null);
    assert.equal(module.maps, null);
});

test('only the modlib import is accepted', () => {
    assert.throws(() => preparePortal("import x from 'unknown';\nexport function OnGameModeStarted() {}", {}), /Only the modlib import/);
});

test('the prepared script\'s real events run in the simulator: score updates, message substitution, a win', async () => {
    const module = await load(preparePortal(source, { score: 'SCORE {}' }));
    const sim = new PortalSimulation({ strings: module.strings, spatial: { Portal_Dynamic: [
        { type: 'SpawnPoint', id: 's1', position: { x: 0, y: 0, z: 0 } }, { type: 'SpawnPoint', id: 's2', position: { x: 50, y: 0, z: 0 } },
        { type: 'HQ_PlayerSpawner', id: 'hq1', ObjId: 1, position: { x: 0, y: 0, z: 0 }, InfantrySpawns: ['s1'], linked: ['InfantrySpawns'] },
        { type: 'HQ_PlayerSpawner', id: 'hq2', ObjId: 2, position: { x: 50, y: 0, z: 0 }, InfantrySpawns: ['s2'], linked: ['InfantrySpawns'] },
    ], Static: [] } });
    sim.host.load(module.createEvents);
    const blue = sim.addSoldier({ team: 1, ai: false, name: 'Blue' }), red = sim.addSoldier({ team: 2, name: 'Red' });
    await sim.start();
    const label = () => sim.ui.messageText(sim.ui.widgets.find(w => w.name === 'score').message);
    sim.damage(red, 1000, blue);
    await sim.step(0.1);
    assert.equal(label(), 'SCORE 1');
    await sim.step(6); // red redeploys
    sim.damage(red, 1000, blue);
    await sim.step(0.1);
    assert.equal(label(), 'SCORE 2');
    assert.equal(sim.ended, true);
    assert.equal(sim.winner, sim.world.team(1));
    sim.dispose();
});
