// Development only: lets the simulator page stop the Vite dev server it is served from (POST /__dev/stop). Not part of any build.
// A web page on another site must not be able to stop it, so the request needs a custom header (which a cross-origin page cannot
// send without a preflight this server never answers), a local host name, and, when the browser says where it came from, the same host.

const LOCAL_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/i;

/** Whether a request is a legitimate stop request. `req` is a Node request (method, url, headers). */
export function isStopRequest(req) {
    if (req.method !== 'POST' || (req.url ?? '').split('?')[0] !== '/__dev/stop') return false;
    const headers = req.headers ?? {};
    if (headers['x-dev-stop'] !== '1') return false;
    if (!LOCAL_HOST.test(headers.host ?? '')) return false;
    if (headers.origin !== undefined && headers.origin !== `http://${headers.host}`) return false;
    return true;
}

/** A Vite plugin (serve only) that answers a stop request, closes the server and exits. */
export function devStopPlugin({ exit = code => process.exit(code) } = {}) {
    return {
        name: 'dev-stop',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use((req, res, next) => {
                if (!(req.url ?? '').startsWith('/__dev/stop')) return next();
                if (!isStopRequest(req)) { res.writeHead(403, { 'content-type': 'text/plain' }); res.end('forbidden'); return; }
                res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
                res.end('stopping', () => server.close().finally(() => exit(0)));
            });
        },
    };
}
