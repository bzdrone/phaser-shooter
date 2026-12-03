import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildExamples } from '../tools/build-examples.mjs';

// Scratch folders go under the ignored local/ folder, not the system temp folder.
const scratch = async name => { const base = fileURLToPath(new URL('../local/test-scratch/', import.meta.url)); await mkdir(base, { recursive: true }); return mkdtemp(path.join(base, name)); };

test('the built-in examples are built into static modules and a list the page can read', async () => {
    const out = await scratch('examples-out-');
    try {
        const list = await buildExamples({ out });
        assert.ok(list.length >= 1 && list.every(e => e.id && e.name && e.blurb), 'every example has an id, a name and a blurb');
        assert.deepEqual(JSON.parse(await readFile(path.join(out, 'index.json'), 'utf8')), list);
        for (const { id } of list) {
            const module = await import(pathToFileURL(path.join(out, `${id}.js`)).href);
            assert.equal(typeof module.createEvents, 'function', `${id} exports its events`);
            assert.ok(module.map?.Portal_Dynamic?.length, `${id} carries its map`);
            assert.match(await readFile(path.join(out, `${id}.js`), 'utf8'), /^\/\/ Built-in example/, 'no "do not publish" header on a published example');
        }
    } finally { await rm(out, { recursive: true, force: true }); }
});

test('an example with a bad id or a missing file is refused clearly', async () => {
    const examples = await scratch('examples-in-');
    const out = await scratch('examples-out-');
    try {
        await writeFile(path.join(examples, 'index.json'), JSON.stringify([{ id: 'Bad Id', name: 'x', blurb: 'x' }]));
        await assert.rejects(buildExamples({ examples, out }), /Bad example id/);
        await writeFile(path.join(examples, 'index.json'), JSON.stringify([{ id: 'missing', name: 'x', blurb: 'x' }]));
        await assert.rejects(buildExamples({ examples, out }), /ENOENT/);
    } finally { await rm(examples, { recursive: true, force: true }); await rm(out, { recursive: true, force: true }); }
});
