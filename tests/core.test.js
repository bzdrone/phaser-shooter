import test from 'node:test';
import assert from 'node:assert/strict';
import { ArcadeImage } from '../src/core/image.js';
import { ArcadeRuntime, SpriteFlag } from '../src/core/runtime.js';
import { PhaserRenderer } from '../src/phaser/renderer.js';

function solid(width = 2, height = 2, color = 1) {
    const image = new ArcadeImage(width, height);
    image.fill(color);
    return image;
}

test('images store palette indices, clip writes, and clone independently', () => {
    const image = solid();
    image.setPixel(0, 0, 18);
    image.setPixel(-1, 0, 3);
    assert.equal(image.getPixel(0, 0), 2);
    assert.equal(image.getPixel(-1, 0), 0);
    const copy = image.clone();
    copy.fill(4);
    assert.equal(image.getPixel(0, 0), 2);
    assert.equal(copy.getPixel(0, 0), 4);
    assert.throws(() => new ArcadeImage(0, 2), RangeError);
});

test('kind values and custom allocation follow upstream, isolated per runtime', () => {
    const a = new ArcadeRuntime(), b = new ArcadeRuntime();
    assert.equal(a.SpriteKind.Player, 1000);
    assert.equal(a.SpriteKind.Projectile, 1);
    assert.equal(a.SpriteKind.Food, 1001);
    assert.equal(a.SpriteKind.Enemy, 1002);
    assert.equal(a.SpriteKind.create(), 1003);
    assert.equal(a.SpriteKind.create(), 1004);
    assert.equal(b.SpriteKind.create(), 1003);
});

test('sprites begin centered; lifecycle handlers see registered state', () => {
    const runtime = new ArcadeRuntime();
    let created = 0, destroyed = 0;
    runtime.sprites.onCreated(7, s => {
        created++;
        assert.ok(runtime.sprites.allOfKind(7).includes(s));
    });
    runtime.sprites.onDestroyed(7, s => {
        destroyed++;
        assert.ok(!runtime.snapshot().includes(s));
    });
    const sprite = runtime.sprites.create(solid(), 7);
    assert.equal(sprite.x, 80);
    assert.equal(sprite.y, 60);
    sprite.setPosition(10, 20);
    assert.equal(sprite.left, 9);
    assert.equal(sprite.top, 19);
    sprite.destroy();
    sprite.destroy();
    assert.equal(created, 1);
    assert.equal(destroyed, 1);
});

test('kind changes update queries and query arrays do not mutate the runtime', () => {
    const r = new ArcadeRuntime();
    const s = r.sprites.create(solid(), 1);
    r.sprites.allOfKind(1).pop();
    assert.equal(r.snapshot().length, 1);
    s.setKind(2);
    assert.equal(r.sprites.allOfKind(1).length, 0);
    assert.deepEqual(r.sprites.allOfKind(2), [s]);
});

test('velocity, acceleration, speed limit, and physics time clamp', () => {
    const r = new ArcadeRuntime();
    const s = r.sprites.create(solid());
    s.setPosition(0, 0);
    s.vx = 20;
    s.ax = 100;
    r.step(100);
    assert.equal(s.vx, 30);
    assert.ok(Math.abs(s.x - 2.5) < 1e-10);
    s.setPosition(0, 0);
    s.ax = 0;
    s.vx = 1000;
    r.step(1000);
    assert.equal(s.vx, 500);
    assert.ok(Math.abs(s.x - 50) < 1e-10);
    assert.equal(r.game.runtime(), 1100);
});

test('overlaps use nontransparent pixels, ignore self and ghost, not invisibility', () => {
    const r = new ArcadeRuntime();
    const image = new ArcadeImage(2, 2);
    image.setPixel(0, 0, 1);
    const a = r.sprites.create(image), b = r.sprites.create(image.clone());
    b.x += 1;
    assert.equal(a.overlapsWith(b), false);
    b.x -= 1;
    assert.equal(a.overlapsWith(b), true);
    assert.equal(a.overlapsWith(a), false);
    b.setFlag(SpriteFlag.Invisible, true);
    assert.equal(a.overlapsWith(b), true);
    b.setFlag(SpriteFlag.GhostThroughSprites, true);
    assert.equal(a.overlapsWith(b), false);
});

