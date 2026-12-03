// Compile a deliberately selected, trusted Portal script for the local preview.
// Not a sandbox: scripts execute JavaScript in the preview page. Never use unknown scripts.
import { readFileSync } from 'node:fs';
import { readFile, readdir, stat, mkdir, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readExperienceMaps, readExperienceSettings } from '../src/portal/experience.js';
import { isPropType } from '../src/portal/props.js';
import { findExperienceFiles } from '../src/portal/project.js';
import { readPropSizes } from './model-sizes.mjs';
import { convertScenes, findSdk } from './sdk-convert.mjs';

/**
 * @param {object} [options]
 * @param {object[]|null} [options.maps] every map of the experience, `{ id, map }`, for the page's map drop-down
 * @param {object|null} [options.settings] the few experience settings to carry along (see experience.js), or null for defaults
 * @param {object|null} [options.propSizes] size in metres of each prop type (from the SDK's models), so the page can draw footprints
 */
export function preparePortal(source, strings, spatial = null, { settings = null, maps = null, propSizes = null } = {}) {
    const withoutModlib = source.replace(/^import \* as modlib from ['"]modlib['"];?\s*$/gm, '');
    if (/^\s*import\b/m.test(withoutModlib)) throw new Error('Only the modlib import is supported in this preview');
    const js = stripTypeScriptTypes(withoutModlib, { mode: 'transform' });
    // Hand-written experiences export helpers, classes and constants beside the event functions (and some have no
    // OnGameModeStarted). Every top-level export keyword is dropped; the exported On* functions are the events.
    const events = [...js.matchAll(/^export (?:async )?function (On\w+)\(/gm)].map(match => match[1]);
    if (!events.length) throw new Error('Expected at least one exported event function, such as OnGameModeStarted');
    const body = js.replace(/^export (?=(?:async\s+)?(?:function|class|const|let|var|enum)\b)/gm, '');
    if (/^\s*export\b/m.test(body)) throw new Error('Only exported functions, classes and variables are supported (not export lists or default exports)');
    return `// Generated trusted local preview. Do not publish.\nexport const strings = ${JSON.stringify(strings)};\nexport const map = ${JSON.stringify(spatial ?? null)};\nexport const settings = ${JSON.stringify(settings)};\nexport const maps = ${JSON.stringify(maps)};\nexport const propSizes = ${JSON.stringify(propSizes)};\nexport function createEvents(mod, modlib) {\n${body}\nreturn { ${events.join(', ')} };\n}\n`;
}

const USAGE = `Usage:
  node tools/prepare-portal.mjs <folder>
      The folder holds your experience: the TypeScript script, its strings file (<name>.strings.json) and your experience export
      (the .json with the rules, maps and settings). They are found by name and contents.
  node tools/prepare-portal.mjs <script.ts> <strings.json> [<map.spatial.json>] [--experience <export.json>]
      The same, naming each file. --experience reads the maps (when no spatial file is given), the team sizes and the name from your export.
Either form takes --name <name> (default "experience"): the output is local/portal-preview/<name>.js, so several experiences
can be prepared and opened with ?experience=<name>.`;

async function main() {
    const args = process.argv.slice(2);
    const value = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
    const name = value('--name') ?? 'experience';
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('--name must be lowercase letters, digits and hyphens');
    const valueIndexes = new Set(['--name', '--experience', '--sdk'].map(f => args.indexOf(f) + 1).filter(i => i > 0));
    const positional = args.filter((arg, i) => !arg.startsWith('--') && !valueIndexes.has(i));
    if (!positional.length) throw new Error(USAGE);

    let script, stringsFile, spatialFile, experienceFile = value('--experience');
    let scenePaths = [];
    const inFolder = (await stat(positional[0])).isDirectory();
    if (inFolder) {
        const folder = positional[0];
        const names = (await readdir(folder, { withFileTypes: true })).filter(entry => entry.isFile()).map(entry => entry.name);
        const cache = new Map();
        const readJson = file => {
            if (!cache.has(file)) {
                try { cache.set(file, JSON.parse(readFileSync(path.join(folder, file), 'utf8'))); } catch { cache.set(file, undefined); }
            }
            return cache.get(file);
        };
        const found = findExperienceFiles(names, readJson);
        scenePaths = found.scenes.map(file => path.join(folder, file));
        const at = file => file && path.join(folder, file);
        [script, stringsFile, spatialFile, experienceFile] = [at(found.script), at(found.strings), at(found.spatial), at(found.experience)];
        for (const note of found.notes) console.log(`Note: ${note}`);
        console.log(`Using ${found.script}${found.strings ? `, ${found.strings}` : ''}${found.experience ? `, ${found.experience}` : ''}${found.spatial ? `, ${found.spatial}` : ''}.`);
    } else {
        [script, stringsFile, spatialFile] = positional;
        if (!script || !stringsFile) throw new Error(USAGE);
    }

    let settings = null, maps = [];
    if (experienceFile) {
        const experience = JSON.parse(await readFile(experienceFile, 'utf8'));
        settings = readExperienceSettings(experience);
        if (!spatialFile) maps = readExperienceMaps(experience);
    }
    // Last resort for the map: Godot scenes, converted with the creator's own Portal SDK.
    if (!spatialFile && !maps.length && scenePaths.length) {
        if (process.platform !== 'win32') throw new Error('Converting Godot scenes is supported on Windows only for now. Put your experience export or a .spatial.json in the folder instead.');
        const sdk = findSdk({ explicit: value('--sdk') });
        if (!sdk) throw new Error('Found Godot scene files (.tscn) but no Portal SDK to convert them with. It is looked for in a folder named PortalSDK (anything may follow the name) at the root of a drive, in your home folder and in Documents; or set PORTAL_SDK to the SDK folder, or pass --sdk <folder>. You can also put your experience export or a .spatial.json in the folder.');
        if (sdk.others.length) console.log(`Note: more than one Portal SDK found; using ${sdk.root}. Also found: ${sdk.others.join(', ')}. Pass --sdk <folder> to choose another.`);
        console.log(`Converting ${scenePaths.length} scene${scenePaths.length === 1 ? '' : 's'} with the Portal SDK at ${sdk.root}...`);
        maps = await convertScenes({ sdk: sdk.root, scenes: scenePaths, outDir: fileURLToPath(new URL(`../local/portal-preview/scenes/${name}`, import.meta.url)) });
    }
    // The map comes from the spatial file if one is given, else from the experience export.
    const spatial = spatialFile ? JSON.parse(await readFile(spatialFile, 'utf8')) : maps[0]?.map ?? null;
    if (!spatial) {
        throw new Error(inFolder ? `No map found: put your experience export (it holds the maps) or a .spatial.json in the folder.`
            : 'No map: give a spatial file, or an --experience export that contains one.');
    }
    const strings = stringsFile ? JSON.parse(await readFile(stringsFile, 'utf8')) : {};
    // Prop sizes come from the creator's own SDK models, when an SDK is found; without one the props are simply not drawn.
    let propSizes = null;
    const types = new Set([spatial, ...maps.map(entry => entry.map)].flatMap(map => (map?.Portal_Dynamic ?? []).map(entry => entry.type)).filter(isPropType));
    // Props the script spawns at runtime (`mod.RuntimeSpawn_Common.<Name>`) need sizes too, though the map does not place them.
    for (const match of (await readFile(script, 'utf8')).matchAll(/\bRuntimeSpawn_\w+\.(\w+)/g)) if (isPropType(match[1])) types.add(match[1]);
    const sdkForProps = findSdk({ explicit: value('--sdk') });
    if (sdkForProps) {
        propSizes = readPropSizes({ sdk: sdkForProps.root, types });
        console.log(`Read the size of ${Object.keys(propSizes).length} prop type${Object.keys(propSizes).length === 1 ? '' : 's'} from the SDK's models at ${sdkForProps.root}.`);
    } else console.log('Note: no Portal SDK found, so props (walls, crates, barriers) are not drawn. See PREPARING_EXPERIENCES.md for where the SDK is looked for.');
    const generated = preparePortal(await readFile(script, 'utf8'), strings, spatial, { settings, maps: maps.length ? maps : null, propSizes });
    const out = fileURLToPath(new URL(`../local/portal-preview/${name}.js`, import.meta.url));
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, generated);
    const page = `/simulator.html${name === 'experience' ? '' : `?experience=${name}`}`;
    console.log(`Prepared ${path.relative(process.cwd(), out)}. Run \`npm run dev\` and open ${page} (reload the page after preparing again).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch(error => { console.error(`\n${error.message}`); process.exitCode = 1; });
}
