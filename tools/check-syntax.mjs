import { readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
async function check(dir) {
    for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) await check(file);
        else if (/\.m?js$/.test(file)) execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit' });
    }
}
for (const dir of ['src', 'tools', 'tests']) await check(dir);
execFileSync(process.execPath, ['--check', path.join(root, 'vite.config.js')], { stdio: 'inherit' });
console.log('JavaScript syntax checks passed.');
