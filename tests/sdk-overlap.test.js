import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex, countCommits, findOverlaps, readAddedLines, readSdkTexts, upstreamOf } from '../tools/check-sdk-overlap.mjs';

// Scratch folders go under the ignored local/ folder, not the system temp folder.
const scratch = async name => { const base = fileURLToPath(new URL('../local/test-scratch/', import.meta.url)); await mkdir(base, { recursive: true }); return mkdtemp(path.join(base, name)); };

// Synthetic stand-in for an SDK: nothing here is real SDK text.
const sdk = [
    { path: 'docs/a.md', text: 'Frobnicates the widget queue until every sprocket has been calibrated twice.\nshort line\n' },
    { path: 'code/b.ts', text: 'export function Zork(): void {\r\n  const quasar = pulsar.align(grommet, flange, 42);\r\n}\r\n' },
];
const index = buildIndex(sdk, { minLine: 30, words: 6 });
const added = (text, file = 'NOTES.md', commit = 'c1') => ({ commit, file, text });

test('a long line that also appears in the SDK is found, whatever its spacing', () => {
    const found = findOverlaps([added('    const quasar =   pulsar.align(grommet, flange, 42);')], index);
    assert.equal(found.length, 1);
    assert.deepEqual([found[0].kind, found[0].sdkFile], ['line', 'code/b.ts']);
});

test('a run of shared words is found inside different surrounding text', () => {
    const found = findOverlaps([added('We note it frobnicates the widget queue until every sprocket, as promised.')], index);
    assert.equal(found.length, 1);
    assert.equal(found[0].kind, 'phrase');
});

test('original writing, short lines and ignored files are not reported', () => {
    assert.deepEqual(findOverlaps([added('The simulator deploys a waiting soldier at a random spawn point.'), added('short line'),
        added('Frobnicates the widget queue until every sprocket has been calibrated twice.', 'package-lock.json'),
        added('Frobnicates the widget queue until every sprocket has been calibrated twice.', 'LICENSE')], index), []);
});

test('the same match added again later is reported once, at its first commit', () => {
    const line = 'Frobnicates the widget queue until every sprocket has been calibrated twice.';
    const found = findOverlaps([added(line, 'A.md', 'first'), added(line, 'A.md', 'second'), added(line, 'B.md', 'third')], index);
    assert.deepEqual(found.map(r => `${r.file}@${r.commit}`), ['A.md@first', 'B.md@third']);
});

test('SDK text is read from text files only, without the bundled Python or virtual environments', async () => {
    const root = await scratch('sdk-overlap-');
    try {
        for (const [file, text] of [['code/a.ts', 'alpha'], ['docs/b.md', 'beta'], ['python/c.py', 'gamma'], ['venv/d.py', 'delta'], ['code/e.glb', 'epsilon']]) {
            await mkdir(path.join(root, path.dirname(file)), { recursive: true });
            await writeFile(path.join(root, file), text);
        }
        assert.deepEqual(readSdkTexts(root).map(f => f.path).sort(), [path.join('code', 'a.ts'), path.join('docs', 'b.md')]);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('added lines are read from a repository history, with the commit and file of each', async () => {
    const root = await scratch('sdk-overlap-git-');
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, encoding: 'utf8' });
    try {
        git('init', '-q', '-b', 'main');
        await writeFile(path.join(root, 'one.txt'), 'first line\n');
        git('add', '.'); git('commit', '-q', '-m', 'one');
        await writeFile(path.join(root, 'one.txt'), 'first line\nsecond line\n');
        git('add', '.'); git('commit', '-q', '-m', 'two');
        const lines = readAddedLines('main', root);
        assert.deepEqual(lines.map(l => [l.file, l.text]), [['one.txt', 'first line'], ['one.txt', 'second line']]);
        assert.notEqual(lines[0].commit, lines[1].commit);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('only the commits since the last push are read when there is an upstream branch, or since a ref you name', async () => {
    const root = await scratch('sdk-overlap-push-');
    const remote = await scratch('sdk-overlap-remote-');
    const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8' });
    try {
        git(remote, 'init', '-q', '--bare', '-b', 'main');
        git(root, 'init', '-q', '-b', 'main');
        const commit = async (text, message) => { await writeFile(path.join(root, 'f.txt'), text); git(root, 'add', '.'); git(root, 'commit', '-q', '-m', message); };
        await commit('one\n', 'one');
        assert.equal(upstreamOf('main', root), undefined, 'no upstream before the first push');
        git(root, 'remote', 'add', 'origin', remote);
        git(root, 'push', '-q', '-u', 'origin', 'main');
        assert.equal(upstreamOf('main', root), 'origin/main');
        assert.equal(countCommits('main', root, 'origin/main'), 0, 'nothing new since the push');
        await commit('one\ntwo\n', 'two');
        await commit('one\ntwo\nthree\n', 'three');
        assert.equal(countCommits('main', root, 'origin/main'), 2);
        assert.equal(countCommits('main', root), 3, 'the whole history without a ref');
        assert.deepEqual(readAddedLines('main', root, 'origin/main').map(l => l.text), ['two', 'three']);
        assert.deepEqual(readAddedLines('main', root, 'main~1').map(l => l.text), ['three'], 'since a ref you name');
        assert.deepEqual(readAddedLines('main', root).map(l => l.text), ['one', 'two', 'three'], 'the whole history');
    } finally { await rm(root, { recursive: true, force: true }); await rm(remote, { recursive: true, force: true }); }
});
