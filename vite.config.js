import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';

// Expose only the deliberately prepared modules (mod.js, conquest.js), not other local working files or
// browser profile data. This development-only endpoint is not a sandbox.
export default defineConfig({
    // The pizza example and the deathmatch are production pages; the Portal mod preview stays development-only.
    build: { rollupOptions: { input: { main: 'index.html', shooter: 'shooter.html' } } },
    server: {
        host: '127.0.0.1',
        watch: { ignored: ['**/local/**'] },
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/local/**'] },
    },
    plugins: [{
        name: 'trusted-local-portal-preview',
        configureServer(server) {
            server.middlewares.use(async (req, res, next) => {
                const name = { '/__portal-preview/mod.js': 'mod.js', '/__portal-preview/conquest.js': 'conquest.js' }[req.url?.split('?')[0]];
                if (!name) return next();
                try {
                    const source = await readFile(new URL(`./local/portal-preview/${name}`, import.meta.url));
                    res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
                    res.end(source);
                } catch {
                    res.writeHead(404, { 'content-type': 'text/javascript' });
                    res.end('throw new Error("Prepare a trusted local mod with tools/prepare-portal.mjs first")');
                }
            });
        },
    }],
});
