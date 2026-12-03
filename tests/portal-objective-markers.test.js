import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { WorldView } from '../src/portal/world-view.js';
import { MARKER_HEIGHT, MARKER_WIDTH, ObjectiveMarkers, clock } from '../src/portal/objective-markers.js';

const square = (x, z, r) => [{ x: x - r, y: 0, z: z - r }, { x: x + r, y: 0, z: z - r }, { x: x + r, y: 0, z: z + r }, { x: x - r, y: 0, z: z + r }];
const spatial = { Portal_Dynamic: [
    { type: 'SpawnPoint', id: 's', position: { x: 0, y: 0, z: 0 } },
    { type: 'HQ_PlayerSpawner', id: 'hq', ObjId: 1, position: { x: 0, y: 0, z: 0 }, InfantrySpawns: ['s'], linked: ['InfantrySpawns'] },
    { type: 'MCOM', id: 'm1', ObjId: 201, position: { x: 20, y: 0, z: 0 } },
    { type: 'MCOM', id: 'm2', ObjId: 202, position: { x: 400, y: 0, z: 0 } },
    { type: 'PolygonVolume', id: 'v', points: square(-300, 0, 8), height: 30 },
    { type: 'CapturePoint', id: 'cp', ObjId: 100, position: { x: -300, y: 0, z: 0 }, CaptureArea: 'v', linked: ['CaptureArea'] },
], Static: [] };

