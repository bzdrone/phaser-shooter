import test from 'node:test';
import assert from 'node:assert/strict';
import { ArcadeImage } from '../src/core/image.js';
import { FastRandom, GAME_OVER_TIMING, GameOverScreen, melt } from '../src/core/game-over.js';

const frame = () => { const image = new ArcadeImage(160, 120); image.fill(13); return image; };
const colorCount = (image, x0, y0, x1, y1, color) => {
    let count = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (image.getPixel(x, y) === color) count++;
    return count;
};
const shown = (options, ms) => {
    const screen = new GameOverScreen({ background: frame(), random: new FastRandom(1), ...options });
    screen.update(ms);
    const image = frame();
    screen.draw(image);
    return { screen, image };
};
const top = 36; // (120 - 47) >> 1

test('the random generator is MakeCode\'s galois LFSR', () => {
    const random = new FastRandom(1);
    assert.equal(random.next(), 0xb400);
    assert.equal(random.next(), 0x5a00);
    assert.equal(new FastRandom(1).randomRange(5, 5), 5, 'min when max is not greater');
    assert.ok([...Array(50)].every(() => { const v = random.randomRange(3, 9); return v >= 3 && v <= 9; }));
});

test('melt only drips pixels downward, two rows at a time', () => {
    const image = new ArcadeImage(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) image.setPixel(x, y, y < 32 ? 3 : 4);
    melt(image, new FastRandom(7));
    assert.equal(colorCount(image, 0, 0, 63, 31, 3), 64 * 32, 'nothing above the edge changed');
    assert.ok(colorCount(image, 0, 32, 63, 33, 3) > 0, 'colour dripped past the edge');
    assert.equal(colorCount(image, 0, 34, 63, 63, 3), 0, 'a drip reaches at most two rows');
});

test('the effect repeats 15 times from the start, 125 ms apart; the dialog comes at 400 ms and the cursor at 900 ms', () => {
    const screen = new GameOverScreen({ background: frame(), random: new FastRandom(1) });
    screen.update(0);
    assert.equal(screen.effectsDone, 1);
    screen.update(130);
    assert.equal(screen.effectsDone, 2);
    assert.equal(screen.dialogVisible, false);
    screen.update(270);
    assert.equal(screen.dialogVisible, true);
    assert.equal(screen.waitingForButton, false);
    screen.update(500);
    assert.equal(screen.waitingForButton, true);
    screen.update(5000);
    assert.equal(screen.effectsDone, GAME_OVER_TIMING.effectRepeats);
});

test('the dialog is a black band with white edge lines, centred, with the message and score as MakeCode lays them out', () => {
    const { image } = shown({ win: false, score: 7 }, 500);
    assert.equal(image.getPixel(0, top - 1), 13, 'the game shows above the dialog');
    assert.equal(image.getPixel(0, top), 1, 'white line at the top edge');
    assert.equal(image.getPixel(0, top + 1), 15, 'black inside, including the left edge');
    assert.equal(image.getPixel(159, top + 46), 1, 'white line at the bottom edge');
    assert.equal(image.getPixel(0, top + 47), 13);
    assert.ok(colorCount(image, 0, top + 5, 159, top + 12, 5) > 20, 'the message in yellow');
    assert.ok(colorCount(image, 0, top + 20, 159, top + 27, 1) > 20, 'the score in white');
});

test('before the dialog is due, only the melting game shows', () => {
    const { image } = shown({ win: false, score: 7 }, 300);
    assert.equal(image.getPixel(0, top), 13);
});

test('the cursor appears after 900 ms in the bottom right of the dialog and blinks by shifting a pixel', () => {
    const cursorPixels = ms => { const { image } = shown({ win: false, score: 7 }, ms); return colorCount(image, 140, top + 30, 159, top + 46, 7); };
    assert.equal(cursorPixels(850), 0);
    assert.ok(cursorPixels(950) > 10, 'the green button shows');
    const up = shown({ win: false, score: 7 }, 900 + 100).image, down = shown({ win: false, score: 7 }, 900 + 20 * GAME_OVER_TIMING.frameMs + 50).image;
    assert.equal(up.getPixel(149, top + 34), 6, "the top row of the cursor starts at x = 149");
    assert.equal(down.getPixel(149, top + 34), 15, 'half a blink later it has moved right by a pixel');
});

test('without a score the lose screen shows the sleepy icon and the win screen a trophy', () => {
    const lose = shown({ win: false }, 500), win = shown({ win: true }, 500);
    assert.ok(colorCount(lose.image, 60, top + 19, 100, top + 35, 6) > 50, 'sleepy sim in teal');
    assert.ok(colorCount(win.image, 60, top + 19, 100, top + 35, 5) > 20, 'trophy in yellow');
    assert.equal(win.screen.dialog.message, 'YOU WIN!');
    assert.equal(lose.screen.dialog.message, 'GAME OVER');
});

test('a win with a score is judged against the best so far: new best, or the best shown', () => {
    const firstBest = shown({ win: true, score: 10 }, 500).screen.dialog;
    assert.ok(firstBest.hasBest && firstBest.newBest);
    const beaten = shown({ win: true, score: 10, bestScore: 4 }, 500).screen.dialog;
    assert.ok(beaten.newBest);
    const notBeaten = shown({ win: true, score: 3, bestScore: 4 }, 500).screen.dialog;
    assert.ok(notBeaten.hasBest && !notBeaten.newBest);
    assert.equal(notBeaten.bestScore, 4);
    const lost = shown({ win: false, score: 3, bestScore: 4 }, 500).screen.dialog;
    assert.equal(lost.hasBest, false, 'a loss shows no best score');
    const label = shown({ win: true, score: 10 }, 500).image;
    assert.ok(colorCount(label, 0, top + 34, 159, top + 41, 9) > 20, '"New Best Score!" in light blue');
});

test('the final frame is copied, so the effect does not change the caller\'s image', () => {
    const final = frame();
    const screen = new GameOverScreen({ background: final, random: new FastRandom(3) });
    final.setPixel(0, 0, 2);
    screen.update(2000);
    assert.equal(screen.background.getPixel(0, 0), 13, 'the screen kept the frame as it was at game over');
    assert.equal(final.getPixel(0, 0), 2);
});
