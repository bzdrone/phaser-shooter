import { RgbaImage } from '../core/rgba-image.js';

const NEUTRAL = [150, 160, 170, 255];
const TEAM_COLOR = [NEUTRAL, [64, 160, 255, 255], [255, 84, 72, 255]];
const WHITE = [255, 255, 255, 255];
const BACKGROUND = [24, 34, 44, 255];
const GROUND = [38, 52, 62, 255];

function line(image, x0, y0, x1, y1, color, width = 1) {
    const half = Math.floor(width / 2);
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let error = dx + dy;
    for (;;) {
        if (width > 1) image.fillRect(x0 - half, y0 - half, width, width, color);
        else image.setPixel(x0, y0, color);
        if (x0 === x1 && y0 === y1) return;
        const doubled = 2 * error;
        if (doubled >= dy) { error += dy; x0 += sx; }
        if (doubled <= dx) { error += dx; y0 += sy; }
    }
}

function strokePolygon(image, points, color, width = 1) {
    for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        line(image, a.x, a.y, b.x, b.y, color, width);
    }
}

/** Even-odd scanline fill. */
function fillPolygon(image, points, color) {
    const top = Math.max(0, Math.floor(Math.min(...points.map(p => p.y))));
    const bottom = Math.min(image.height - 1, Math.ceil(Math.max(...points.map(p => p.y))));
    for (let y = top; y <= bottom; y++) {
        const crossings = [];
        for (let i = 0; i < points.length; i++) {
            const a = points[i], b = points[(i + 1) % points.length];
            if ((a.y <= y) !== (b.y <= y)) crossings.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
        }
        crossings.sort((p, q) => p - q);
        for (let i = 0; i + 1 < crossings.length; i += 2) image.fillRect(crossings[i], y, crossings[i + 1] - crossings[i] + 1, 1, color);
    }
}

/** A disc, or with `fraction` < 1 a pie slice starting at twelve o'clock and running clockwise. */
function disc(image, cx, cy, radius, color, fraction = 1) {
    for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
        if (x * x + y * y > radius * radius) continue;
        if (fraction < 1) {
            const angle = (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
            if (angle / (2 * Math.PI) > fraction) continue;
        }
        image.setPixel(cx + x, cy + y, color);
    }
}

function ring(image, cx, cy, radius, color) {
    for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
        const d = x * x + y * y;
        if (d <= radius * radius && d > (radius - 1.6) * (radius - 1.6)) image.setPixel(cx + x, cy + y, color);
    }
}

/**
 * Top-down view of a simulated Portal experience: combat area, capture areas and points (owner and progress), HQs,
 * spawn points, soldiers and shot tracers. Tickets are drawn by the Portal UI HUD (hud.js). It draws on a software surface like the Portal UI layer, which Phaser only uploads. Portal
 * x maps to the right and z to down; the view fits the map's extent with a margin. There is no terrain, only objects.
 */
export class MapView {
    constructor(simulation, { width = 1920, height = 1080, margin = 90 } = {}) {
        this.simulation = simulation;
        this.surface = new RgbaImage(width, height);
        const points = this.extentPoints();
        if (!points.length) throw new RangeError('The map has no objects to show');
        const xs = points.map(p => p.x), zs = points.map(p => p.z);
        this.min = { x: Math.min(...xs), z: Math.min(...zs) };
        const spanX = Math.max(...xs) - this.min.x || 1, spanZ = Math.max(...zs) - this.min.z || 1;
        this.scale = Math.min((width - 2 * margin) / spanX, (height - 2 * margin) / spanZ);
        this.offset = { x: (width - spanX * this.scale) / 2, y: (height - spanZ * this.scale) / 2 };
        this.fit = { scale: this.scale, offset: { ...this.offset } };
        this.maxScale = Math.max(this.fit.scale, 32); // pixels per metre when zoomed all the way in (about 60 m across the 1920 px view)
    }

    /** Zooms by `factor` keeping the world point under `pixel` fixed; never farther out than the whole map or closer than maxScale. */
    zoomAt(pixel, factor) {
        const before = this.unproject(pixel);
        this.scale = Math.max(this.fit.scale, Math.min(this.maxScale, this.scale * factor));
        if (this.scale === this.fit.scale) this.offset = { ...this.fit.offset };
        else this.offset = { x: pixel.x - (before.x - this.min.x) * this.scale, y: pixel.y - (before.z - this.min.z) * this.scale };
    }

    /** Moves the view by a surface-pixel amount (dragging the map). */
    pan(dx, dy) { this.offset = { x: this.offset.x + dx, y: this.offset.y + dy }; }

    resetView() { this.scale = this.fit.scale; this.offset = { ...this.fit.offset }; }

