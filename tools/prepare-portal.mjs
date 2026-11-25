// Compile a deliberately selected, trusted Portal script for the local preview.
// Not a sandbox: scripts execute JavaScript in the preview page. Never use unknown scripts.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readSpatialArena } from '../src/portal/arena.js';
import { readExperienceMaps, readExperienceSettings } from '../src/portal/experience.js';

/**
 * @param {object} [options]
 * @param {boolean} [options.rawMap] keep the spatial file as a full experience map (capture points, HQs, ...) instead of
 *   reading it as the Arcade converter's arena; the module then exports `map` and `level` is null
 * @param {object[]|null} [options.maps] every map of the experience, `{ id, map }`, for the page's map drop-down
 * @param {object|null} [options.settings] the few experience settings to carry along (see experience.js), or null for defaults
 */
export function preparePortal(source, strings, spatial = null, { rawMap = false, settings = null, maps = null } = {}) {
    const withoutModlib = source.replace(/^import \* as modlib from ['"]modlib['"];?\s*$/gm, '');
    if (/^\s*import\b/m.test(withoutModlib)) throw new Error('Only the modlib import is supported in this preview');
    const js = stripTypeScriptTypes(withoutModlib, { mode: 'transform' });
    // Hand-written experiences export helpers, classes and constants beside the event functions (and some have no
    // OnGameModeStarted). Every top-level export keyword is dropped; the exported On* functions are the events.
    const events = [...js.matchAll(/^export (?:async )?function (On\w+)\(/gm)].map(match => match[1]);
    if (!events.length) throw new Error('Expected at least one exported event function, such as OnGameModeStarted');
    const body = js.replace(/^export (?=(?:async\s+)?(?:function|class|const|let|var|enum)\b)/gm, '');
    if (/^\s*export\b/m.test(body)) throw new Error('Only exported functions, classes and variables are supported (not export lists or default exports)');
    return `// Generated trusted local preview. Do not publish.\nexport const strings = ${JSON.stringify(strings)};\nexport const level = ${JSON.stringify(spatial && !rawMap ? readSpatialArena(spatial) : null)};\nexport const map = ${JSON.stringify(spatial && rawMap ? spatial : null)};\nexport const settings = ${JSON.stringify(settings)};\nexport const maps = ${JSON.stringify(maps)};\nexport function createEvents(mod, modlib) {\n${body}\nreturn { ${events.join(', ')} };\n}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const flag = name => args.includes(name);
    const value = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
    const rawMap = flag('--map');
    const name = value('--name') ?? 'experience';
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('--name must be lowercase letters, digits and hyphens');
    // A full experience map is written to <name>.js (default experience) so it cannot overwrite a prepared arena mod (mod.js).
    const out = fileURLToPath(new URL(`../local/portal-preview/${rawMap ? name : 'mod'}.js`, import.meta.url));
    const valueIndexes = new Set(['--name', '--experience'].map(f => args.indexOf(f) + 1).filter(i => i > 0));
    const [script, stringsFile, spatialFile] = args.filter((arg, i) => !arg.startsWith('--') && !valueIndexes.has(i));
    if (!script || !stringsFile) throw new Error('Usage: node tools/prepare-portal.mjs <trusted-script.ts> <strings.json> [spatial.json] [--map] [--name <name>] [--experience <export.json>] (--experience: read the maps (when no spatial file is given), team sizes and the name from your experience export, defaults without it; --name: the output is local/portal-preview/<name>.js, so several experiences can be prepared; --map: the spatial file is a full experience map with capture points and HQs, not an Arcade converter arena)');

    let settings = null, maps = [];
    if (value('--experience')) {
        const experience = JSON.parse(await readFile(value('--experience'), 'utf8'));
        settings = readExperienceSettings(experience);
        if (rawMap && !spatialFile) maps = readExperienceMaps(experience);
    }
    // The map comes from the spatial file if one is given, else from the experience export.
    const spatial = spatialFile ? JSON.parse(await readFile(spatialFile, 'utf8')) : maps[0]?.map ?? null;
    if (rawMap && !spatial) throw new Error('No map: give a spatial file, or an --experience export that contains one');
    const generated = preparePortal(await readFile(script, 'utf8'), JSON.parse(await readFile(stringsFile, 'utf8')), spatial,
        { rawMap, settings, maps: maps.length ? maps : null });
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, generated);
    console.log(`Prepared ${path.relative(process.cwd(), out)}. Open ${rawMap ? `/simulator.html${name === 'experience' ? '' : `?experience=${name}`}` : '/portal.html'} with the development server.`);
}
