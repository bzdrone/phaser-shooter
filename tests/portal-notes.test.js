import test from 'node:test';
import assert from 'node:assert/strict';
import { hasNotes, scriptNotes } from '../src/portal/notes.js';
import { PortalSimulation } from '../src/portal/simulation.js';

test('notes list unsupported, ignored, tolerated and failed things, most frequent first', async () => {
    const sim = new PortalSimulation({ probe: true, spatial: { Portal_Dynamic: [], Static: [] } });
    sim.host.load(() => ({}));
    const { mod } = sim.host;
    for (let i = 0; i < 3; i++) mod.SomeFutureFunction(1);
    mod.AnotherOne();
    for (let i = 0; i < 2; i++) mod.PlayMusic('x');
    mod.EnableHQ(undefined, true);
    mod.EnableHQ(undefined, true);
    sim.host.errors.push(new Error('boom'), new Error('boom'), new Error('other'));
    const notes = scriptNotes(sim.host);
    assert.deepEqual(notes.unsupported, [{ text: 'mod.SomeFutureFunction', count: 3 }, { text: 'mod.AnotherOne', count: 1 }]);
    assert.deepEqual(notes.ignored, [{ text: 'mod.PlayMusic', count: 2 }]);
    assert.deepEqual(notes.warnings, [{ text: 'mod.EnableHQ: no such object, ignored', count: 2 }]);
    assert.deepEqual(notes.errors, [{ text: 'boom', count: 2 }, { text: 'other', count: 1 }]);
    assert.equal(hasNotes(notes), true);
    sim.dispose();
});

test('a script that touches nothing the simulator lacks has no notes', async () => {
    const sim = new PortalSimulation({ probe: true, spatial: { Portal_Dynamic: [], Static: [] } });
    sim.host.load(() => ({}));
    assert.equal(hasNotes(scriptNotes(sim.host)), false);
    sim.dispose();
});
