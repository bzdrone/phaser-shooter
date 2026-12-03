import { ArcadeImage } from '../core/image.js';
import { PALETTE } from '../core/palette.js';
import { RgbaImage } from '../core/rgba-image.js';
import { createSoldierImage } from '../shooter/engine.js';
import { createTileset } from '../shooter/tiles.js';

/** One 16 px tile is 4 m, as in the Arcade shooter. */
export const PIXELS_PER_METRE = 4;
/** The UI reference size the view is scaled up to by a whole factor. */
export const UI_WIDTH = 1920;
/** View sizes (Arcade pixels) that scale to exactly 1920×1080: 12×, 10×, 8× and 6×, covering 40×22 m to 80×45 m. */
export const ZOOM_SIZES = Object.freeze([[160, 90], [192, 108], [240, 135], [320, 180]]);
// Palette indices by team id (0 neutral, 1 blue, 2 red) and projectile colours as in the deathmatch.
const TEAM_COLOR = [11, 8, 2];
const SHOT_COLOR = [0, 5, 3];
const image_box = (image, x, y, w, h, color) => { image.fillRect(x, y, w, h, color); image.fillRect(x + 1, y + 1, w - 2, h - 2, BLACK); image.fillRect(x + 2, y + 2, w - 4, h - 4, color); };
const TRACER_STREAK = 6; // Arcade pixels (1.5 m) of trail behind a shot
const LABEL = 1;
const PROP_FILL = 13; // solid props: the palette's pale stone
const PROP_EDGE = 14; // with a dark brown edge (also the outline of a walkable one)
const BLACK = 15;

// A capture flag: pole (1) and banner (8, recoloured to the owner).
const FLAG = `
1888888888
1888888888
1888888888
1888888888
1888888888
1888888888
1.........
1.........
1.........
1.........
1.........
1.........
1.........
1.........
1.........
1.........
`;

/** The palette entry (1 to 14) nearest to a colour whose components run from 0 to 1, such as a world icon's. */
function nearestPaletteIndex(rgb) {
    let best = LABEL, bestDistance = Infinity;
    for (let i = 1; i < 15; i++) {
        const c = PALETTE[i];
        const d = (((c >> 16) & 255) / 255 - rgb.x) ** 2 + (((c >> 8) & 255) / 255 - rgb.y) ** 2 + ((c & 255) / 255 - rgb.z) ** 2;
        if (d < bestDistance) { best = i; bestDistance = d; }
    }
    return best;
}

function line(image, x0, y0, x1, y1, color, dash = 0) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let error = dx + dy, count = 0;
    for (;;) {
        if (!dash || Math.floor(count / dash) % 2 === 0) image.setPixel(x0, y0, color);
        count++;
        if (x0 === x1 && y0 === y1) return;
        const doubled = 2 * error;
        if (doubled >= dy) { error += dy; x0 += sx; }
        if (doubled <= dx) { error += dx; y0 += sy; }
    }
}

/**
 * The gameplay view of a simulated Portal experience: a camera that follows the controlled soldier over the experience's
 * ground, drawn at Arcade pixel resolution (4 px per metre) with the same soldier sprites, floor tile and palette as the
 * deathmatch. The surface is meant to be scaled up by a whole factor to the 1920×1080 Portal UI reference, so a 240×135
 * view scales by 8 and Portal UI drawn at native resolution lines up with it. There is no terrain: the ground is the combat
 * area's floor, and objects are drawn as markers on it.
 */
export class WorldView {
    constructor(simulation, { width = 240, height = 135 } = {}) {
        this.simulation = simulation;
        this.resize(width, height);
        this.floor = createTileset()[1];
        this.pads = { 1: createTileset()[5], 2: createTileset()[6] };
        this.soldiers = {
            blue: createSoldierImage(), red: createSoldierImage({ red: true }),
            you: createSoldierImage({ human: true }), youRed: createSoldierImage({ red: true, human: true }),
        };
        this.camera = this.initialCamera();
    }

    /** Changes the view size (and so how much of the world is visible); the camera is kept. */
    resize(width, height) {
        this.width = width;
        this.height = height;
        this.image = new ArcadeImage(width, height);
        this.surface = new RgbaImage(width, height);
    }

    /** Whole-number factor from view pixels to the 1920 px wide UI reference. */
    get scale() { return UI_WIDTH / this.width; }

    initialCamera() {
        const points = this.simulation.world.all('CombatArea')[0]?.CombatVolume?.points;
        if (!points?.length) return { x: 0, z: 0 };
        return { x: points.reduce((s, p) => s + p.x, 0) / points.length, z: points.reduce((s, p) => s + p.z, 0) / points.length };
    }

    /** The camera follows the controlled soldier while it is alive and otherwise stays where it was. */
    follow() {
        const human = this.simulation.human;
        if (human?.alive) this.camera = { x: human.position.x, z: human.position.z };
    }

