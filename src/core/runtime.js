// Adapted from Microsoft pxt-common-packages game APIs; see THIRD_PARTY_NOTICES.md.
import { ArcadeImage } from './image.js';
import { ArcadeController } from './controller.js';
import { ArcadeInfo } from './info.js';
import { TileMap } from './tilemap.js';
import { Camera } from './camera.js';

// Match upstream flag values for the supported subset.
export const SpriteFlag = Object.freeze({
    AutoDestroy: 1 << 2,
    StayInScreen: 1 << 3,
    DestroyOnWall: 1 << 4,
    BounceOnWall: 1 << 5,
    Invisible: 1 << 7,
    IsClipping: 1 << 8,
    GhostThroughTiles: 1 << 10,
    GhostThroughWalls: 1 << 11,
    GhostThroughSprites: 1 << 12,
});
const NO_WALL_COLLISION = SpriteFlag.GhostThroughWalls | SpriteFlag.IsClipping;
let nextSpriteId = 0;

export function createSpriteKinds() {
    let nextKind = 1000;
    return Object.freeze({
        Player: nextKind++, Projectile: 1, Food: nextKind++, Enemy: nextKind++,
        create: () => nextKind++,
    });
}

export class Sprite {
    constructor(runtime, image, kind) {
        if (!(image instanceof ArcadeImage)) throw new TypeError('Expected an ArcadeImage');
        this.runtime = runtime;
        this.image = image;
        this.kind = kind;
        this.left = (runtime.width - image.width) >> 1;
        this.top = (runtime.height - image.height) >> 1;
        this.vx = this.vy = this.ax = this.ay = 0;
        this.z = 0;
        this.flags = 0;
        this.lifespan = undefined;
        this.destroyed = false;
        this.id = nextSpriteId++;
    }

    /**
     * Arcade's hitbox: the bounding box of nontransparent pixels, with an inclusive
     * right/bottom edge (see libs/game/hitbox.ts). Used for wall collisions.
     */
    get hitbox() {
        if (!this._box) {
            let minX = this.width, minY = this.height, maxX = 0, maxY = 0;
            for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) {
                if (!this.image.getPixel(x, y)) continue;
                minX = Math.min(minX, x); minY = Math.min(minY, y);
                maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
            }
            if (maxX < minX) { minX = minY = 0; maxX = this.width - 1; maxY = this.height - 1; }
            this._box = { ox: minX, oy: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
        }
        const box = this._box;
        const left = this.left + box.ox, top = this.top + box.oy;
        return { ...box, left, top, right: left + box.width - 1, bottom: top + box.height - 1 };
    }

    get width() { return this.image.width; }
    get height() { return this.image.height; }
    get x() { return this.left + this.width / 2; }
    set x(value) { this.left = value - this.width / 2; this.runtime._moved(this); }
    get y() { return this.top + this.height / 2; }
    set y(value) { this.top = value - this.height / 2; this.runtime._moved(this); }
    get right() { return this.left + this.width; }
    get bottom() { return this.top + this.height; }
    setPosition(x, y) { this.left = x - this.width / 2; this.top = y - this.height / 2; this.runtime._moved(this); }
    setVelocity(vx, vy) { this.vx = vx; this.vy = vy; }
    setKind(kind) { this.kind = kind; }
    setFlag(flag, enabled) { this.flags = enabled ? this.flags | flag : this.flags & ~flag; }
    isFlagSet(flag) { return !!(this.flags & flag); }

    overlapsWith(other) {
        if (this === other || this.destroyed || other.destroyed ||
            this.isFlagSet(SpriteFlag.GhostThroughSprites) ||
            other.isFlagSet(SpriteFlag.GhostThroughSprites)) return false;
        const ax = Math.floor(this.left), ay = Math.floor(this.top);
        const bx = Math.floor(other.left), by = Math.floor(other.top);
        for (let y = Math.max(ay, by); y < Math.min(ay + this.height, by + other.height); y++) {
            for (let x = Math.max(ax, bx); x < Math.min(ax + this.width, bx + other.width); x++) {
                if (this.image.getPixel(x - ax, y - ay) && other.image.getPixel(x - bx, y - by)) return true;
            }
        }
        return false;
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.runtime._remove(this);
    }
}

export class ArcadeRuntime {
    #sprites = [];
    #created = [];
    #destroyed = [];
    #overlaps = [];
    #updates = [];
    #stepping = false;

