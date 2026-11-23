import { ArcadeImage } from '../core/image.js';
import { ArcadeRuntime } from '../core/runtime.js';
import { RgbaImage } from '../core/rgba-image.js';

// Reconstruct the Arcade converter's tile identities from its spatial object ids.
// This is a top-down view of converter output, not a general Portal spatial loader.
export function readSpatialArena(spatial) {
    if (!Array.isArray(spatial?.Portal_Dynamic)) throw new Error('Expected converted Portal spatial data');
    const cells = new Map();
    let width = 0, height = 0;
    for (const object of spatial.Portal_Dynamic) {
        const match = /^Arcade(Wall|Cover)_(\d+)_(\d+)(?:_\d+)?$/.exec(object.id || '');
        if (!match) continue;
        const column = Number(match[2]), row = Number(match[3]);
        if (column >= 50 || row >= 50) throw new Error('Preview supports converter maps up to 50×50 tiles');
        cells.set(`${column},${row}`, { column, row, role: match[1] === 'Wall' ? 'wall' : 'cover' });
        width = Math.max(width, column + 1); height = Math.max(height, row + 1);
    }
    if (width < 3 || height < 3) throw new Error('No Arcade-converted arena walls found');
    const byId = new Map(spatial.Portal_Dynamic.map(object => [object.id, object]));
    const spawns = { 1: [], 2: [] };
    for (const hq of spatial.Portal_Dynamic.filter(object => object.type === 'HQ_PlayerSpawner')) {
        const team = hq.Team === 'Team1' ? 1 : hq.Team === 'Team2' ? 2 : 0;
        if (!team) continue;
        for (const id of hq.InfantrySpawns || []) {
            const position = byId.get(id)?.position;
            if (!Number.isFinite(position?.x) || !Number.isFinite(position?.z)) throw new Error('Invalid team spawn position');
            const x = (position.x + width * 2) * 4, y = (position.z + height * 2) * 4;
            if (x < 0 || y < 0 || x >= width * 16 || y >= height * 16) throw new Error('Team spawn outside arena');
            spawns[team].push({ x, y });
        }
    }
    if (!spawns[1].length || !spawns[2].length) throw new Error('Both teams need arena spawn points');
    return { width, height, tileSize: 16, cells: [...cells.values()], spawns };
}

export const ARENA_PALETTE = [
    0, 0xdce5e7, 0x24313a, 0x34454d, 0x66767d, 0xa9b9bc, 0x958263, 0xc3ac7c,
    0x3289ef, 0x8bc8ff, 0xe45555, 0xff9e8c, 0x19252d, 0xffffff, 0x68d38a, 0x101a22,
];
const soldier = (team, human) => {
    const image = ArcadeImage.fromText(`
        ..1111..
        .111111.
        .111111.
        ..1111..
        .111111.
        11111111
        ..1..1..
        .11..11.
    `);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (image.getPixel(x, y)) image.setPixel(x, y, team === 1 ? 8 : 10);
    if (human) image.fillRect(2, 1, 4, 1, 13);
    return image;
};

export class ArenaPreview {
    constructor(level, preview) {
        this.level = level; this.preview = preview;
        this.arcade = new ArcadeRuntime({ width: level.width * 16, height: level.height * 16 });
        this.surface = new RgbaImage(this.arcade.width, this.arcade.height);
        this.base = new RgbaImage(this.arcade.width, this.arcade.height);
        this.actors = new Map();
        this.blocked = new Set(level.cells.map(cell => `${cell.column},${cell.row}`));
        this.drawLevel();
    }
    drawLevel() {
        const map = new ArcadeImage(this.arcade.width, this.arcade.height);
        map.fill(2);
        for (let row = 0; row < this.level.height; row++) for (let column = 0; column < this.level.width; column++) {
            map.fillRect(column * 16 + 1, row * 16 + 1, 15, 15, 3);
        }
        for (const cell of this.level.cells) {
            const x = cell.column * 16, y = cell.row * 16;
            map.fillRect(x, y, 16, 16, 12);
            if (cell.role === 'wall') {
                map.fillRect(x, y, 15, 14, 4);
                map.fillRect(x, y, 15, 2, 5);
                map.fillRect(x + 7, y + 2, 1, 12, 2);
            } else {
                map.fillRect(x + 1, y + 1, 13, 12, 6);
                map.fillRect(x + 1, y + 1, 13, 2, 7);
                map.fillRect(x + 7, y + 2, 1, 11, 2);
            }
        }
        for (const team of [1, 2]) for (const spawn of this.level.spawns[team]) {
            map.fillRect(spawn.x - 7, spawn.y - 7, 14, 14, team === 1 ? 8 : 10);
            map.fillRect(spawn.x - 5, spawn.y - 5, 10, 10, 3);
        }
        this.base.drawIndexed(map, 0, 0, ARENA_PALETTE);
    }
    syncPlayers() {
        const alive = this.preview.players.filter(player => player.alive);
        for (const [player, actor] of this.actors) if (!alive.includes(player)) {
            actor.destroy(); this.actors.delete(player);
        }
        for (const player of alive) if (!this.actors.has(player)) {
            const candidates = this.level.spawns[player.team.id];
            const point = candidates.find(p => ![...this.actors.values()].some(actor => Math.abs(actor.x - p.x) < 8 && Math.abs(actor.y - p.y) < 8)) || candidates[0];
            const actor = this.arcade.sprites.create(soldier(player.team.id, !player.ai), this.arcade.SpriteKind.Player);
            actor.setPosition(point.x, point.y);
            this.actors.set(player, actor);
            if (player === this.preview.human) this.arcade.controller.moveSprite(actor, 70, 70);
        }
    }
    canPlace(actor, x, y) {
        const left = x - actor.width / 2, top = y - actor.height / 2;
        if (left < 0 || top < 0 || left + actor.width > this.arcade.width || top + actor.height > this.arcade.height) return false;
        for (let row = Math.floor(top / 16); row <= Math.floor((top + actor.height - 0.001) / 16); row++)
            for (let column = Math.floor(left / 16); column <= Math.floor((left + actor.width - 0.001) / 16); column++)
                if (this.blocked.has(`${column},${row}`)) return false;
        return true;
    }
    step(delta, buttons = {}, frozen = false) {
        this.syncPlayers();
        this.arcade.controller.setButtons(frozen ? {} : buttons);
        const before = new Map([...this.actors.values()].map(actor => [actor, { x: actor.x, y: actor.y }]));
        this.arcade.step(frozen ? 0 : delta);
        for (const [actor, old] of before) {
            const dx = actor.x - old.x, dy = actor.y - old.y;
            actor.setPosition(old.x, old.y);
            const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
            for (let i = 0; i < steps; i++) {
                if (this.canPlace(actor, actor.x + dx / steps, actor.y)) actor.x += dx / steps;
                if (this.canPlace(actor, actor.x, actor.y + dy / steps)) actor.y += dy / steps;
            }
        }
    }
    render() {
        this.surface.data.set(this.base.data);
        for (const [player, actor] of this.actors) {
            this.surface.drawIndexed(actor.image, Math.floor(actor.left), Math.floor(actor.top), ARENA_PALETTE);
            const width = Math.max(0, Math.min(8, Math.round(player.health / player.maxHealth * 8)));
            this.surface.fillRect(actor.left, actor.top - 3, 8, 2, [15, 24, 30, 255]);
            this.surface.fillRect(actor.left, actor.top - 3, width, 1, [104, 211, 138, 255]);
        }
    }
    get human() { return this.actors.get(this.preview.human); }
}
