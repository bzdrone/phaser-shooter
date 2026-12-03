// Objective markers for the shooter view: where each objective is and what the player should do about it, the way a Battlefield
// HUD points at them. Each enabled MCOM and capture point gets a lettered box with a short caption ("ARM 45m", "DEFEND 0:24 12m"),
// drawn over the objective when it is in view and pinned to the edge of the screen, with an arrow, when it is not.
//
// Drawn into its own RGBA surface (half the 1920×1080 UI reference) with the Arcade-derived bitmap font, so it needs no Phaser and
// no DOM and does not redraw the script's UI every frame. A stand-in for the game's own markers: the wording, colours and layout are
// guesses (see ASSUMPTIONS.md).
import { RgbaImage } from '../core/rgba-image.js';
import { font8 } from '../core/font8.js';
import { MCOM_RULES } from './mcom.js';
import { insidePolygon } from './world.js';

export const MARKER_WIDTH = 960;
export const MARKER_HEIGHT = 540;

const COLORS = Object.freeze({
    attack: [255, 196, 64, 255], // arm, capture
    defend: [88, 168, 255, 255], // hold what is yours
    alert: [255, 84, 72, 255], // an armed MCOM you must defuse
    text: [255, 255, 255, 255],
    distance: [170, 178, 186, 255], // dim, so a distance is never mistaken for a timer
    shadow: [0, 0, 0, 255],
    panel: [0, 0, 0, 170],
});
const BOX = 15; // box size in layer pixels (the letter is 8 high)
const EDGE = 22; // distance kept from the edge of the layer when an objective is off screen
const LIFT = 26; // how far above an objective in view its box floats
const LIFT_ARMED = 50; // higher for an armed MCOM, to leave room for its clock between the box and the MCOM
const CLOCK_HEIGHT = 20;

const letter = index => String.fromCharCode(65 + (index % 26));

/** m:ss for a number of seconds. */
export const clock = seconds => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0')}`;

export class ObjectiveMarkers {
    constructor(simulation) {
        this.simulation = simulation;
        this.surface = new RgbaImage(MARKER_WIDTH, MARKER_HEIGHT);
    }

    /**
     * What the controlled soldier's team should do about each enabled objective: an MCOM is defended by its starting owner and
     * attacked by the others; a capture point is defended by the team that holds it and captured by the others.
     * Letters: MCOMs by id among the enabled ones, capture points by id among all of them (as the flags in the view are lettered).
     */
    objectives() {
        const { world, human } = this.simulation;
        const team = human?.team?.id ?? 1;
        const found = [];
        const humanTeam = human?.team ?? world.team(1);
        // Whether the controlled soldier is already close enough to act on an objective: then a distance only gets in the way.
        const reach = mcom => human?.alive && Math.hypot(mcom.position.x - human.position.x, mcom.position.z - human.position.z) <= MCOM_RULES.radius;
        const within = point => human?.alive && Boolean(point.CaptureArea?.points) && insidePolygon(human.position, point.CaptureArea.points);
        const mcoms = world.all('MCOM').filter(m => m.enabled && m.state !== 'destroyed' && m.position).sort((a, b) => a.id - b.id);
        mcoms.forEach((mcom, index) => {
            const armed = mcom.state === 'armed';
            const defender = mcom.defenders === humanTeam;
            const verb = !defender ? (armed ? 'DEFEND' : 'ARM') : (armed ? 'DEFUSE' : 'DEFEND');
            found.push({ kind: 'mcom', id: mcom.id, letter: letter(index), position: mcom.position, verb,
                tone: verb === 'ARM' ? 'attack' : verb === 'DEFUSE' ? 'alert' : 'defend', fuse: armed ? Math.max(0, Math.ceil(mcom.fuse)) : undefined, inReach: reach(mcom) });
        });
        world.all('CapturePoint').sort((a, b) => a.id - b.id).forEach((point, index) => {
            if (!point.enabled || !point.position) return;
            const mine = point.owner?.id === team && point.progress >= 1;
            found.push({ kind: 'capture', id: point.id, letter: letter(index), position: point.position, verb: mine ? 'DEFEND' : 'CAPTURE', tone: mine ? 'defend' : 'attack', inReach: within(point) });
        });
        return found;
    }

