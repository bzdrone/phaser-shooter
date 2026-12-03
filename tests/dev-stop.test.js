import test from 'node:test';
import assert from 'node:assert/strict';
import { devStopPlugin, isStopRequest } from '../tools/dev-stop.mjs';

const stop = (extra = {}) => ({ method: 'POST', url: '/__dev/stop', headers: { host: '127.0.0.1:5173', 'x-dev-stop': '1', ...extra.headers }, ...extra.req });

test('a stop request is a POST to /__dev/stop with the custom header, from a local host', () => {
    assert.equal(isStopRequest(stop()), true);
    assert.equal(isStopRequest(stop({ headers: { host: 'localhost:5173' } })), true);
    assert.equal(isStopRequest(stop({ headers: { origin: 'http://127.0.0.1:5173' } })), true, 'from the page itself');
});

test('anything else is refused: another method or path, no header, another host, or another origin', () => {
    assert.equal(isStopRequest(stop({ req: { method: 'GET' } })), false);
    assert.equal(isStopRequest(stop({ req: { url: '/__dev/other' } })), false);
    assert.equal(isStopRequest(stop({ headers: { 'x-dev-stop': undefined } })), false, 'a page on another site cannot add the header');
    assert.equal(isStopRequest(stop({ headers: { host: 'example.com' } })), false, 'a rebinding host name');
    assert.equal(isStopRequest(stop({ headers: { origin: 'https://example.com' } })), false);
});

// The plugin around it: it answers, closes the server and exits only for a legitimate request.
function run(req) {
    const calls = { exit: [], closed: 0, next: 0, status: undefined, body: undefined };
    const exited = new Promise(resolve => {
        const plugin = devStopPlugin({ exit: code => { calls.exit.push(code); resolve(); } });
        let middleware;
        plugin.configureServer({ middlewares: { use: fn => { middleware = fn; } }, close: async () => { calls.closed++; } });
        const res = { writeHead: status => { calls.status = status; }, end: (body, done) => { calls.body = body; done?.(); } };
        middleware(req, res, () => { calls.next++; resolve(); });
        if (calls.status === 403) resolve();
    });
    return exited.then(() => calls);
}

test('the plugin stops the server for a stop request, refuses a bad one and leaves other urls to Vite', async () => {
    assert.deepEqual(await run(stop()).then(c => [c.status, c.body, c.closed, c.exit]), [200, 'stopping', 1, [0]]);
    const refused = await run(stop({ headers: { 'x-dev-stop': undefined } }));
    assert.deepEqual([refused.status, refused.closed, refused.exit], [403, 0, []]);
    const other = await run({ method: 'GET', url: '/simulator.html', headers: { host: '127.0.0.1:5173' } });
    assert.deepEqual([other.next, other.closed, other.exit], [1, 0, []]);
    assert.equal(devStopPlugin().apply, 'serve', 'never part of a build');
});