    extentPoints() {
        const world = this.simulation.world;
        const combat = world.all('CombatArea')[0]?.CombatVolume?.points;
        const objects = world.spatial.filter(o => o.position && ['CapturePoint', 'HQ', 'SpawnPoint', 'Spawner'].includes(o.type)).map(o => o.position);
        return combat ? [...combat, ...objects] : objects;
    }

    /** Surface pixel of a world position. */
    project(position) {
        return { x: this.offset.x + (position.x - this.min.x) * this.scale, y: this.offset.y + (position.z - this.min.z) * this.scale };
    }

    /** World position (on the ground plane) under a surface pixel. */
    unproject(pixel) {
        return { x: (pixel.x - this.offset.x) / this.scale + this.min.x, y: 0, z: (pixel.y - this.offset.y) / this.scale + this.min.z };
    }

    render() {
        const image = this.surface, world = this.simulation.world;
        image.fillRect(0, 0, image.width, image.height, BACKGROUND);
        const combat = world.all('CombatArea')[0]?.CombatVolume?.points;
        if (combat) {
            const outline = combat.map(p => this.project(p));
            fillPolygon(image, outline, GROUND);
            strokePolygon(image, outline, [120, 142, 156, 255], 3); // thick enough to survive the page scaling the 1920×1080 surface down
        }
        for (const prop of this.simulation.props ?? []) {
            const corners = prop.corners.map(p => this.project(p));
            if (prop.blocks) fillPolygon(image, corners, [96, 116, 130, 255]);
            else strokePolygon(image, corners, [60, 78, 90, 255], 1);
        }
        for (const spawn of world.all('SpawnPoint')) {
            const p = this.project(spawn.position);
            image.fillRect(p.x - 1, p.y - 1, 2, 2, [78, 96, 108, 255]);
        }
        for (const hq of world.all('HQ')) {
            const p = this.project(hq.position), color = TEAM_COLOR[hq.id] ?? NEUTRAL;
            image.fillRect(p.x - 16, p.y - 12, 32, 24, color);
            image.fillRect(p.x - 14, p.y - 10, 28, 20, GROUND);
            image.print('HQ', p.x - 12, p.y - 8, color, 2);
        }
        const points = world.all('CapturePoint').sort((a, b) => a.id - b.id);
        points.forEach((point, index) => {
            const area = point.CaptureArea?.points?.map(p => this.project(p));
            if (area) strokePolygon(image, area, TEAM_COLOR[point.owner.id], 2);
            const p = this.project(point.position);
            disc(image, p.x, p.y, 22, [20, 28, 36, 255]);
            if (point.owner.id !== 0) disc(image, p.x, p.y, 21, TEAM_COLOR[point.owner.id]);
            else disc(image, p.x, p.y, 21, TEAM_COLOR[point.progressTeam.id], Math.max(0, Math.min(1, point.progress)));
            if (point.owner.id !== 0 && point.progress < 1) disc(image, p.x, p.y, 11, [20, 28, 36, 255], 1 - point.progress);
            ring(image, p.x, p.y, 22, WHITE);
            image.print(String.fromCharCode(65 + index), p.x - 9, p.y - 12, [10, 14, 18, 255], 3); // a letter that stays readable at any zoom
        });
        // An enabled MCOM carries the letter the objective markers give it (by id among the enabled ones); others show an M.
        const live = world.all('MCOM').filter(m => m.enabled && m.state !== 'destroyed').sort((a, b) => a.id - b.id);
        for (const mcom of world.all('MCOM')) {
            if (mcom.state === 'destroyed') continue;
            const p = this.project(mcom.position);
            const color = !mcom.enabled ? [78, 96, 108, 255] : mcom.state === 'armed' ? [255, 170, 40, 255] : WHITE;
            image.fillRect(p.x - 11, p.y - 11, 22, 22, color);
            image.fillRect(p.x - 9, p.y - 9, 18, 18, GROUND);
            image.print(mcom.enabled ? String.fromCharCode(65 + live.indexOf(mcom)) : 'M', p.x - 6, p.y - 8, color, 2);
            if (mcom.state === 'armed') { // the seconds left before it blows
                const seconds = String(Math.max(0, Math.ceil(mcom.fuse)));
                image.print(seconds, p.x - seconds.length * 6, p.y + 14, color, 2);
            }
        }
        for (const tracer of this.simulation.combat?.tracers ?? []) {
            const a = this.project(tracer.from), b = this.project(tracer.to);
            const base = TEAM_COLOR[tracer.team];
            line(image, a.x, a.y, b.x, b.y, [base[0], base[1], base[2], tracer.hit ? 230 : 90]);
        }
        for (const player of world.players) {
            if (!player.alive) continue;
            const p = this.project(player.position);
            disc(image, p.x, p.y, 4, TEAM_COLOR[player.team.id]);
            if (player === this.simulation.human) ring(image, p.x, p.y, 8, WHITE);
        }
        return image;
    }
}
