// Finds the files of a Portal experience in one folder, the way a creator keeps them: the TypeScript script, its strings file and
// the experience export (a JSON file holding the rules, the attached maps and the settings), side by side. Files are recognised
// by their names where those are conventional (`.ts`, `<name>.strings.json`, `.spatial.json`) and by their contents where they
// are not (the export can be called anything). Only the top level of the folder is looked at.

/** JSON files that sit in an experience folder but are never the export. */
const NOT_THE_EXPORT = new Set(['tsconfig.json', 'package.json', 'package-lock.json', 'modinfo.json']);

/** True for the parsed contents of an experience export: team composition, a map rotation, or mutators beside the rules. */
export function looksLikeExperienceExport(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    return Array.isArray(value.mapRotation) || Array.isArray(value.teamComposition) || (Boolean(value.mutators) && Boolean(value.workspace));
}

const stem = name => name.replace(/\.ts$/i, '');
const list = names => names.map(name => `"${name}"`).join(', ');

/**
 * @param {string[]} names the file names in the folder
 * @param {(name: string) => unknown} readJson the parsed JSON of a file, or undefined when it cannot be read
 * @returns {{ script: string, strings: string|undefined, experience: string|undefined, spatial: string|undefined, scenes: string[], notes: string[] }}
 *   `scenes` are Godot scene files (.tscn), a last resort for the map when there is no export or map file
 * @throws {Error} with a plain description of what is missing or ambiguous
 */
export function findExperienceFiles(names, readJson) {
    const notes = [];
    const lower = name => name.toLowerCase();

    const scripts = names.filter(n => lower(n).endsWith('.ts') && !lower(n).endsWith('.d.ts') && !lower(n).startsWith('readme'));
    if (!scripts.length) throw new Error('No TypeScript script (.ts) found in the folder.');
    const stringsFiles = names.filter(n => lower(n).endsWith('.strings.json'));

    let script = scripts[0];
    if (scripts.length > 1) {
        const withStrings = scripts.filter(s => stringsFiles.includes(`${stem(s)}.strings.json`));
        if (withStrings.length !== 1) {
            throw new Error(`Found several scripts (${list(scripts)}) and cannot tell which is yours. Keep one script per folder, or name the files on the command line.`);
        }
        script = withStrings[0];
        notes.push(`Several scripts found; using ${script}, the one with a strings file beside it.`);
    }

    let strings = stringsFiles.find(s => s === `${stem(script)}.strings.json`);
    if (!strings && stringsFiles.length === 1) {
        strings = stringsFiles[0];
        notes.push(`The strings file is not named after the script; using ${strings}.`);
    } else if (!strings && stringsFiles.length > 1) {
        throw new Error(`Found several strings files (${list(stringsFiles)}); name yours "${stem(script)}.strings.json".`);
    } else if (!strings) {
        notes.push(`No strings file (${stem(script)}.strings.json) found; using an empty one. A script that reads a string key will fail.`);
    }

    const candidates = names.filter(n => lower(n).endsWith('.json') && !lower(n).endsWith('.strings.json') && !lower(n).endsWith('.spatial.json')
        && !NOT_THE_EXPORT.has(lower(n)));
    const exports = candidates.filter(n => looksLikeExperienceExport(readJson(n)));
    if (exports.length > 1) throw new Error(`Found several experience exports (${list(exports)}); keep one in the folder.`);
    const experience = exports[0];

    const spatialFiles = names.filter(n => lower(n).endsWith('.spatial.json'));
    let spatial;
    if (spatialFiles.length === 1) spatial = spatialFiles[0];
    else if (spatialFiles.length > 1 && !experience) throw new Error(`Found several map files (${list(spatialFiles)}) and no experience export; keep one.`);

    const scenes = names.filter(n => lower(n).endsWith('.tscn'));
    return { script, strings, experience, spatial, scenes, notes };
}
