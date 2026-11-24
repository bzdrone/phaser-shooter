import test from 'node:test';
import assert from 'node:assert/strict';
import { Scheduler } from '../src/portal/scheduler.js';
import { ConditionState, SimpleConditionState, createModlib } from '../src/portal/modlib.js';
import { createCoreApi, seededRandom } from '../src/portal/core-api.js';
import { PortalHost } from '../src/portal/host.js';

test('scheduler resumes waiting rules in deadline order on the virtual clock', async () => {
    const scheduler = new Scheduler();
    const order = [];
    scheduler.wait(2).then(() => order.push('b'));
    scheduler.wait(1).then(() => order.push('a'));
    scheduler.wait(2).then(() => order.push('c'));
    await scheduler.advance(0.5);
    assert.deepEqual(order, []);
    await scheduler.advance(1);
    assert.deepEqual(order, ['a']);
    await scheduler.advance(1);
    assert.deepEqual(order, ['a', 'b', 'c']);
    assert.equal(scheduler.now, 2.5);
});

test('a rule that waits repeatedly sees time pass between steps', async () => {
    const scheduler = new Scheduler();
    const seen = [];
    (async () => { for (let i = 0; i < 3; i++) { await scheduler.wait(1); seen.push(scheduler.now); } })();
    await scheduler.advance(10);
    assert.deepEqual(seen, [1, 2, 3]);
});

test('disposed schedulers never resume rules', async () => {
    const scheduler = new Scheduler();
    let resumed = false;
    scheduler.wait(1).then(() => { resumed = true; });
    scheduler.dispose();
    await scheduler.advance(5).catch(() => {});
    assert.equal(resumed, false);
});

test('Ongoing condition states fire on the false to true edge; event states fire whenever the condition holds', () => {
    const edge = new ConditionState();
    assert.deepEqual([true, true, false, true].map(s => edge.update(s)), [true, false, false, true]);
    const simple = new SimpleConditionState();
    assert.deepEqual([true, true, false, true].map(s => simple.update(s)), [true, true, false, true]);
});

test('modlib keeps one state list per object and rule number', () => {
    const modlib = createModlib(new Scheduler());
    const a = {}, b = {};
    assert.equal(modlib.getPlayerCondition(a, 0), modlib.getPlayerCondition(a, 0));
    assert.notEqual(modlib.getPlayerCondition(a, 0), modlib.getPlayerCondition(a, 1));
    assert.notEqual(modlib.getPlayerCondition(a, 0), modlib.getPlayerCondition(b, 0));
    assert.equal(modlib.getGlobalCondition(3), modlib.getGlobalCondition(3));
});

test('modlib array helpers', () => {
    const modlib = createModlib(new Scheduler());
    const input = [3, 1, 2];
    assert.deepEqual(modlib.FilteredArray(input, n => n > 1), [3, 2]);
    assert.equal(modlib.IsTrueForAll(input, n => n > 0), true);
    assert.equal(modlib.IsTrueForAny(input, n => n > 2), true);
    assert.equal(modlib.IndexOfFirstTrue(input, n => n === 2), 2);
    assert.equal(modlib.IndexOfFirstTrue(input, n => n === 9), -1);
    assert.deepEqual(modlib.SortedArray(input, (a, b) => a - b), [1, 2, 3]);
    assert.deepEqual(input, [3, 1, 2], 'sorting copies');
    assert.equal(modlib.And(true, true, false), false);
    assert.equal(modlib.And(true, true, true), true);
});

test('WaitUntil returns when the condition holds or the delay is over', async () => {
    const scheduler = new Scheduler();
    const modlib = createModlib(scheduler);
    let done = 0;
    let flag = false;
    modlib.WaitUntil(10, () => flag).then(() => { done++; });
    await scheduler.advance(1);
    assert.equal(done, 0);
    flag = true;
    await scheduler.advance(0.2);
    assert.equal(done, 1);
    let timedOut = false;
    modlib.WaitUntil(1, () => false).then(() => { timedOut = true; });
    await scheduler.advance(1.2);
    assert.equal(timedOut, true);
});