    /** View pixel of a world position (integer: the camera is snapped to whole pixels like Arcade's). */
    project(position) {
        return {
            x: Math.round(position.x * PIXELS_PER_METRE) - Math.round(this.camera.x * PIXELS_PER_METRE) + Math.floor(this.width / 2),
            y: Math.round(position.z * PIXELS_PER_METRE) - Math.round(this.camera.z * PIXELS_PER_METRE) + Math.floor(this.height / 2),
        };
    }

    /** Ground colour: the floor tile repeated over world pixels. */
    floorColor(viewX, viewY) {
        const origin = this.project({ x: 0, z: 0 });
        const wx = viewX - origin.x, wy = viewY - origin.y;
        return this.floor.getPixel(((wx % 16) + 16) % 16, ((wy % 16) + 16) % 16);
    }

    fillGround(outline) {
        const image = this.image;
        for (let y = 0; y < this.height; y++) {
            const crossings = [];
            for (let i = 0; i < outline.length; i++) {
                const a = outline[i], b = outline[(i + 1) % outline.length];
                if ((a.y <= y) !== (b.y <= y)) crossings.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
            }
            crossings.sort((p, q) => p - q);
            for (let i = 0; i + 1 < crossings.length; i += 2) {
                const from = Math.max(0, Math.ceil(crossings[i])), to = Math.min(this.width - 1, Math.floor(crossings[i + 1]));
                for (let x = from; x <= to; x++) image.setPixel(x, y, this.floorColor(x, y));
            }
        }
        for (let i = 0; i < outline.length; i++) {
            const a = outline[i], b = outline[(i + 1) % outline.length];
            line(image, a.x, a.y, b.x, b.y, 13);
        }
    }

    /** A convex footprint filled with scanlines (props are boxes seen from above). */
    fillConvex(corners, color, outline) {
        const image = this.image;
        const top = Math.max(0, Math.floor(Math.min(...corners.map(p => p.y)))), bottom = Math.min(this.height - 1, Math.ceil(Math.max(...corners.map(p => p.y))));
        for (let y = top; y <= bottom; y++) {
            const crossings = [];
            for (let i = 0; i < corners.length; i++) {
                const a = corners[i], b = corners[(i + 1) % corners.length];
                if ((a.y <= y) !== (b.y <= y)) crossings.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
            }
            crossings.sort((p, q) => p - q);
            for (let i = 0; i + 1 < crossings.length; i += 2) {
                for (let x = Math.max(0, Math.ceil(crossings[i])); x <= Math.min(this.width - 1, Math.floor(crossings[i + 1])); x++) image.setPixel(x, y, color);
            }
        }
        for (let i = 0; i < corners.length; i++) {
            const a = corners[i], b = corners[(i + 1) % corners.length];
            line(image, a.x, a.y, b.x, b.y, outline);
        }
    }

    /** Props seen from above: walkable ones (floors, roads) as outlines on the ground, solid ones filled with a dark edge. */
    drawProps(solid) {
        const margin = 8 * PIXELS_PER_METRE; // metres of props beyond the view edge still get drawn
        for (const prop of this.simulation.props ?? []) {
            if (prop.blocks !== solid) continue;
            const c = this.project(prop.center);
            if (c.x < -margin || c.y < -margin || c.x > this.width + margin || c.y > this.height + margin) continue;
            const corners = prop.corners.map(p => this.project(p));
            if (solid) this.fillConvex(corners, PROP_FILL, PROP_EDGE);
            else for (let i = 0; i < corners.length; i++) line(this.image, corners[i].x, corners[i].y, corners[(i + 1) % corners.length].x, corners[(i + 1) % corners.length].y, PROP_EDGE, 2);
        }
    }

    /**
     * What the script has placed for the player to find: an enabled interact point as a small yellow ring, and a world icon that
     * is switched on as a cross in the colour the script gave it, with its text beside it when that is on.
     */
    drawMarkers() {
        const image = this.image, world = this.simulation.world;
        for (const point of world.all('InteractPoint')) {
            if (point.enabled === false || !point.position) continue;
            const p = this.project(point.position);
            image.fillRect(p.x - 2, p.y - 2, 5, 5, 5);
            image.fillRect(p.x - 1, p.y - 1, 3, 3, BLACK);
        }
        for (const icon of world.all('WorldIcon')) {
            if (!icon.imageVisible || !icon.position) continue;
            const p = this.project(icon.position);
            const color = icon.color ? nearestPaletteIndex(icon.color) : LABEL;
            image.fillRect(p.x - 1, p.y - 3, 3, 7, color);
            image.fillRect(p.x - 3, p.y - 1, 7, 3, color);
            if (icon.textVisible && icon.text) image.print(String(icon.text).slice(0, 22), p.x + 5, p.y - 3, color, 1);
        }
    }

