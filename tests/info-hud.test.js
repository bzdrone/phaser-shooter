import test from 'node:test';
import assert from 'node:assert/strict';
import { ArcadeImage } from '../src/core/image.js';
import { ArcadeInfo } from '../src/core/info.js';
import { HUD_COLORS, drawInfoHud, drawScore, drawTimer } from '../src/core/info-hud.js';
import { font5 } from '../src/core/font5.js';

const screen = () => new ArcadeImage(160, 120);
const { background, border, font } = HUD_COLORS;
const inkPixels = (image, x0, y0, x1, y1, color) => {
    let count = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (image.getPixel(x, y) === color) count++;
    return count;
};

test('the small font has MakeCode\'s digit shapes and keeps the unknown-character fallback', () => {
    assert.deepEqual([...font5.glyph(0x30)], [0x0e, 0x11, 0x11, 0x0e, 0x00, 0x00]);
    assert.deepEqual(font5.glyph(0x1234), font5.glyph(0x3f));
    assert.equal(font5.charHeight, 5);
});

test('the score is a white box with a pink border in the top-right corner, flush with the edge', () => {
    const image = screen();
    drawScore(image, 12);
    const width = 2 * 6; // two digits
    assert.equal(image.getPixel(160 - width - 2, 5), border, 'border on the left of the box');
    assert.equal(image.getPixel(160 - width - 1, 0), background, 'white behind the text');
    assert.equal(image.getPixel(160 - width, 10), border, 'bottom border');
    assert.equal(image.getPixel(159, 5), background, 'no border on the screen edge');
    assert.equal(image.getPixel(100, 5), 0, 'nothing else is drawn');
    assert.ok(inkPixels(image, 160 - width, 1, 159, 8, font) > 5, 'pink digits');
});

test('a score of a million or more uses the small font', () => {
    const big = screen(), small = screen();
    drawScore(big, 12);
    drawScore(small, 1234567);
    const ink = image => inkPixels(image, 0, 3, 159, 3, font);
    assert.ok(ink(small) > 0);
    assert.equal(small.getPixel(0, 0), 0);
    assert.notEqual(big.getPixel(160 - 14, 0), small.getPixel(160 - 14, 0));
});

test('the countdown sits at the top centre, shows hundredths in the small font, and flashes under ten seconds on odd seconds', () => {
    const even = screen(), odd = screen();
    drawTimer(even, 4000);
    drawTimer(odd, 3000);
    assert.equal(even.getPixel(64, 0), border);
    assert.equal(even.getPixel(67, 0), background, 'normal colours on an even second');
    assert.equal(odd.getPixel(67, 0), font, 'colours swapped on an odd second under ten');
    const longer = screen();
    drawTimer(longer, 12000);
    assert.equal(longer.getPixel(67, 0), background, 'no flashing from ten seconds');
    assert.equal(screen().getPixel(67, 0), 0);
    // hundredths are drawn lower and smaller than the seconds: row 7 holds ink only for the 8-pixel seconds digits
    const withHundredths = screen();
    drawTimer(withHundredths, 5990);
    assert.ok(inkPixels(withHundredths, 67 + 18, 3, 67 + 27, 7, font) > 0, 'hundredths to the right of the point');
});

test('a minute or more shows minutes and seconds', () => {
    const image = screen();
    drawTimer(image, 61500);
    assert.ok(inkPixels(image, 67, 1, 94, 8, font) > 10);
    assert.equal(inkPixels(image, 67 + 18, 9, 94, 9, font), 0, 'no small-font hundredths');
});

test('the HUD shows the score once one is set and the countdown while one runs, as MakeCode does', () => {
    const runtime = { time: 0 };
    const info = new ArcadeInfo(runtime);
    const blank = screen();
    drawInfoHud(blank, info);
    assert.equal(inkPixels(blank, 0, 0, 159, 119, border), 0, 'nothing before a score is set or a countdown starts');
    info.changeScoreBy(1);
    const scored = screen();
    drawInfoHud(scored, info);
    assert.ok(inkPixels(scored, 140, 0, 159, 10, border) > 0);
    assert.equal(inkPixels(scored, 60, 0, 100, 10, border), 0);
    info.startCountdown(3);
    const both = screen();
    drawInfoHud(both, info);
    assert.ok(inkPixels(both, 60, 0, 100, 10, border) > 0);
    info.stopCountdown();
    const stopped = screen();
    drawInfoHud(stopped, info);
    assert.equal(inkPixels(stopped, 60, 0, 100, 10, border), 0, 'stopping the countdown hides it');
});