async function setup(team = 1) {
    const sim = new PortalSimulation({ spatial });
    sim.human = sim.addSoldier({ team, ai: false, name: 'You' });
    await sim.start();
    sim.human.position = { x: 0, y: 0, z: 0 };
    const view = new WorldView(sim, { width: 240, height: 135 });
    view.camera = { x: 0, z: 0 };
    return { sim, view, markers: new ObjectiveMarkers(sim) };
}
const bounds = surface => {
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let y = 0; y < surface.height; y++) for (let x = 0; x < surface.width; x++) if (surface.data[(y * surface.width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, y0, x1, y1 };
};

test('attackers are told to arm an MCOM, then to defend it; defenders the other way round', async () => {
    const { sim, markers } = await setup(1);
    const mcom = sim.world.all('MCOM')[0];
    assert.deepEqual(markers.objectives().filter(o => o.kind === 'mcom').map(o => `${o.letter} ${o.verb}`), ['A ARM', 'B ARM']);
    Object.assign(mcom, { state: 'armed', fuse: 24 });
    assert.equal(markers.objectives().find(o => o.id === mcom.id).verb, 'DEFEND');
    assert.equal(markers.objectives().find(o => o.id === mcom.id).fuse, 24);
    sim.human.team = sim.world.team(2);
    const defenders = markers.objectives().filter(o => o.kind === 'mcom');
    assert.equal(defenders.find(o => o.id === mcom.id).verb, 'DEFUSE');
    assert.equal(defenders.find(o => o.id !== mcom.id).verb, 'DEFEND');
    sim.dispose();
});

test('capture points are captured by the team that does not hold them and defended by the one that does; disabled and destroyed objectives are left out', async () => {
    const { sim, markers } = await setup(1);
    const point = sim.world.all('CapturePoint')[0];
    assert.equal(markers.objectives().find(o => o.kind === 'capture').verb, 'CAPTURE');
    sim.capture.setOwner(point, sim.world.team(1));
    assert.equal(markers.objectives().find(o => o.kind === 'capture').verb, 'DEFEND');
    sim.capture.setOwner(point, sim.world.team(2));
    assert.equal(markers.objectives().find(o => o.kind === 'capture').verb, 'CAPTURE');
    point.enabled = false;
    sim.world.all('MCOM')[1].state = 'destroyed';
    assert.deepEqual(markers.objectives().map(o => o.kind), ['mcom']);
    sim.dispose();
});

test('an objective in view gets a box over it; one out of view is pinned to the edge of the screen on its side', async () => {
    const { sim, view, markers } = await setup(1);
    sim.world.all('MCOM')[1].enabled = false;
    sim.world.all('CapturePoint')[0].enabled = false;
    markers.render(view); // only the MCOM 20 m to the right is enabled, and it is in view
    const near = bounds(markers.surface);
    assert.ok(near.x0 > MARKER_WIDTH / 2 && near.x1 < MARKER_WIDTH, `over the objective, right of centre (${near.x0}..${near.x1})`);
    assert.ok(near.y1 < MARKER_HEIGHT / 2, 'floating above it');
    sim.world.all('MCOM')[1].enabled = true;
    sim.world.all('MCOM')[0].enabled = false;
    markers.render(view); // the MCOM 400 m to the right is far out of view
    const far = bounds(markers.surface);
    assert.ok(far.x1 >= MARKER_WIDTH - 30 && far.x1 < MARKER_WIDTH, `pinned to the right edge (${far.x1})`);
    assert.ok(far.y0 > MARKER_HEIGHT / 2 - 30 && far.y1 < MARKER_HEIGHT / 2 + 30, 'level with it');
    sim.world.all('MCOM')[1].enabled = false;
    sim.world.all('CapturePoint')[0].enabled = true;
    markers.render(view); // the capture point 300 m to the left
    assert.ok(bounds(markers.surface).x0 <= 30, 'pinned to the left edge');
    sim.dispose();
});

test('nothing is drawn when no objective is enabled, and the fuse reads as minutes and seconds', async () => {
    const { sim, view, markers } = await setup(1);
    for (const mcom of sim.world.all('MCOM')) mcom.enabled = false;
    sim.world.all('CapturePoint')[0].enabled = false;
    markers.render(view);
    assert.equal(bounds(markers.surface).x1, -1);
    assert.equal(clock(24), '0:24');
    assert.equal(clock(95), '1:35');
    assert.equal(clock(-3), '0:00');
    sim.dispose();
});

test('an armed MCOM shows its fuse time once, large and red under its marker, in view or pinned to the edge', async () => {
    const { sim, view, markers } = await setup(1);
    const red = surface => { let n = 0; for (let i = 0; i < surface.data.length; i += 4) if (surface.data[i] === 255 && surface.data[i + 1] === 84 && surface.data[i + 2] === 72 && surface.data[i + 3]) n++; return n; };
    sim.time = 1; // not in the flashing half-second
    sim.world.all('CapturePoint')[0].enabled = false;
    for (const [index, where] of [[0, 'in view'], [1, 'out of view']]) {
        for (const mcom of sim.world.all('MCOM')) mcom.enabled = mcom === sim.world.all('MCOM')[index];
        markers.render(view);
        assert.equal(red(markers.surface), 0, `nothing red while the MCOM ${where} is unarmed`);
        Object.assign(sim.world.all('MCOM')[index], { state: 'armed', fuse: 24 });
        markers.render(view);
        const count = red(markers.surface);
        assert.ok(count > 60 && count < 400, `one large red clock for the MCOM ${where} (${count} pixels)`);
    }
    sim.dispose();
});

test('the distance is left off once you are close enough to arm an MCOM or inside a capture point', async () => {
    const { sim, markers } = await setup(1);
    const by = id => markers.objectives().find(o => o.id === id);
    sim.human.position = { x: 0, y: 0, z: 0 };
    assert.equal(by(201).inReach, false, 'an MCOM 20 m away is not in reach');
    sim.human.position = { x: 18, y: 0, z: 0 };
    assert.equal(by(201).inReach, true, 'within 4 m of the MCOM');
    sim.human.position = { x: -300, y: 0, z: 0 };
    assert.equal(by(100).inReach, true, 'inside the capture area');
    sim.human.position = { x: -330, y: 0, z: 0 };
    assert.equal(by(100).inReach, false, 'outside it');
    sim.human.alive = false;
    sim.human.position = { x: 18, y: 0, z: 0 };
    assert.equal(by(201).inReach, false, 'nothing is in reach of a dead soldier');
    sim.dispose();
});

test('the caption shows a distance while you are away and none once you are in reach', async () => {
    const { sim, view, markers } = await setup(1);
    sim.world.all('MCOM')[1].enabled = false;
    sim.world.all('CapturePoint')[0].enabled = false;
    const ink = () => { let n = 0; for (let i = 3; i < markers.surface.data.length; i += 4) if (markers.surface.data[i]) n++; return n; };
    markers.render(view);
    const away = ink();
    sim.human.position = { x: 18, y: 0, z: 0 };
    view.camera = { x: 18, z: 0 };
    markers.render(view);
    assert.ok(ink() < away, 'the distance text is gone');
    sim.dispose();
});
