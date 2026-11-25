// Turns Godot scene files (.tscn) into the spatial maps the simulator reads, by running the converter that ships with the
// creator's own Portal SDK (`code/gdconverter`, run with the SDK's bundled Python). Nothing from the SDK is copied into this
// repository: the SDK is looked up on the creator's machine. Windows only for now.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

const CONVERTER = path.join('code', 'gdconverter', 'src', 'gdconverter', 'export_tscn.py');

/** Folder names that count as a Portal SDK: "PortalSDK" followed by anything (a version, a date), in any capitalisation. */
export const isSdkFolderName = name => name.toLowerCase().startsWith('portalsdk');

const driveRoots = (exists = existsSync) => [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(letter => `${letter}:\\`).filter(root => exists(root));

const subfolders = directory => {
    try { return readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name); } catch { return []; }
};

/**
 * Every Portal SDK folder that can be found, best first. A folder counts when it has the scene converter. Looked at, in this
 * order: `--sdk`, the PORTAL_SDK environment variable, then folders named like PortalSDK at the root of a drive, in the home
 * folder and in Documents. Among those found by name, a later version in the name wins ("PortalSDK-2.1.2" over "PortalSDK-2.0").
 */
export function findSdks({ explicit, env = process.env, home = homedir(), drives = driveRoots(), list = subfolders, exists = existsSync } = {}) {
    const found = [];
    const add = (folder, source) => {
        const root = path.resolve(folder);
        if (exists(path.join(root, CONVERTER)) && !found.some(entry => entry.root === root)) found.push({ root, source });
    };
    if (explicit) add(explicit, '--sdk');
    if (env.PORTAL_SDK) add(env.PORTAL_SDK, 'PORTAL_SDK');
    const byName = [];
    for (const parent of [...drives, home, path.join(home, 'Documents')]) {
        for (const name of list(parent)) if (isSdkFolderName(name)) byName.push({ root: path.join(parent, name), name });
    }
    byName.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const { root } of byName) add(root, 'found by name');
    return found;
}

/** The best SDK, with any others that were found, or undefined. */
export function findSdk(options) {
    const [best, ...others] = findSdks(options);
    return best && { ...best, others: others.map(entry => entry.root) };
}

/** The command that converts one scene: the SDK's bundled Python (else `python`) running its `export_tscn` module. */
export function buildConvertCommand({ sdk, scene, outDir, exists = existsSync }) {
    const bundled = path.join(sdk, 'python', 'python.exe');
    return {
        command: exists(bundled) ? bundled : 'python',
        args: ['-m', 'gdconverter.export_tscn', scene, path.join(sdk, 'FbExportData'), outDir],
        env: { PYTHONPATH: path.join(sdk, 'code', 'gdconverter', 'src') },
        output: path.join(outDir, `${path.basename(scene).replace(/\.tscn$/i, '')}.spatial.json`),
    };
}

const run = ({ command, args, env }) => new Promise((resolve, reject) => {
    execFile(command, args, { env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
        if (error) reject(new Error(`${error.message}\n${String(stderr || stdout).trim().split('\n').slice(-6).join('\n')}`));
        else resolve();
    });
});

/**
 * Converts each scene with the SDK and returns the maps as `{ id, map }` (id: the scene's name).
 * @param {{sdk: string, scenes: string[], outDir: string, runner?: Function}} options `runner` is for tests
 */
export async function convertScenes({ sdk, scenes, outDir, runner = run }) {
    await mkdir(outDir, { recursive: true });
    const maps = [];
    for (const scene of scenes) {
        const plan = buildConvertCommand({ sdk, scene, outDir });
        await runner(plan);
        maps.push({ id: path.basename(scene).replace(/\.tscn$/i, ''), map: JSON.parse(await readFile(plan.output, 'utf8')) });
    }
    return maps;
}
