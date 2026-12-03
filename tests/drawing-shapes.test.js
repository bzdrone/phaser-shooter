import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ArcadeImage } from '../src/core/image.js';

const rows = image => Array.from({ length: image.height }, (_, y) =>
    Array.from({ length: image.width }, (_, x) => image.getPixel(x, y) ? '#' : '.').join(''));

test('lines use Arcade endpoint, tie-break and clipping rules', () => {
    const image = new ArcadeImage(7, 7);
    image.drawLine(0, 0, 4, 2, 3);
    assert.deepEqual(rows(image), ['##.....', '..##...', '....#..', '.......', '.......', '.......', '.......']);
    const reversed = new ArcadeImage(7, 7);
    reversed.drawLine(4, 2, 0, 0, 3);
    assert.deepEqual(rows(reversed), rows(image));
    image.fill(0);
    image.drawLine(-2, 0, 4, 4, 3);
    assert.deepEqual(rows(image), ['.......', '#......', '.##....', '...#...', '....#..', '.......', '.......']);
    image.fill(0);
    image.drawLine(3, 5, 3, -3, 3);
    assert.equal(rows(image).filter(row => row === '...#...').length, 6);
    image.drawLine(2.9, 6.9, 2.9, 6.9, 3);
    assert.equal(image.getPixel(2, 6), 3);
});

test('rectangles use inclusive edges and zero dimensions draw nothing', () => {
    const image = new ArcadeImage(5, 5);
    image.drawRect(1, 1, 3, 3, 2);
    assert.deepEqual(rows(image), ['.....', '.###.', '.#.#.', '.###.', '.....']);
    image.fill(0);
    image.drawRect(0, 0, 0, 4, 2);
    image.drawRect(0, 0, 4, 0, 2);
    assert.deepEqual(rows(image), Array(5).fill('.....'));
    image.drawRect(-1, -1, 3, 3, 2);
    assert.deepEqual(rows(image), ['.#...', '##...', '.....', '.....', '.....']);
});

test('circle outlines and fills follow the distinct Arcade algorithms', () => {
    const image = new ArcadeImage(7, 7);
    image.drawCircle(3, 3, 2, 4);
    assert.deepEqual(rows(image), ['.......', '..###..', '.#...#.', '.#...#.', '.#...#.', '..###..', '.......']);
    image.fill(0);
    image.fillCircle(3, 3, 2, 4);
    assert.deepEqual(rows(image), ['.......', '.......', '..###..', '..###..', '..###..', '.......', '.......']);
    image.fill(0);
    image.fillCircle(3, 3, 0, 4);
    assert.equal(image.getPixel(3, 3), 0);
    image.drawCircle(3, 3, 0, 4);
    assert.equal(image.getPixel(3, 3), 4);
    image.fill(0);
    image.drawCircle(0, 0, -1, 4);
    image.fillCircle(0, 0, -1, 4);
    assert.deepEqual(rows(image), Array(7).fill('.......'));
    image.fillCircle(0, 0, 2, 4);
    assert.deepEqual(rows(image).slice(0, 3), ['##.....', '##.....', '.......']);
});