    constructor({ width = 160, height = 120 } = {}) {
        if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
            throw new RangeError('Screen dimensions must be positive integers');
        }
        this.width = width;
        this.height = height;
        this.time = 0;
        this.ended = false;
        this.controller = new ArcadeController();
        this.info = new ArcadeInfo(this);
        this.tileMap = new TileMap(this);
        this.camera = new Camera(this);
        this.backgroundColor = 0;
        this.renderables = [];
        this.SpriteKind = createSpriteKinds();
        this.sprites = Object.freeze({
            create: (image, kind) => this.#create(image, kind),
            allOfKind: kind => this.#sprites.filter(s => s.kind === kind),
            onCreated: (kind, handler) => this.#created.push({ kind, handler }),
            onDestroyed: (kind, handler) => this.#destroyed.push({ kind, handler }),
            onOverlap: (kind, otherKind, handler) => this.#overlaps.push({ kind, otherKind, handler }),
            createProjectileFromSprite: (image, source, vx, vy) => {
                const sprite = this.#create(image, this.SpriteKind.Projectile);
                sprite.setPosition(source.x, source.y);
                sprite.setVelocity(vx, vy);
                sprite.setFlag(SpriteFlag.AutoDestroy, true);
                return sprite;
            },
        });
        this.game = Object.freeze({
            runtime: () => this.time,
            over: (won = false) => { this.ended = true; this.won = won; },
            onUpdate: handler => this.#updates.push(handler),
        });
    }

    /** Install a tilemap (Arcade's tiles.setCurrentTilemap). */
    setTileMap(data) { this.tileMap.setData(data); this.camera.update(); }

    /** Draw callbacks run after tiles and sprites, ordered by z (Arcade's scene.createRenderable). */
    createRenderable(z, draw) {
        this.renderables.push({ z, draw });
        this.renderables.sort((a, b) => a.z - b.z);
    }

    #create(image, kind = -1) {
        const sprite = new Sprite(this, image, kind);
        // A sprite created inside a wall may move freely until it leaves it, as in Arcade.
        if (this.tileMap.enabled && this.tileMap.isOnWall(sprite)) sprite.setFlag(SpriteFlag.IsClipping, true);
        this.#sprites.push(sprite);
        for (const event of this.#created.slice()) {
            if (event.kind === kind) event.handler(sprite);
        }
        return sprite;
    }

    // Explicit moves re-evaluate wall clipping, like physics.moveSprite for large jumps.
    _moved(sprite) {
        if (!this.tileMap.enabled || sprite.destroyed) return;
        sprite.setFlag(SpriteFlag.IsClipping, !sprite.isFlagSet(SpriteFlag.GhostThroughWalls) && this.tileMap.isOnWall(sprite));
    }

    _remove(sprite) {
        this.#sprites = this.#sprites.filter(s => s !== sprite);
        for (const event of this.#destroyed.slice()) {
            if (event.kind === sprite.kind) event.handler(sprite);
        }
    }

    snapshot() { return this.#sprites.slice(); }

    /**
     * Tile wall collision for one substep, adapted from ArcadePhysicsEngine.tilemapCollisions
     * (libs/game/physics.ts) with floating-point positions. A sprite stops flush against the
     * wall on the collided axis; DestroyOnWall removes it and BounceOnWall reverses it.
     * Obstacle registration, tile overlaps and hit-wall events are not ported.
     */
    #tileCollisions(m, lastLeft, lastTop) {
        const s = m.sprite, tm = this.tileMap;
        if (s.isFlagSet(SpriteFlag.IsClipping) && !tm.isOnWall(s)) s.setFlag(SpriteFlag.IsClipping, false);
        if (s.flags & NO_WALL_COLLISION) return;
        const scale = tm.scale, size = 1 << scale;
        const xDiff = s.left - lastLeft, yDiff = s.top - lastTop;
        if (xDiff !== 0) {
            const box = s.hitbox, right = xDiff > 0;
            const x0 = Math.floor(((right ? box.right + 1 : box.left - 1) + 0.5) / size);
            let hit = false;
            for (let y = box.top - yDiff; y < size + (box.bottom - yDiff); y += size) {
                const y0 = Math.floor((Math.min(y, box.bottom - yDiff) + 0.5) / size);
                if (tm.isObstacle(x0, y0)) hit = true;
            }
            if (hit) {
                s.left = (right ? (x0 << scale) - box.width : (x0 + 1) << scale) - box.ox;
                if (s.isFlagSet(SpriteFlag.DestroyOnWall)) { s.destroy(); return; }
                if (s.vx === m.cachedVx) {
                    if (s.isFlagSet(SpriteFlag.BounceOnWall)) {
                        if ((!right && s.vx < 0) || (right && s.vx > 0)) { s.vx = -s.vx; m.sx = -m.sx; m.cachedVx = s.vx; }
                    } else { m.sx = 0; s.vx = 0; m.cachedVx = 0; }
                } else if (Math.sign(s.vx) === Math.sign(m.cachedVx)) m.sx = 0;
            }
        }
        if (yDiff !== 0) {
            const box = s.hitbox, down = yDiff > 0;
            const y0 = Math.floor(((down ? box.bottom + 1 : box.top - 1) + 0.5) / size);
            let hit = false;
            for (let x = box.left; x < size + box.right; x += size) {
                const x0 = Math.floor((Math.min(x, box.right) + 0.5) / size);
                if (tm.isObstacle(x0, y0)) hit = true;
            }
            if (hit) {
                s.top = (down ? (y0 << scale) - box.height : (y0 + 1) << scale) - box.oy;
                if (s.isFlagSet(SpriteFlag.DestroyOnWall)) { s.destroy(); return; }
                if (s.vy === m.cachedVy) {
                    if (s.isFlagSet(SpriteFlag.BounceOnWall)) {
                        if ((!down && s.vy < 0) || (down && s.vy > 0)) { s.vy = -s.vy; m.sy = -m.sy; m.cachedVy = s.vy; }
                    } else { m.sy = 0; s.vy = 0; m.cachedVy = 0; }
                } else if (Math.sign(s.vy) === Math.sign(m.cachedVy)) m.sy = 0;
            }
        }
    }

    /** Advance one frame. Physics, like Arcade, clamps elapsed time to 100 ms. */
    step(deltaMs) {
        if (!Number.isFinite(deltaMs) || deltaMs < 0) throw new RangeError('Expected nonnegative elapsed milliseconds');
        if (this.#stepping) throw new Error('Cannot advance a frame recursively');
        if (this.ended) return;
        this.#stepping = true;
        try {
            this.time += deltaMs;
            this.controller.update();
            const seconds = Math.min(deltaMs, 100) / 1000;
            const frame = this.snapshot();
            const movers = frame.map(sprite => {
                const vx = Math.max(-500, Math.min(500, sprite.vx));
                const vy = Math.max(-500, Math.min(500, sprite.vy));
                sprite.vx = Math.max(-500, Math.min(500, vx + sprite.ax * seconds));
                sprite.vy = Math.max(-500, Math.min(500, vy + sprite.ay * seconds));
                return { sprite, dx: (vx + sprite.vx) * seconds / 2, dy: (vy + sprite.vy) * seconds / 2,
                    cachedVx: sprite.vx, cachedVy: sprite.vy };
            });
            for (const m of movers) m.sx = m.dx; // per-frame totals, divided into substeps below
            // Small steps avoid skipping thin targets. Dispatch each pair once per frame.
            const steps = movers.reduce((count, m) =>
                Math.max(count, Math.ceil(Math.max(Math.abs(m.dx), Math.abs(m.dy)) / 2)), 1);
            for (const m of movers) { m.sx = m.dx / steps; m.sy = m.dy / steps; }
            const seen = new Set();
            const handlers = this.#overlaps.slice();
            const camera = this.camera;
            for (let step = 0; step < steps; step++) {
                for (const m of movers) {
                    const sprite = m.sprite;
                    if (sprite.destroyed) continue;
                    const lastLeft = sprite.left, lastTop = sprite.top;
                    sprite.left += m.sx;
                    sprite.top += m.sy;
                    if (this.tileMap.enabled) this.#tileCollisions(m, lastLeft, lastTop);
                    if (sprite.destroyed) continue;
                    if (sprite.isFlagSet(SpriteFlag.StayInScreen)) {
                        sprite.left = Math.max(camera.offsetX, Math.min(camera.offsetX + this.width - sprite.width, sprite.left));
                        sprite.top = Math.max(camera.offsetY, Math.min(camera.offsetY + this.height - sprite.height, sprite.top));
                    }
                }
                for (let a = 0; a < frame.length; a++) {
                    for (let b = a + 1; b < frame.length; b++) {
                        const first = frame[a], second = frame[b];
                        const key = `${a}:${b}`;
                        if (seen.has(key) || !first.overlapsWith(second)) continue;
                        seen.add(key);
                        for (const event of handlers) {
                            if (first.destroyed || second.destroyed) break;
                            if (first.kind === event.kind && second.kind === event.otherKind) event.handler(first, second);
                            else if (second.kind === event.kind && first.kind === event.otherKind) event.handler(second, first);
                        }
                    }
                }
            }
            for (const sprite of frame) {
                if (sprite.destroyed) continue;
                if (sprite.lifespan !== undefined) {
                    sprite.lifespan -= deltaMs;
                    if (sprite.lifespan <= 0) sprite.destroy();
                }
                if (!sprite.destroyed && sprite.isFlagSet(SpriteFlag.AutoDestroy) &&
                    (sprite.right - camera.offsetX < 0 || sprite.bottom - camera.offsetY < 0 ||
                        sprite.left - camera.offsetX > this.width || sprite.top - camera.offsetY > this.height)) sprite.destroy();
            }
            camera.update();
            for (const handler of this.#updates.slice()) {
                if (this.ended) break;
                handler();
            }
            if (!this.ended) this.info.update();
        } finally {
            this.#stepping = false;
        }
    }
}
