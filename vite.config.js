import { defineConfig } from 'vite';
import { devStopPlugin } from './tools/dev-stop.mjs';
import { readFile } from 'node:fs/promises';

// Expose only the deliberately prepared modules (local/portal-preview/<name>.js, simple names only), not other local working files or
// browser profile data. This development-only endpoint is not a sandbox.
export default defineConfig({
    // The landing page, the pizza example, the deathmatch and the simulator (which runs the built-in examples) are production pages.
    base: './', // relative, so the build also works under a project path such as /phaser-shooter/
    build: { rollupOptions: { input: { main: 'index.html', pizza: 'pizza.html', shooter: 'shooter.html', simulator: 'simulator.html' } } },
    server: {
        host: '127.0.0.1',
        watch: { ignored: ['**/local/**'] },
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/local/**'] },
    },
    plugins: [devStopPlugin(), {
        name: 'trusted-local-portal-preview',
        configureServer(server) {
            server.middlewares.use(async (req, res, next) => {
                const match = /^\/__portal-preview\/([a-z0-9-]+\.js)$/.exec(req.url?.split('?')[0] ?? '');
                const name = match?.[1];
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