test('variables: global, per-object, defaults and array elements', () => {
    const { api } = createCoreApi();
    const g = api.GlobalVariable(0);
    assert.equal(api.GetVariable(g), 0);
    api.SetVariable(g, api.CreateVector(1, 2, 3));
    assert.deepEqual(api.GetVariable(g), { x: 1, y: 2, z: 3 });
    const team = { id: 1 }, other = { id: 2 };
    api.SetVariable(api.ObjectVariable(team, 4), 'a');
    assert.equal(api.GetVariable(api.ObjectVariable(team, 4)), 'a');
    assert.equal(api.GetVariable(api.ObjectVariable(other, 4)), 0);
    const list = api.GlobalVariable(1);
    api.SetVariable(list, api.AppendToArray(api.AppendToArray(api.EmptyArray(), 'x'), 'y'));
    api.SetVariableAtIndex(list, 0, 'z');
    assert.deepEqual(api.GetVariable(list), ['z', 'y']);
    assert.throws(() => api.GetVariable(5), /Not a variable/);
});

test('math and comparison work on numbers and vectors', () => {
    const { api } = createCoreApi();
    const v = api.CreateVector;
    assert.deepEqual(api.Add(v(1, 2, 3), v(1, 1, 1)), v(2, 3, 4));
    assert.deepEqual(api.Multiply(v(1, 2, 3), 2), v(2, 4, 6));
    assert.equal(api.Add(1, 2), 3);
    assert.equal(api.Equals(v(1, 2, 3), v(1, 2, 3)), true);
    assert.equal(api.NotEqualTo(v(1, 2, 3), v(1, 2, 4)), true);
    assert.equal(api.DistanceBetween(v(0, 0, 0), v(3, 4, 0)), 5);
    assert.equal(api.Modulo(7, 2), 1);
    assert.equal(api.RoundToInteger(2.5), 3);
    assert.equal(api.Floor(2.9), 2);
});

test('messages substitute {} placeholders and string keys', () => {
    const { api, messageText } = createCoreApi({ strings: { hello: 'Hello {}' } });
    assert.equal(messageText(api.Message('{}: {}', 'Score', 5)), 'Score: 5');
    assert.equal(messageText(api.Message({ stringKey: 'hello' }, { name: 'Ann' })), 'Hello Ann');
    assert.throws(() => messageText({ stringKey: 'missing' }), /Missing string key/);
});

test('seeded random is repeatable', () => {
    const a = seededRandom(7), b = seededRandom(7);
    assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
    assert.notEqual(seededRandom(8)(), seededRandom(7)());
});

test('unsupported mod functions throw in strict mode and are recorded in probe mode; enum members are names', () => {
    const strict = new PortalHost();
    assert.equal(strict.mod.UIAnchor.TopLeft, 'TopLeft');
    assert.throws(() => strict.mod.NotImplementedYet(1), /Unsupported Portal API: mod.NotImplementedYet/);
    const probe = new PortalHost({ probe: true });
    assert.equal(probe.mod.NotImplementedYet(1), undefined);
    probe.mod.NotImplementedYet(2);
    assert.equal(probe.unsupported.get('NotImplementedYet').calls, 2);
});

test('host ticks Ongoing rules, tracks objects and records errors without stopping the clock', async () => {
    const host = new PortalHost();
    const seen = [];
    host.track('Player', () => [{ id: 1 }, { id: 2 }]);
    host.load(() => ({
        OngoingGlobal: () => { seen.push('global'); },
        OngoingPlayer: player => { if (player.id === 2) throw new Error('boom'); seen.push(`player ${player.id}`); },
    }));
    await host.advance(0.2, 0.1);
    assert.deepEqual(seen, ['global', 'player 1', 'global', 'player 1']);
    assert.equal(host.errors.length, 2);
    assert.equal(host.scheduler.now, 0.2);
});
