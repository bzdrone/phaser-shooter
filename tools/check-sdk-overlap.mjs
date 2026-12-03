// Checks that nothing from your own Portal SDK has been copied into this repository. It reads the text files of the SDK folder, then
// looks at every line added by the commits you have not pushed yet (or since a commit you name, or in the whole history) for (1) a
// long line that also appears in the SDK and (2) a run of words that also appears there. It finds copied wording only: it cannot tell a paraphrase from original writing, and it reads
// no binary files. Generic matches (licence boilerplate, one-line API calls) are expected; read each one.
//
//   node tools/check-sdk-overlap.mjs [--sdk <folder>] [--rev main] [--since <ref> | --all] [--min-line 40] [--words 8]
//
// By default it checks the commits of the branch (--rev, default main) that its upstream branch does not have, which is what you
// are about to push. --since <ref> checks the commits after a ref (a tag, a commit, origin/main); --all checks the whole history,
// which is worth doing after a change to the rules. The SDK is found as for prepare-portal (see sdk-convert.mjs). Exit code 1 when
// anything matched.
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

/** The upstream branch of `rev` (for example origin/main), or undefined when it has none. */
export function upstreamOf(rev, cwd) {
    try { return execFileSync('git', ['rev-parse', '--abbrev-ref', '--symbolic-full-name', `${rev}@{upstream}`], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined; } catch { return undefined; }
}

/** How many commits `rev` has after `since` (all of them when `since` is not given). */
export function countCommits(rev, cwd, since) {
    return Number(execFileSync('git', ['rev-list', '--count', since ? `${since}..${rev}` : rev], { cwd, encoding: 'utf8' }).trim());
}

/** Every line added on `rev` after `since` (the whole history when it is not given) as `{ commit, file, text }`, oldest first. */
export function readAddedLines(rev, cwd, since) {
    const output = execFileSync('git', ['log', since ? `${since}..${rev}` : rev, '--reverse', '-p', '--no-color', '--no-renames', '--format=@@COMMIT %h'], { cwd, encoding: 'utf8', maxBuffer: 1 << 30 });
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
    const repo = fileURLToPath(new URL('../', import.meta.url));
    const rev = option(args, '--rev', 'main');
    const since = args.includes('--all') ? undefined : option(args, '--since') ?? upstreamOf(rev, repo);
    if (!since && !args.includes('--all')) {
        console.error(`${rev} has no upstream branch, so there is no "since the last push". Pass --since <ref> (a commit or tag you published) or --all for the whole history.`);
        process.exit(2);
    }
    const commits = countCommits(rev, repo, since);
    if (!commits) { console.log(`No commits on ${rev} after ${since}: nothing to check.`); process.exit(0); }
    const sdk = findSdk({ explicit: option(args, '--sdk') });
    if (!sdk) { console.error('No Portal SDK found. Pass --sdk <folder> or set PORTAL_SDK.'); process.exit(2); }
    const index = buildIndex(readSdkTexts(sdk.root), { minLine: Number(option(args, '--min-line', 40)), words: Number(option(args, '--words', 8)) });
    const results = findOverlaps(readAddedLines(rev, repo, since), index);
    console.log(`Compared ${commits} commit${commits === 1 ? '' : 's'} of ${rev}${since ? ` after ${since}` : ' (the whole history)'} with the SDK at ${sdk.root}: ${results.length} match${results.length === 1 ? '' : 'es'}.`);
    for (const r of results) console.log(`${r.commit} ${r.file} [${r.kind}] ${r.text.slice(0, 140)}\n    also in the SDK: ${r.sdkFile}`);
    process.exitCode = results.length ? 1 : 0;
}
