// Optional real-browser check. Supply an already installed Puppeteer module; no install is performed.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
if (!process.env.PUPPETEER_MODULE) throw new Error('Set PUPPETEER_MODULE to an existing Puppeteer installation');
const puppeteer = createRequire(import.meta.url)(path.resolve(process.env.PUPPETEER_MODULE));
const out = path.join(root, 'local/portal-preview/browser');
await mkdir(out, { recursive: true });
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
    await server.listen();
    const url = `http://127.0.0.1:${server.httpServer.address().port}/portal.html`;
    browser = await puppeteer.launch({ headless: true, executablePath: process.env.ARCADE_BROWSER || undefined,
        userDataDir: path.join(out, 'profile'), args: ['--mute-audio'] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.setViewport({ width: 1440, height: 1100 });
    await page.goto(url, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('players'), { timeout: 20000 });
    const entry = await page.$eval('script[type=module][src*="portal-main"]', script => script.src);
    const state = expression => page.evaluate(async ({ entry, expression }) => {
        const host = await import(entry);
        if (expression === 'initial') {
            const panel = host.preview.ui.widgets.find(w => w.name === 'arcade-score');
            return { canvas: [host.game.canvas.width, host.game.canvas.height], text: host.preview.messageText(panel.message),
                box: host.preview.ui.layout(panel), pixels: host.preview.ui.surface.data.some(v => v), players: host.preview.players.length,
                uploaded: [...host.game.scene.getScene('portal-ui').surfaceRenderer.context.getImageData(620, 85, 1, 1).data],
                level: host.arena && { width: host.arena.level.width, height: host.arena.level.height,
                    actors: host.arena.actors.size, walls: host.arena.level.cells.filter(c => c.role === 'wall').length,
                    cover: host.arena.level.cells.filter(c => c.role === 'cover').length,
                    worldAlpha: host.game.scene.getScene('portal-ui').worldRenderer.context.getImageData(0, 0, 1, 1).data[3] } };
        }
        return { text: host.preview.messageText(host.preview.ui.widgets.find(w => w.name === 'arcade-score').message),
            winner: host.preview.winner?.id, panels: host.preview.ui.widgets.filter(w => w.name === 'arcade-score').length };
    }, { entry, expression });
    await page.click('#pause');
    await page.click('#advance');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('4 players'));
    await page.waitForFunction(async entry => !(await import(entry)).preview.ui.dirty, {}, entry);
    const initial = await state('initial');
    assert.deepEqual(initial.canvas, [1920, 1080]);
    assert.equal(initial.players, 4);
    assert.equal(initial.text, 'BLUE 0   RED 0   FIRST TO 10');
    assert.equal(initial.box.width, 680);
    assert.ok(initial.pixels);
    assert.ok(initial.uploaded[3] > 200, 'score backing pixels uploaded to the Phaser texture');
    assert.deepEqual(initial.level, { width: 25, height: 19, actors: 4, walls: 136, cover: 12, worldAlpha: 255 }, 'actual larger compound is rendered');
    await page.screenshot({ path: path.join(out, 'desktop.png'), fullPage: true });
    const start = await page.evaluate(async entry => {
        const { arena } = await import(entry); return { x: arena.human.x, y: arena.human.y };
    }, entry);
    await page.click('#pause');
    await page.keyboard.down('ArrowRight');
    await new Promise(resolve => setTimeout(resolve, 250));
    await page.keyboard.up('ArrowRight');
    await page.click('#pause');
    const moved = await page.evaluate(async entry => {
        const { arena } = await import(entry); return { x: arena.human.x, y: arena.human.y };
    }, entry);
    assert.ok(moved.x > start.x, 'keyboard moves the human soldier through the actual arena');
    await page.click('#blue-kill');
    await page.waitForFunction(async entry => {
        const { preview } = await import(entry);
        return preview.scores.get(preview.teams[1]) === 1;
    }, {}, entry);
    assert.equal((await state('score')).text, 'BLUE 1   RED 0   FIRST TO 10');
    for (let i = 1; i < 10; i++) {
        await page.click('#advance');
        await page.click('#blue-kill');
    }
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('wins'));
    const won = await state('score');
    assert.equal(won.winner, 1);
    assert.equal(won.panels, 1);
    assert.equal(won.text, 'BLUE 10   RED 0   FIRST TO 10');
    await page.screenshot({ path: path.join(out, 'win.png'), fullPage: true });
    await page.click('#restart');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('players'));
    await page.click('#advance');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('4 players'));
    await page.waitForFunction(async entry => !(await import(entry)).preview.ui.dirty, {}, entry);
    assert.equal((await state('score')).text, 'BLUE 0   RED 0   FIRST TO 10');
    assert.equal(await page.$$eval('canvas', canvases => canvases.length), 1);
    await page.setViewport({ width: 600, height: 900 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: path.join(out, 'narrow.png'), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, [], 'no browser errors');
    console.log('PASS Portal preview: larger compound, keyboard exploration, actual mod, score updates, ten-kill win, restart, desktop/narrow viewport.');
    console.log(`Screenshots: ${out}`);
} finally {
    if (browser) await browser.close();
    await server.close();
}