    drawFlag(point, letter) {
        const image = this.image;
        const p = this.project(point.position);
        const owner = point.owner.id;
        const flag = ArcadeImage.fromText(FLAG);
        flag.replace(8, TEAM_COLOR[owner]);
        const x = p.x - 1, y = p.y - 15;
        image.drawTransparentImage(flag, x, y);
        image.print(letter, x + 3, y, BLACK, 1);
        // Capture progress: a bar over the flag, in the colour of the team making progress (full when owned).
        const fraction = point.progress;
        const color = owner !== 0 ? TEAM_COLOR[owner] : TEAM_COLOR[point.progressTeam.id];
        image.fillRect(p.x - 6, y - 5, 14, 4, BLACK);
        image.fillRect(p.x - 5, y - 4, Math.round(12 * Math.max(0, Math.min(1, fraction))), 2, color);
    }

    /** An MCOM: a box, white when unarmed, flashing orange and red when armed, dark when destroyed; dim when switched off. */
    drawMcom(mcom) {
        if (mcom.state === 'destroyed') return;
        const p = this.project(mcom.position);
        const armed = mcom.state === 'armed';
        const color = !mcom.enabled ? 11 : armed ? (Math.floor(this.simulation.time * 4) % 2 ? 4 : 2) : LABEL;
        image_box(this.image, p.x - 4, p.y - 4, 8, 8, color);
        if (armed) {
            this.image.fillRect(p.x - 4, p.y - 8, Math.round(8 * Math.max(0, mcom.fuse / mcom.fuseTime)), 2, color);
            // The seconds left before it blows, above the fuse bar.
            const seconds = String(Math.max(0, Math.ceil(mcom.fuse)));
            this.image.print(seconds, p.x - Math.floor((seconds.length * 6) / 2) + 1, p.y - 18, color, 1);
        }
    }

    render() {
        const { world, human, combat } = this.simulation;
        this.follow();
        const image = this.image;
        image.fill(0);

        const combatArea = world.all('CombatArea')[0]?.CombatVolume?.points;
        if (combatArea) this.fillGround(combatArea.map(p => this.project(p)));

        this.drawProps(false);
        for (const spawn of world.all('SpawnPoint')) {
            const p = this.project(spawn.position);
            image.setPixel(p.x, p.y, 11);
        }
        for (const hq of world.all('HQ')) {
            const p = this.project(hq.position);
            const pad = this.pads[hq.id];
            if (pad) image.drawTransparentImage(pad, p.x - 8, p.y - 8);
            else image.fillRect(p.x - 6, p.y - 6, 12, 12, 11);
            image.print('HQ', p.x - 6, p.y - 4, LABEL, 1);
        }
        const points = world.all('CapturePoint').sort((a, b) => a.id - b.id);
        for (const point of points) {
            const area = point.CaptureArea?.points?.map(p => this.project(p));
            if (!area) continue;
            const color = TEAM_COLOR[point.owner.id];
            for (let i = 0; i < area.length; i++) {
                const a = area[i], b = area[(i + 1) % area.length];
                line(image, a.x, a.y, b.x, b.y, color, 3);
            }
        }
        points.forEach((point, index) => this.drawFlag(point, String.fromCharCode(65 + index)));
        for (const mcom of world.all('MCOM')) this.drawMcom(mcom);
        this.drawProps(true);
        this.drawMarkers();

        for (const tracer of combat?.tracers ?? []) {
            const a = this.project(tracer.from), b = this.project(tracer.to);
            const t = Math.min(1, tracer.age / combat.tracerSeconds);
            const x = Math.round(a.x + (b.x - a.x) * t), y = Math.round(a.y + (b.y - a.y) * t);
            // A short streak behind the head, along the line of flight, so the shot reads as a moving bullet.
            const length = Math.hypot(x - a.x, y - a.y), tail = Math.min(length, TRACER_STREAK);
            if (tail >= 1) line(image, x, y, Math.round(x - ((x - a.x) / length) * tail), Math.round(y - ((y - a.y) / length) * tail), SHOT_COLOR[tracer.team]);
            image.fillRect(x - 1, y - 1, 2, 2, SHOT_COLOR[tracer.team]);
        }

        const alive = world.players.filter(p => p.alive).sort((a, b) => a.position.z - b.position.z);
        for (const player of alive) {
            const p = this.project(player.position);
            const red = player.team.id === 2;
            const sprite = player === human ? (red ? this.soldiers.youRed : this.soldiers.you) : red ? this.soldiers.red : this.soldiers.blue;
            image.drawTransparentImage(sprite, p.x - 4, p.y - 4);
        }

        this.surface.fillRect(0, 0, this.width, this.height, [0, 0, 0, 255]);
        this.surface.drawIndexed(image, 0, 0, PALETTE);
        return this.surface;
    }
}
