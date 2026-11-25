import test from 'node:test';
import assert from 'node:assert/strict';
import { findExperienceFiles, looksLikeExperienceExport } from '../src/portal/project.js';

// Synthetic folders: file names, and the JSON that each readable file holds.
const folder = (files) => ({ names: Object.keys(files), read: name => files[name] });
const find = files => { const { names, read } = folder(files); return findExperienceFiles(names, read); };
const exportJson = { name: 'X', mutators: {}, teamComposition: [], mapRotation: [], workspace: {} };

test('a typical project folder: script, strings and an export with any name', () => {
    const found = find({ 'MyMode.ts': '', 'MyMode.strings.json': {}, 'my-mode_experience.json': exportJson, 'tsconfig.json': { compilerOptions: {} }, 'MyMode.tscn': '' });
    assert.equal(found.script, 'MyMode.ts');
    assert.equal(found.strings, 'MyMode.strings.json');
    assert.equal(found.experience, 'my-mode_experience.json');
    assert.deepEqual(found.notes, []);
});

test('the export is recognised by its contents, so other JSON files are not mistaken for it', () => {
    assert.equal(looksLikeExperienceExport(exportJson), true);
    assert.equal(looksLikeExperienceExport({ teamComposition: [] }), true);
    assert.equal(looksLikeExperienceExport({ mutators: {}, workspace: {} }), true);
    for (const other of [null, 5, 'x', [], {}, { compilerOptions: {} }, { name: 'a', version: '1' }, { mutators: {} }]) assert.equal(looksLikeExperienceExport(other), false);
    const found = find({ 'a.ts': '', 'a.strings.json': {}, 'settings.json': { theme: 'dark' }, 'package.json': { name: 'a' }, 'bundle.json': exportJson });
    assert.equal(found.experience, 'bundle.json');
});

test('several scripts: the one with a strings file beside it, else a clear error', () => {
    const found = find({ 'helper.ts': '', 'main.ts': '', 'main.strings.json': {} });
    assert.equal(found.script, 'main.ts');
    assert.match(found.notes[0], /several scripts/i);
    assert.throws(() => find({ 'a.ts': '', 'b.ts': '' }), /several scripts.*"a\.ts", "b\.ts"/);
    assert.throws(() => find({ 'a.ts': '', 'b.ts': '', 'a.strings.json': {}, 'b.strings.json': {} }), /several scripts/);
});

test('declaration files and readmes are not scripts; a folder with no script is refused', () => {
    assert.throws(() => find({ 'types.d.ts': '', 'README.ts': '', 'x.json': exportJson }), /No TypeScript script/);
    assert.equal(find({ 'types.d.ts': '', 'real.ts': '' }).script, 'real.ts');
});

test('strings: named after the script, else the only one, else an empty one with a note; several unrelated ones are refused', () => {
    assert.equal(find({ 'a.ts': '', 'a.strings.json': {} }).strings, 'a.strings.json');
    const renamed = find({ 'a.ts': '', 'other.strings.json': {} });
    assert.equal(renamed.strings, 'other.strings.json');
    assert.match(renamed.notes[0], /not named after the script/);
    const none = find({ 'a.ts': '' });
    assert.equal(none.strings, undefined);
    assert.match(none.notes[0], /No strings file/);
    assert.throws(() => find({ 'a.ts': '', 'x.strings.json': {}, 'y.strings.json': {} }), /several strings files/);
});

test('several experience exports are refused; none is fine', () => {
    assert.throws(() => find({ 'a.ts': '', 'one.json': exportJson, 'two.json': exportJson }), /several experience exports/);
    assert.equal(find({ 'a.ts': '', 'a.strings.json': {} }).experience, undefined);
});

test('a map file is found for use when there is no export; several need an export to choose from', () => {
    assert.equal(find({ 'a.ts': '', 'level.spatial.json': {} }).spatial, 'level.spatial.json');
    assert.throws(() => find({ 'a.ts': '', 'one.spatial.json': {}, 'two.spatial.json': {} }), /several map files/);
    const withExport = find({ 'a.ts': '', 'one.spatial.json': {}, 'two.spatial.json': {}, 'e.json': exportJson });
    assert.equal(withExport.experience, 'e.json');
    assert.equal(withExport.spatial, undefined);
});

test('file names are matched without regard to case, and unreadable JSON is simply not an export', () => {
    const found = find({ 'Mode.TS': '', 'Mode.STRINGS.JSON': {}, 'broken.json': undefined, 'Export.JSON': exportJson });
    assert.equal(found.script, 'Mode.TS');
    assert.equal(found.experience, 'Export.JSON');
});
