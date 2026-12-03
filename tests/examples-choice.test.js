import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseExperience } from '../src/portal/examples.js';

const examples = [{ id: 'hold-the-point' }, { id: 'second' }];
const choose = (query, dev, list = examples) => chooseExperience({ params: new URLSearchParams(query), examples: list, dev });

test('a built-in example is chosen by name, with either parameter, in development and on the published site', () => {
    for (const dev of [false, true]) {
        assert.deepEqual(choose('example=second', dev), { source: 'example', id: 'second' });
        assert.deepEqual(choose('experience=hold-the-point', dev), { source: 'example', id: 'hold-the-point' });
    }
});

test('on the published site the first example is the default and nothing else can be loaded', () => {
    assert.deepEqual(choose('', false), { source: 'example', id: 'hold-the-point' });
    assert.match(choose('experience=mine', false).error, /no built-in example named "mine"/);
    assert.match(choose('', false, []).error, /no built-in examples/);
});

test('in development a name that is not an example is a prepared experience, and with no name it falls back to the first example', () => {
    assert.deepEqual(choose('experience=mine', true), { source: 'preview', id: 'mine' });
    assert.deepEqual(choose('', true), { source: 'preview', id: 'experience', fallback: 'hold-the-point' });
    assert.deepEqual(choose('', true, []), { source: 'preview', id: 'experience' });
});

test('a name with anything but lowercase letters, digits and hyphens is refused', () => {
    for (const bad of ['../x', 'A', 'a b', 'x.js', '']) assert.match(choose(`example=${encodeURIComponent(bad)}`, true).error, /lowercase letters/, JSON.stringify(bad));
});
