// Run a trusted Portal script headlessly against a spatial map and list the `mod` functions it calls that the simulator
// does not implement, plus any errors the script raised.
// Usage: node tools/probe-portal.mjs <trusted-script.ts> <strings.json> <map.spatial.json> [seconds] [soldiersPerTeam] [--humans=<team 1>,<team 2>]
//   --humans  play it like the simulator page: you plus simulated players until each team has that many people, and nothing else
//             scripted by this tool, so a script that tops teams up with its own AI does so. Also reports how many AI soldiers the
//             script created and how many left.
// Executes the script's JavaScript: only use scripts you trust.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { preparePortal } from './prepare-portal.mjs';
import { PortalSimulation } from '../src/portal/simulation.js';

export async function probe(source, strings, spatial, { seconds = 30, soldiers = 2, step = 0.1, humans } = {}) {
    const generated = preparePortal(source, strings);
    const module = await import(`data:text/javascript;base64,${Buffer.from(generated).toString('base64')}`);
    const sim = new PortalSimulation({ strings: module.strings, spatial, probe: true });
    sim.host.captureRejections();
    sim.load(module.createEvents);
    if (humans) {
        sim.human = sim.addSoldier({ team: 1, ai: false, name: 'You' });
        sim.fillTeams(humans);
    } else for (const team of [1, 2]) for (let i = 0; i < soldiers; i++) sim.addSoldier({ team, ai: i > 0 || team === 2, name: `T${team}-${i}` });
    await sim.start();
    const aiSeen = new Set(), aiNow = new Set();
    let aiLeft = 0, peak = 0;
    for (let t = 0; t < seconds; t += step) {
        await sim.step(step);
        const ai = new Set(sim.world.players.filter(p => p.ai).map(p => p.id));
        for (const id of aiNow) if (!ai.has(id)) aiLeft++;
        for (const id of ai) aiSeen.add(id);
        aiNow.clear();
        for (const id of ai) aiNow.add(id);
        peak = Math.max(peak, sim.world.players.length);
    }
    const stats = { aiCreated: aiSeen.size, aiLeft, peakSoldiers: peak };
    sim.dispose();
    const unsupported = [...sim.host.unsupported].map(([name, entry]) => ({ name, calls: entry.calls })).sort((a, b) => b.calls - a.calls);
    return { sim, unsupported, errors: sim.host.errors, stats };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const flag = process.argv.slice(2).find(arg => arg.startsWith('--humans='));
    const [script, stringsFile, spatialFile, seconds = '30', soldiers = '2'] = process.argv.slice(2).filter(arg => arg !== flag);
    const counts = flag?.slice('--humans='.length).split(',').map(Number);
    if (counts && (counts.length < 1 || counts.length > 2 || counts.some(n => !Number.isInteger(n) || n < 0))) throw new Error('--humans takes one or two whole numbers: --humans=4,4');
    const humans = counts && { 1: counts[0], 2: counts[1] ?? counts[0] };
    if (!script || !stringsFile || !spatialFile) throw new Error('Usage: node tools/probe-portal.mjs <trusted-script.ts> <strings.json> <map.spatial.json> [seconds] [soldiersPerTeam]');
    const { unsupported, errors, sim, stats } = await probe(await readFile(script, 'utf8'), JSON.parse(await readFile(stringsFile, 'utf8')),
        JSON.parse(await readFile(spatialFile, 'utf8')), { seconds: Number(seconds), soldiers: Number(soldiers), humans });
    console.log(`Simulated ${sim.time.toFixed(1)} s; ${sim.world.players.length} soldiers; ended: ${sim.ended}`);
    if (humans) console.log(`Soldiers: ${sim.world.players.length} now, ${stats.peakSoldiers} at most; the script created ${stats.aiCreated} AI soldiers and ${stats.aiLeft} left`);
    console.log(`Unsupported mod functions called: ${unsupported.length}`);
    for (const { name, calls } of unsupported) console.log(`  ${String(calls).padStart(5)}  mod.${name}`);
    const byMessage = new Map();
    for (const error of errors) byMessage.set(error.message, (byMessage.get(error.message) ?? 0) + 1);
    console.log(`Errors: ${errors.length} (${byMessage.size} distinct)`);
    for (const [message, count] of [...byMessage].slice(0, 12)) console.log(`  ${String(count).padStart(5)}  ${message}`);
}
