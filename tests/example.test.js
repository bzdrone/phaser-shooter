import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { preparePortal } from '../tools/prepare-portal.mjs';
import { PortalSimulation } from '../src/portal/simulation.js';

const folder = new URL('../examples/hold-the-point/', import.meta.url);
const read = name => readFile(new URL(name, folder), 'utf8');

test('the Hold the Point example prepares, runs to a win with simulated players, and needs nothing unsupported', async () => {
    const module = await import(`data:text/javascript;base64,${Buffer.from(preparePortal(await read('hold-the-point.ts'), JSON.parse(await read('hold-the-point.strings.json')))).toString('base64')}`);
    const sim = new PortalSimulation({ strings: module.strings, spatial: JSON.parse(await read('hold-the-point.spatial.json')), probe: true });
    sim.host.captureRejections();
    sim.load(module.createEvents);
    sim.human = sim.addSoldier({ team: 1, ai: false, name: 'You' });
    sim.fillTeams({ 1: 8, 2: 8 });
    await sim.start();
    for (let t = 0; t < 300 && !sim.ended; t += 0.1) await sim.step(0.1);
    sim.dispose();
    assert.equal(sim.ended, true, 'a team reaches the target score within five minutes');
    assert.equal(sim.host.errors.length, 0);
    assert.equal(sim.host.unsupported.size, 0);
    assert.ok([...sim.scores.values()].some(score => score >= 30));
});
