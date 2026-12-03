// Headless snapshot of a simulated match: runs the locally prepared full-map module and writes a 1920×1080 PNG of the
// view that follows the controlled soldier (scaled up by a whole factor, as the page does) or, with --overview, of the whole
// map, with the Portal UI composited over it. Useful where no browser is available.
// Usage: node tools/render-portal-map.mjs [seconds] [out.png] [--overview] [--follow-nearest-fight] [--experience=<name>]
//   --follow-nearest-fight  move the controlled soldier to the nearest enemy first, so the snapshot shows combat
//   Prepare first: node tools/prepare-portal.mjs <script.ts> <strings.json> <map.spatial.json>
// Executes the prepared script's JavaScript: only use scripts you trust.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { DEFAULT_SETTINGS } from '../src/portal/experience.js';
import { ConquestHud } from '../src/portal/hud.js';
import { MapView } from '../src/portal/map-view.js';
import { ObjectiveMarkers } from '../src/portal/objective-markers.js';
import { PortalSimulation } from '../src/portal/simulation.js';
import { WorldView } from '../src/portal/world-view.js';

const crcTable = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
});
const crc32 = bytes => {
    let c = -1;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
};
function chunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
}

/** Encodes opaque RGB bytes (4 per pixel, alpha ignored) as a PNG. */
export function encodePng(width, height, rgba) {
    const stride = width * 4 + 1;
    const raw = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * stride + 1);
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; // bit depth
    header[9] = 6; // RGBA
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * The world surface scaled up by a whole factor to the UI's size (nearest neighbour, like the page) with the UI surface
 * alpha-blended over it, as opaque RGBA bytes. An optional markers surface (a whole fraction of the UI size, as the page draws the
 * objective markers) goes between them.
 */
export function composite(world, ui, markers) {
    const factor = ui.width / world.width;
    if (!Number.isInteger(factor) || world.height * factor !== ui.height) throw new RangeError('The world surface must scale to the UI size by a whole factor');
    const out = new Uint8ClampedArray(ui.width * ui.height * 4);
    for (let y = 0; y < ui.height; y++) for (let x = 0; x < ui.width; x++) {
        const i = (y * ui.width + x) * 4;
        const w = (Math.floor(y / factor) * world.width + Math.floor(x / factor)) * 4;
        const alpha = ui.data[i + 3] / 255;
        const m = markers ? (Math.floor(y * markers.height / ui.height) * markers.width + Math.floor(x * markers.width / ui.width)) * 4 : -1;
        const markerAlpha = m >= 0 ? markers.data[m + 3] / 255 : 0;
        for (let c = 0; c < 3; c++) {
            const below = markerAlpha ? markers.data[m + c] * markerAlpha + world.data[w + c] * (1 - markerAlpha) : world.data[w + c];
            out[i + c] = ui.data[i + c] * alpha + below * (1 - alpha);
        }
        out[i + 3] = 255;
    }
    return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const flags = process.argv.slice(2).filter(arg => arg.startsWith('--'));
    const [secondsArg, fileArg] = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
    const seconds = Number(secondsArg ?? 120);
    const outFile = fileArg ?? fileURLToPath(new URL('../local/portal-preview/map.png', import.meta.url));
    const named = process.argv.find(arg => arg.startsWith('--experience='))?.slice(13) ?? 'experience';
    if (!/^[a-z0-9-]+$/.test(named)) throw new Error('The experience name must be lowercase letters, digits and hyphens');
    const module = await import(new URL(`../local/portal-preview/${named}.js`, import.meta.url));
    if (!module.map) throw new Error('The prepared module has no map; prepare it with tools/prepare-portal.mjs');
    const simulation = new PortalSimulation({ strings: module.strings, spatial: module.map, propSizes: module.propSizes });
    simulation.host.captureRejections();
    simulation.load(module.createEvents);
    simulation.human = simulation.addSoldier({ team: 1, ai: false, name: 'You' });
    if (!simulation.world.all('Spawner').length) simulation.fillTeams((module.settings ?? DEFAULT_SETTINGS).humanCapacity); // no AI spawners: simulated players fill the teams, as on the page
    const hud = new ConquestHud(simulation);
    const markers = new ObjectiveMarkers(simulation);
    await simulation.start();
    for (let t = 0; t < seconds; t += 0.5) await simulation.step(0.5);
    if (flags.includes('--follow-nearest-fight')) {
        const you = simulation.human;
        const enemy = simulation.combat.nearestEnemy(you, Infinity);
        if (enemy) you.position = { x: enemy.position.x - 12, y: enemy.position.y, z: enemy.position.z + 6 };
        for (let t = 0; t < 2; t += 0.1) await simulation.step(0.1);
    }
    const view = flags.includes('--overview') ? new MapView(simulation) : new WorldView(simulation);
    view.render();
    hud.update();
    simulation.ui.render();
    await mkdir(path.dirname(outFile), { recursive: true });
    const ui = simulation.ui.surface;
    const world = view.surface;
    if (!flags.includes('--overview')) markers.render(view);
    await writeFile(outFile, encodePng(ui.width, ui.height, composite(world, ui, flags.includes('--overview') ? undefined : markers.surface)));
    const errors = simulation.host.errors.length, unsupported = simulation.host.unsupported.size;
    console.log(`Wrote ${outFile}: ${simulation.time.toFixed(0)} s, ${simulation.world.players.length} soldiers, ${errors} script errors, ${unsupported} unsupported calls`);
    simulation.dispose();
}
