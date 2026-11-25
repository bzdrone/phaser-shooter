// Compile a deliberately selected, trusted Portal script for the local preview.
// Not a sandbox: scripts execute JavaScript in the preview page. Never use unknown scripts.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readSpatialArena } from '../src/portal/arena.js';

/**
 * @param {object} [options]
 * @param {boolean} [options.rawMap] keep the spatial file as a full experience map (capture points, HQs, ...) instead of
 *   reading it as the Arcade converter's arena; the module then exports `map` and `level` is null
 */
export function preparePortal(source, strings, spatial = null, { rawMap = false } = {}) {
    const withoutModlib = source.replace(/^import \* as modlib from ['"]modlib['"];?\s*$/gm, '');
    if (/^\s*import\b/m.test(withoutModlib)) throw new Error('Only the modlib import is supported in this preview');
    const js = stripTypeScriptTypes(withoutModlib, { mode: 'transform' });
    const events = [...js.matchAll(/^export (?:async )?function (On\w+)\(/gm)].map(match => match[1]);
    if (!events.includes('OnGameModeStarted')) throw new Error('Expected an exported OnGameModeStarted event');
    const body = js.replace(/^export (?=(?:async )?function On\w+\()/gm, '');
    if (/^\s*export\b/m.test(body)) throw new Error('Only Portal event function exports are supported');
    return `// Generated trusted local preview. Do not publish.\nexport const strings = ${JSON.stringify(strings)};\nexport const level = ${JSON.stringify(spatial && !rawMap ? readSpatialArena(spatial) : null)};\nexport const map = ${JSON.stringify(spatial && rawMap ? spatial : null)};\nexport function createEvents(mod, modlib) {\n${body}\nreturn { ${events.join(', ')} };\n}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const rawMap = args.includes('--map');
    const nameAt = args.indexOf('--name');
    const name = nameAt >= 0 ? args[nameAt + 1] : 'conquest';
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('--name must be lowercase letters, digits and hyphens');
    // A full experience map is written to <name>.js (default conquest) so it cannot overwrite a prepared arena mod (mod.js).
    const out = fileURLToPath(new URL(`../local/portal-preview/${rawMap ? name : 'mod'}.js`, import.meta.url));
    const [script, stringsFile, spatialFile] = args.filter((arg, i) => arg !== '--map' && arg !== '--name' && (nameAt < 0 || i !== nameAt + 1));
    if (!script || !stringsFile) throw new Error('Usage: node tools/prepare-portal.mjs <trusted-script.ts> <strings.json> [spatial.json] [--map] [--name <name>] (--name: the output is local/portal-preview/<name>.js, so several experiences can be prepared; --map: the spatial file is a full experience map with capture points and HQs, not an Arcade converter arena)');
    const generated = preparePortal(await readFile(script, 'utf8'), JSON.parse(await readFile(stringsFile, 'utf8')),
        spatialFile ? JSON.parse(await readFile(spatialFile, 'utf8')) : null, { rawMap });
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, generated);
    console.log(`Prepared ${path.relative(process.cwd(), out)}. Open ${rawMap ? `/conquest.html${name === 'conquest' ? '' : `?experience=${name}`}` : '/portal.html'} with the development server.`);
}
