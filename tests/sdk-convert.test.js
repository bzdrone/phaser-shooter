import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildConvertCommand, convertScenes, findSdk, isSdkFolderName } from '../tools/sdk-convert.mjs';
import { findExperienceFiles } from '../src/portal/project.js';

const converter = path.join('code', 'gdconverter', 'src', 'gdconverter', 'export_tscn.py');

// A fake file system: folders by path, and which folders hold the scene converter.
const fakeFs = (folders, withConverter) => ({
    list: directory => folders[path.resolve(directory)] ?? [],
    exists: file => withConverter.some(root => path.resolve(file) === path.resolve(path.join(root, converter))),
});
const at = (...parts) => path.resolve(path.join(...parts));

test('folders named PortalSDK with anything after the name count, in any capitalisation, and others do not', () => {
    for (const name of ['PortalSDK', 'PortalSDK-2.1.2.0', 'portalsdk_beta', 'PORTALSDK 2026']) assert.equal(isSdkFolderName(name), true, name);
    for (const name of ['SDKPortal', 'My PortalSDK', 'Portal', 'Documents']) assert.equal(isSdkFolderName(name), false, name);
});

test('the SDK is found at the root of a drive, in the home folder, or in Documents', () => {
    const home = at('C:/Users/me');
    for (const [parent, name] of [['D:/', 'PortalSDK'], [home, 'PortalSDK-2.1'], [path.join(home, 'Documents'), 'portalsdk_2026']]) {
        const root = at(parent, name);
        const files = fakeFs({ [at(parent)]: [name, 'Other'] }, [root]);
        const found = findSdk({ env: {}, home, drives: ['C:/', 'D:/'], ...files });
        assert.equal(found.root, root, parent);
        assert.equal(found.source, 'found by name');
    }
});

test('a folder that looks like the SDK but lacks the scene converter is not used', () => {
    const files = fakeFs({ [at('C:/')]: ['PortalSDK'] }, []);
    assert.equal(findSdk({ env: {}, home: at('C:/Users/me'), drives: ['C:/'], ...files }), undefined);
});

test('--sdk and PORTAL_SDK come before the search, and the best of several found SDKs is the latest version', () => {
    const home = at('C:/Users/me');
    const folders = { [at('C:/')]: ['PortalSDK-2.0', 'PortalSDK-2.10', 'PortalSDK-2.9'] };
    const roots = ['PortalSDK-2.0', 'PortalSDK-2.10', 'PortalSDK-2.9'].map(name => at('C:/', name));
    const files = fakeFs(folders, [...roots, at('E:/Mine'), at('F:/FromEnv')]);
    const base = { home, drives: ['C:/'], ...files };
    const search = findSdk({ env: {}, ...base });
    assert.equal(search.root, at('C:/PortalSDK-2.10'), 'numeric order: 2.10 is later than 2.9');
    assert.deepEqual(search.others, [at('C:/PortalSDK-2.9'), at('C:/PortalSDK-2.0')]);
    assert.equal(findSdk({ explicit: 'E:/Mine', env: { PORTAL_SDK: 'F:/FromEnv' }, ...base }).root, at('E:/Mine'));
    assert.equal(findSdk({ env: { PORTAL_SDK: 'F:/FromEnv' }, ...base }).root, at('F:/FromEnv'));
    assert.equal(findSdk({ env: {}, home, drives: [], list: () => [], exists: () => false }), undefined);
});

test("the convert command uses the bundled Python of the SDK when it is there, else python, with the converter on its path", () => {
    const sdk = at('C:/Sdk');
    const bundled = path.join(sdk, 'python', 'python.exe');
    const withBundled = buildConvertCommand({ sdk, scene: 'C:/proj/Level.tscn', outDir: 'C:/out', exists: file => file === bundled });
    assert.equal(withBundled.command, bundled);
    assert.deepEqual(withBundled.args, ['-m', 'gdconverter.export_tscn', 'C:/proj/Level.tscn', path.join(sdk, 'FbExportData'), 'C:/out']);
    assert.equal(withBundled.env.PYTHONPATH, path.join(sdk, 'code', 'gdconverter', 'src'));
    assert.equal(withBundled.output, path.join('C:/out', 'Level.spatial.json'));
    assert.equal(buildConvertCommand({ sdk, scene: 'a.tscn', outDir: 'o', exists: () => false }).command, 'python');
});

test('each scene is converted in turn and returned as a map named after the scene', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'scenes-'));
    try {
        const ran = [];
        const runner = async plan => {
            ran.push(path.basename(plan.args[2]));
            await writeFile(plan.output, JSON.stringify({ Portal_Dynamic: [{ type: 'HQ_PlayerSpawner', from: path.basename(plan.args[2]) }], Static: [] }));
        };
        const maps = await convertScenes({ sdk: path.resolve('C:/Sdk'), scenes: ['x/First.tscn', 'x/Second.TSCN'], outDir: dir, runner });
        assert.deepEqual(ran, ['First.tscn', 'Second.TSCN']);
        assert.deepEqual(maps.map(m => m.id), ['First', 'Second']);
        assert.equal(maps[1].map.Portal_Dynamic[0].from, 'Second.TSCN');
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('a failing conversion is reported, not swallowed', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'scenes-'));
    try {
        await assert.rejects(convertScenes({ sdk: path.resolve('C:/Sdk'), scenes: ['x/Bad.tscn'], outDir: dir, runner: async () => { throw new Error('converter failed'); } }), /converter failed/);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('scene files in a project folder are reported, as the last resort for the map', () => {
    const found = findExperienceFiles(['Mode.ts', 'Mode.strings.json', 'Level.tscn', 'Other.tscn'], () => undefined);
    assert.deepEqual(found.scenes, ['Level.tscn', 'Other.tscn']);
    assert.equal(found.experience, undefined);
    assert.equal(found.spatial, undefined);
});