test('fast projectiles hit thin targets, with handler arguments in registration order', () => {
    const r = new ArcadeRuntime();
    const target = r.sprites.create(solid(1, 2), 7);
    target.setPosition(40, 60);
    const source = r.sprites.create(solid(), 8);
    source.setPosition(10, 60);
    const shot = r.sprites.createProjectileFromSprite(solid(2, 2), source, 500, 0);
    let hits = 0;
    r.sprites.onOverlap(r.SpriteKind.Projectile, 7, (a, b) => {
        assert.equal(a, shot);
        assert.equal(b, target);
        hits++;
        a.destroy();
    });
    r.step(100);
    assert.equal(hits, 1);
    assert.equal(shot.destroyed, true);
});

test('overlap dispatch once per pair per frame; updates run after physics', () => {
    const r = new ArcadeRuntime();
    const a = r.sprites.create(solid(), 7), b = r.sprites.create(solid(), 7);
    a.vx = b.vx = 50;
    let hits = 0;
    r.sprites.onOverlap(7, 7, () => hits++);
    r.game.onUpdate(() => assert.equal(hits, 1));
    r.step(100);
    assert.equal(hits, 1);
});

test('lifespan and offscreen projectiles destroy once; stay-in-screen clamps', () => {
    const r = new ArcadeRuntime();
    const s = r.sprites.create(solid());
    s.lifespan = 30;
    r.step(20);
    assert.equal(s.lifespan, 10);
    r.step(10);
    assert.equal(s.destroyed, true);
    const source = r.sprites.create(solid());
    const shot = r.sprites.createProjectileFromSprite(solid(), source, 500, 0);
    r.step(100);
    r.step(100);
    assert.equal(shot.destroyed, true);
    source.setFlag(SpriteFlag.StayInScreen, true);
    source.setPosition(159, 119);
    source.setVelocity(500, 500);
    r.step(100);
    assert.equal(source.right, 160);
    assert.equal(source.bottom, 120);
});

test('new sprites from callbacks wait until next frame for movement', () => {
    const r = new ArcadeRuntime();
    r.sprites.create(solid(), 1);
    r.sprites.create(solid(), 2);
    let spawned;
    r.sprites.onOverlap(1, 2, () => {
        spawned = r.sprites.create(solid(), 3);
        spawned.vx = 100;
    });
    r.step(100);
    assert.equal(spawned.x, 80);
});

test('invalid frame input and recursive stepping are rejected', () => {
    const r = new ArcadeRuntime();
    for (const delta of [-1, NaN, Infinity]) assert.throws(() => r.step(delta), RangeError);
    r.game.onUpdate(() => assert.throws(() => r.step(1), /recursively/));
    r.step(1);
});

test('Phaser adapter draws palette pixels in z order and disposes graphics', () => {
    const r = new ArcadeRuntime();
    const a = r.sprites.create(solid(1, 1, 1));
    a.z = 2;
    const b = r.sprites.create(solid(1, 1, 2));
    b.z = 1;
    const hidden = r.sprites.create(solid());
    hidden.setFlag(SpriteFlag.Invisible, true);
    const calls = [];
    const graphics = {
        clear: () => calls.push('clear'),
        fillStyle: color => calls.push(color),
        fillRect: (...args) => calls.push(args),
        destroy: () => calls.push('destroy'),
    };
    const renderer = new PhaserRenderer({ add: { graphics: () => graphics } }, r,
        Array.from({ length: 16 }, (_, i) => i));
    renderer.render();
    assert.deepEqual(calls, ['clear', 2, [79, 59, 1, 1], 1, [79, 59, 1, 1]]);
    renderer.destroy();
    assert.equal(calls.at(-1), 'destroy');
});