    /** Draws the markers for a WorldView (anything with `project`, `width`, `height` and `camera`). Clears the surface first. */
    render(view) {
        const surface = this.surface;
        surface.clear();
        const { human } = this.simulation;
        const from = human?.alive ? human.position : view.camera;
        const toLayer = p => ({ x: (p.x * MARKER_WIDTH) / view.width, y: (p.y * MARKER_HEIGHT) / view.height });
        for (const objective of this.objectives()) {
            const metres = Math.round(Math.hypot(objective.position.x - from.x, objective.position.z - (from.z ?? 0)));
            // What to do, then the distance, dim, unless you are already close enough to act ("1 m" next to a timer reads as a minute).
            // An armed MCOM's time left is the one large clock under its box, not in the caption.
            const caption = [{ text: objective.verb, color: COLORS.text }];
            if (!objective.inReach) caption.push({ text: ` ${metres} m`, color: COLORS.distance });
            const lift = objective.fuse === undefined ? LIFT : LIFT_ARMED;
            const target = toLayer(view.project(objective.position));
            const inView = target.x >= EDGE && target.x <= MARKER_WIDTH - EDGE && target.y >= EDGE + lift && target.y <= MARKER_HEIGHT - EDGE;
            const color = COLORS[objective.tone];
            if (inView) {
                const box = { x: Math.round(target.x), y: Math.round(target.y - lift) };
                const lineTop = box.y + BOX / 2 + (objective.fuse === undefined ? 0 : CLOCK_HEIGHT);
                surface.fillRect(box.x, lineTop, 1, Math.max(0, target.y - 3 - lineTop), color); // a line down to the objective
                this.#drawBox(box, objective.letter, color, caption, null);
                this.#drawFuse(box, objective.fuse);
            } else {
                const dx = target.x - MARKER_WIDTH / 2, dy = target.y - MARKER_HEIGHT / 2;
                const t = Math.min((MARKER_WIDTH / 2 - EDGE) / Math.max(Math.abs(dx), 1e-6), (MARKER_HEIGHT / 2 - EDGE) / Math.max(Math.abs(dy), 1e-6));
                const box = { x: Math.round(MARKER_WIDTH / 2 + dx * t), y: Math.round(MARKER_HEIGHT / 2 + dy * t) };
                const horizontal = Math.abs(dx) * MARKER_HEIGHT >= Math.abs(dy) * MARKER_WIDTH;
                const arrow = horizontal ? (dx < 0 ? '<' : '>') : (dy < 0 ? '^' : 'v');
                this.#drawBox(box, objective.letter, color, caption, arrow);
                this.#drawFuse(box, objective.fuse);
            }
        }
    }

    /** The time left on an armed MCOM: the one place it is shown, large, under its box, flashing in the last ten seconds so it is hard to miss. */
    #drawFuse(at, fuse) {
        if (fuse === undefined) return;
        const text = clock(fuse);
        const flashing = fuse <= 10 && Math.floor(this.simulation.time * 4) % 2 === 0;
        const color = flashing ? COLORS.text : COLORS.alert;
        const x = Math.round(at.x - (text.length * font8.charWidth * 2) / 2);
        const y = Math.min(at.y + BOX / 2 + 4, MARKER_HEIGHT - 20);
        this.surface.print(text, x + 1, y + 1, COLORS.shadow, 2);
        this.surface.print(text, x, y, color, 2);
    }

    /** A lettered box centred on `at`, its caption beside it on the side with room, and an arrow on the outer side when pinned. */
    #drawBox(at, text, color, caption, arrow) {
        const surface = this.surface;
        const half = (BOX - 1) / 2;
        surface.fillRect(at.x - half - 1, at.y - half - 1, BOX + 2, BOX + 2, COLORS.panel);
        surface.fillRect(at.x - half - 1, at.y - half - 1, BOX + 2, 1, color);
        surface.fillRect(at.x - half - 1, at.y + half + 1, BOX + 2, 1, color);
        surface.fillRect(at.x - half - 1, at.y - half - 1, 1, BOX + 2, color);
        surface.fillRect(at.x + half + 1, at.y - half - 1, 1, BOX + 2, color);
        surface.print(text, at.x - 3, at.y - 4, COLORS.text, 1);
        const width = caption.reduce((sum, part) => sum + part.text.length * font8.charWidth, 0);
        const onRight = at.x < MARKER_WIDTH / 2;
        let x = onRight ? at.x + half + 6 : at.x - half - 6 - width;
        for (const part of caption) {
            surface.print(part.text, x + 1, at.y - 3, COLORS.shadow, 1);
            surface.print(part.text, x, at.y - 4, part.color, 1);
            x += part.text.length * font8.charWidth;
        }
        if (arrow) {
            const ax = arrow === '<' ? at.x - half - 9 : arrow === '>' ? at.x + half + 4 : at.x - 3;
            const ay = arrow === '^' ? at.y - half - 11 : arrow === 'v' ? at.y + half + 4 : at.y - 4;
            surface.print(arrow, ax, ay, color, 1);
        }
    }
}
