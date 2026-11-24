// Run a trusted Portal script headlessly against a spatial map and list the `mod` functions it calls that the simulator
// does not implement, plus any errors the script raised.
// Usage: node tools/probe-portal.mjs <trusted-script.ts> <strings.json> <map.spatial.json> [seconds] [soldiersPerTeam]
// Executes the script's JavaScript: only use scripts you trust.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { preparePortal } from './prepare-portal.mjs';
import { PortalSimulation } from '../src/portal/simulation.js';

export async function probe(source, strings, spatial, { seconds = 30, soldiers = 2, step = 0.1 } = {}) {
    const generated = preparePortal(source, strings);
    const module = await import(`data:text/javascript;base64,${Buffer.from(generated).toString('base64')}`);
    const sim = new PortalSimulation({ strings: module.strings, spatial, probe: true });
    sim.host.captureRejections();
    sim.load(module.createEvents);
    for (const team of [1, 2]) for (let i = 0; i < soldiers; i++) sim.addSoldier({ team, ai: i > 0 || team === 2, name: `T${team}-${i}` });
    await sim.start();
    for (let t = 0; t < seconds; t += step) await sim.step(step);
    sim.dispose();
    const unsupported = [...sim.host.unsupported].map(([name, entry]) => ({ name, calls: entry.calls })).sort((a, b) => b.calls - a.calls);
    return { sim, unsupported, errors: sim.host.errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [script, stringsFile, spatialFile, seconds = '30', soldiers = '2'] = process.argv.slice(2);
    if (!script || !stringsFile || !spatialFile) throw new Error('Usage: node tools/probe-portal.mjs <trusted-script.ts> <strings.json> <map.spatial.json> [seconds] [soldiersPerTeam]');
    const { unsupported, errors, sim } = await probe(await readFile(script, 'utf8'), JSON.parse(await readFile(stringsFile, 'utf8')),
        JSON.parse(await readFile(spatialFile, 'utf8')), { seconds: Number(seconds), soldiers: Number(soldiers) });
    console.log(`Simulated ${sim.time.toFixed(1)} s; ${sim.world.players.length} soldiers; ended: ${sim.ended}`);
    console.log(`Unsupported mod functions called: ${unsupported.length}`);
    for (const { name, calls } of unsupported) console.log(`  ${String(calls).padStart(5)}  mod.${name}`);
    const byMessage = new Map();
    for (const error of errors) byMessage.set(error.message, (byMessage.get(error.message) ?? 0) + 1);
    console.log(`Errors: ${errors.length} (${byMessage.size} distinct)`);
    for (const [message, count] of [...byMessage].slice(0, 12)) console.log(`  ${String(count).padStart(5)}  ${message}`);
}
