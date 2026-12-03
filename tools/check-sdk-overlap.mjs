// Checks that nothing from your own Portal SDK has been copied into this repository's history. It reads the text files of the SDK
// folder, then looks at every line ever added on a branch for (1) a long line that also appears in the SDK and (2) a run of
// words that also appears there. It finds copied wording only: it cannot tell a paraphrase from original writing, and it reads
// no binary files. Generic matches (licence boilerplate, one-line API calls) are expected; read each one.
//
//   node tools/check-sdk-overlap.mjs [--sdk <folder>] [--rev main] [--min-line 40] [--words 8]
//
// The SDK is found as for prepare-portal (see sdk-convert.mjs). Exit code 1 when anything matched.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findSdk } from './sdk-convert.mjs';

const SKIP_FOLDERS = new Set(['python', 'venv', 'node_modules', '.git', '.godot', 'export']);
const TEXT_EXTENSIONS = new Set(['.ts', '.js', '.md', '.json', '.py', '.tscn', '.gd', '.html', '.txt', '.tres', '.cfg', '.strings']);
const MAX_FILE_BYTES = 30e6;
const IGNORED_FILES = /(^|\/)(package-lock\.json|LICENSE)$|^public\/licenses\//;

export const normalizeLine = line => line.trim().replace(/\s+/g, ' ');
export const wordsOf = text => text.toLowerCase().replace(/[^a-z0-9_ ]+/g, ' ').split(/\s+/).filter(Boolean);
const phrases = (text, size) => {
    const words = wordsOf(text), found = [];
    for (let i = 0; i + size <= words.length; i++) found.push(words.slice(i, i + size).join(' '));
    return found;
};

/** The text files of an SDK folder as `{ path, text }`, skipping the bundled Python, virtual environments and exports. */
export function readSdkTexts(root, { list = directory => readdirSync(directory, { withFileTypes: true }), read = file => readFileSync(file, 'utf8'),
    size = file => statSync(file).size } = {}) {
    const files = [];
    (function walk(directory) {
        for (const entry of list(directory)) {
            const full = path.join(directory, entry.name);
            if (entry.isDirectory()) { if (!SKIP_FOLDERS.has(entry.name)) walk(full); continue; }
            if (!TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) || size(full) > MAX_FILE_BYTES) continue;
            try { files.push({ path: path.relative(root, full), text: read(full) }); } catch { /* unreadable: skip */ }
        }
    })(root);
    return files;
}

/** Lookup tables over the SDK text: every distinct long line, and every run of `words` words, each pointing at its first file. */
export function buildIndex(sdkFiles, { minLine = 40, words = 8 } = {}) {
    const lines = new Map(), runs = new Map();
    for (const { path: file, text } of sdkFiles) {
        for (const raw of text.split(/\r?\n/)) {
            const line = normalizeLine(raw);
            if (line.length >= minLine && !lines.has(line)) lines.set(line, file);
            for (const run of phrases(line, words)) if (!runs.has(run)) runs.set(run, file);
        }
    }
    return { lines, runs, minLine, words };
}

/**
 * Compares added lines (`{ commit, file, text }`) with the index. One result per file and kind and match, so a line that was
 * added again in many commits is reported once, at its first commit.
 */
export function findOverlaps(added, index) {
    const results = new Map();
    for (const { commit, file, text } of added) {
        if (IGNORED_FILES.test(file)) continue;
        const line = normalizeLine(text);
        const note = (kind, match, sdkFile) => {
            const key = `${file}|${kind}|${match}`;
            if (!results.has(key)) results.set(key, { commit, file, kind, text: line, sdkFile });
        };
        if (line.length >= index.minLine && index.lines.has(line)) { note('line', line, index.lines.get(line)); continue; }
        for (const run of phrases(line, index.words)) if (index.runs.has(run)) { note('phrase', run, index.runs.get(run)); break; }
    }
    return [...results.values()];
}

/** Every line added on `rev` as `{ commit, file, text }`, oldest first. */
export function readAddedLines(rev, cwd) {
    const output = execFileSync('git', ['log', rev, '--reverse', '-p', '--no-color', '--no-renames', '--format=@@COMMIT %h'], { cwd, encoding: 'utf8', maxBuffer: 1 << 30 });
    const added = [];
    let commit = '', file = '';
    for (const row of output.split('\n')) {
        if (row.startsWith('@@COMMIT ')) commit = row.slice(9);
        else if (row.startsWith('+++ b/')) file = row.slice(6);
        else if (row.startsWith('+') && !row.startsWith('+++')) added.push({ commit, file, text: row.slice(1) });
    }
    return added;
}

const option = (args, name, fallback) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : fallback; };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const sdk = findSdk({ explicit: option(args, '--sdk') });
    if (!sdk) { console.error('No Portal SDK found. Pass --sdk <folder> or set PORTAL_SDK.'); process.exit(2); }
    const index = buildIndex(readSdkTexts(sdk.root), { minLine: Number(option(args, '--min-line', 40)), words: Number(option(args, '--words', 8)) });
    const repo = fileURLToPath(new URL('../', import.meta.url));
    const results = findOverlaps(readAddedLines(option(args, '--rev', 'main'), repo), index);
    console.log(`Compared the history of ${option(args, '--rev', 'main')} with the SDK at ${sdk.root}: ${results.length} match${results.length === 1 ? '' : 'es'}.`);
    for (const r of results) console.log(`${r.commit} ${r.file} [${r.kind}] ${r.text.slice(0, 140)}\n    also in the SDK: ${r.sdkFile}`);
    process.exitCode = results.length ? 1 : 0;
}
