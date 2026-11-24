// Optional real-browser check of the deathmatch page. Supply an already installed Puppeteer
// module; no install is performed. This is distinct from the Node unit tests.
//   PUPPETEER_MODULE=<path> ARCADE_BROWSER=<chrome> node tools/check-shooter-browser.mjs
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
if (!process.env.PUPPETEER_MODULE) throw new Error('Set PUPPETEER_MODULE to an existing Puppeteer installation');
const puppeteer = createRequire(import.meta.url)(path.resolve(process.env.PUPPETEER_MODULE));
const out = path.join(root, 'local/shooter-browser');
await mkdir(out, { recursive: true });
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
    await server.listen();
    const base = `http://127.0.0.1:${server.httpServer.address().port}/shooter.html`;
    browser = await puppeteer.launch({ headless: true, executablePath: process.env.ARCADE_BROWSER || undefined,
        userDataDir: path.join(out, 'profile'), args: ['--mute-audio'] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.setViewport({ width: 1440, height: 1100 });
    const read = expression => page.evaluate(`(() => { const h = globalThis.__phaserShooter, s = h.state, a = s.arcade, sh = s.shooter;
        const scene = h.game.scene.getScene('shooter'); return (${expression}); })()`);
    const ready = async map => {
        await page.goto(`${base}?map=${map}`, { waitUntil: 'networkidle0' });
        await page.waitForFunction(() => globalThis.__phaserShooter?.state?.arcade.time > 100, { timeout: 20000 });
    };
    const hold = async (key, ms) => { await page.keyboard.down(key); await new Promise(r => setTimeout(r, ms)); await page.keyboard.up(key); };

    await ready('trainingYard');
    await page.click('canvas');
    const initial = await read(`({ canvases: document.querySelectorAll('canvas').length, size: [h.game.canvas.width, h.game.canvas.height],
        players: sh.players.length, view: [a.width, a.height],
        world: [...scene.worldRenderer.context.getImageData(80, 60, 1, 1).data],
        ui: [...scene.uiRenderer.context.getImageData(960, 55, 1, 1).data] })`);
    assert.deepEqual(initial.size, [1920, 1080]);
    assert.equal(initial.canvases, 1);
    assert.equal(initial.players, 4);
    assert.deepEqual(initial.view, [160, 120]);
    assert.ok(initial.world[3] === 255, 'world texture uploaded');
    assert.ok(initial.ui[3] > 0, 'score panel uploaded to the UI texture');
    const x0 = await read('sh.players[0].soldier.sprite.x');
    await hold('ArrowDown', 500);
    await hold('KeyS', 1);
    const y1 = await read('sh.players[0].soldier.sprite.y');
    assert.ok(y1 > 40, 'arrow movement moved the human soldier down');
    await hold('KeyD', 600);
    assert.ok(await read('sh.players[0].soldier.sprite.x') > x0, 'WASD movement');
    await hold('Space', 2500);
    // The human's first shot is allowed 750 ms after deployment; a later cooldown means it fired.
    assert.ok(await read('sh.players[0].soldier === null || sh.players[0].soldier.nextShotAt > 1500'), 'fire input reached the engine');
    await page.screenshot({ path: path.join(out, 'play.png') });

    await page.keyboard.press('KeyR');
    await page.waitForFunction(() => globalThis.__phaserShooter.state.arcade.time < 1500);
    assert.equal(await read(`document.querySelectorAll('canvas').length`), 1, 'restart reuses one canvas');

    await ready('combatCompound');
    await page.click('canvas');
    await hold('ArrowRight', 3000);
    await hold('ArrowDown', 3000);
    const scrolled = await read('[a.camera.offsetX, a.camera.offsetY]');
    assert.ok(scrolled[0] > 0 || scrolled[1] > 0, 'the camera scrolls on the larger compound');
    await page.screenshot({ path: path.join(out, 'compound.png') });
    await read('sh.endMatch(sh.teams[1])');
    await new Promise(r => setTimeout(r, 400));
    assert.match(await read(`document.getElementById('status').textContent`), /Red team wins/);
    await page.screenshot({ path: path.join(out, 'result.png') });
    assert.deepEqual(errors, []);
    console.log('Shooter browser check passed; screenshots in local/shooter-browser/');
} finally {
    await browser?.close();
    await server.close();
}
