// Adapted from Microsoft pxt-common-packages game APIs; see THIRD_PARTY_NOTICES.md.
import { ArcadeImage } from './image.js';
import { ArcadeController } from './controller.js';
import { ArcadeInfo } from './info.js';

// Match upstream flag values for the supported subset.
export const SpriteFlag = Object.freeze({
    AutoDestroy: 1 << 2,
    StayInScreen: 1 << 3,
    Invisible: 1 << 7,
    GhostThroughSprites: 1 << 12,
});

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
    }

    get width() { return this.image.width; }
    get height() { return this.image.height; }
    get x() { return this.left + this.width / 2; }
    set x(value) { this.left = value - this.width / 2; }
    get y() { return this.top + this.height / 2; }
    set y(value) { this.top = value - this.height / 2; }
    get right() { return this.left + this.width; }
    get bottom() { return this.top + this.height; }
    setPosition(x, y) { this.x = x; this.y = y; }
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

    #create(image, kind = -1) {
        const sprite = new Sprite(this, image, kind);
        this.#sprites.push(sprite);
        for (const event of this.#created.slice()) {
            if (event.kind === kind) event.handler(sprite);
        }
        return sprite;
    }

    _remove(sprite) {
        this.#sprites = this.#sprites.filter(s => s !== sprite);
        for (const event of this.#destroyed.slice()) {
            if (event.kind === sprite.kind) event.handler(sprite);
        }
    }

    snapshot() { return this.#sprites.slice(); }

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
                return { sprite, dx: (vx + sprite.vx) * seconds / 2, dy: (vy + sprite.vy) * seconds / 2 };
            });
            // Small steps avoid skipping thin targets. Dispatch each pair once per frame.
            const steps = movers.reduce((count, m) =>
                Math.max(count, Math.ceil(Math.max(Math.abs(m.dx), Math.abs(m.dy)) / 2)), 1);
            const seen = new Set();
            const handlers = this.#overlaps.slice();
            for (let step = 0; step < steps; step++) {
                for (const { sprite, dx, dy } of movers) {
                    if (sprite.destroyed) continue;
                    sprite.left += dx / steps;
                    sprite.top += dy / steps;
                    if (sprite.isFlagSet(SpriteFlag.StayInScreen)) {
                        sprite.left = Math.max(0, Math.min(this.width - sprite.width, sprite.left));
                        sprite.top = Math.max(0, Math.min(this.height - sprite.height, sprite.top));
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
                    (sprite.right < 0 || sprite.bottom < 0 || sprite.left > this.width || sprite.top > this.height)) sprite.destroy();
            }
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
