import test from 'node:test';
import assert from 'node:assert/strict';
import { ArcadeRuntime } from '../src/core/runtime.js';
import { ArcadeImage } from '../src/core/image.js';
import { createPizzaGame } from '../src/examples/chase-the-pizza.js';

test('image text supports Arcade palette notation and rejects malformed rows', () => {
    const image = ArcadeImage.fromText(`. 5\nf 2`);
    assert.equal(image.width, 2);
    assert.equal(image.height, 2);
    assert.equal(image.getPixel(0, 0), 0);
    assert.equal(image.getPixel(0, 1), 15);
    assert.throws(() => ArcadeImage.fromText('12\n1'), TypeError);
    assert.throws(() => ArcadeImage.fromText('zz'), TypeError);
});

test('controller default speed, diagonal movement, opposite keys, and release', () => {
    const r = new ArcadeRuntime();
    const s = r.sprites.create(new ArcadeImage(2, 2));
    r.controller.moveSprite(s);
    r.controller.setButtons({ right: true, down: true });
    r.step(100);
    assert.equal(s.x, 90);
    assert.equal(s.y, 70);
    r.controller.setButtons({ right: true, left: true });
    r.step(100);
    assert.equal(s.vx, 0);
    assert.equal(s.vy, 0);
    r.controller.setButtons({});
    r.step(100);
    assert.equal(s.x, 90);
});

test('score/countdown reset, stop, one-shot handler, and default game over', () => {
    const r = new ArcadeRuntime();
    r.info.setScore(2);
    r.info.changeScoreBy(1);
    assert.equal(r.info.score(), 3);
    let expired = 0;
    r.info.onCountdownEnd(() => expired++);
    r.info.startCountdown(1);
    r.step(500);
    assert.equal(r.info.countdown(), .5);
    r.info.startCountdown(1);
    r.step(500);
    assert.equal(expired, 0);
    r.step(500);
    r.step(500);
    assert.equal(expired, 1);
    assert.equal(r.ended, false);
    r.info.startCountdown(0);
    r.info.stopCountdown();
    r.step(1);
    assert.equal(expired, 1);
    const other = new ArcadeRuntime();
    other.info.startCountdown(1);
    other.step(1000);
    assert.equal(other.ended, true);
    const time = other.time;
    other.step(100);
    assert.equal(other.time, time);
});

test('pizza port collects, relocates, resets three-second timer, and times out', () => {
    const { arcade, player, pizza } = createPizzaGame({ random: () => .75 });
    assert.equal(player.image.width, 16);
    assert.equal(pizza.image.height, 16);
    assert.equal(arcade.info.countdownActive, false);
    arcade.step(16);
    assert.equal(arcade.info.score(), 1);
    assert.equal(pizza.x, 120);
    assert.equal(pizza.y, 90);
    assert.equal(arcade.info.countdown(), 3);
    arcade.step(1000);
    assert.equal(arcade.info.countdown(), 2);
    player.setPosition(pizza.x, pizza.y);
    arcade.step(16);
    assert.equal(arcade.info.score(), 2);
    assert.equal(arcade.info.countdown(), 3);
    player.setPosition(8, 8);
    arcade.step(3000);
    assert.equal(arcade.ended, true);
});

test('a new pizza game has fresh state', () => {
    const first = createPizzaGame();
    first.arcade.step(16);
    first.arcade.game.over();
    const fresh = createPizzaGame();
    assert.equal(fresh.arcade.info.score(), 0);
    assert.equal(fresh.arcade.ended, false);
    assert.equal(fresh.arcade.time, 0);
});
