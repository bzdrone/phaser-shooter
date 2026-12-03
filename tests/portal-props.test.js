import test from 'node:test';
import assert from 'node:assert/strict';
import { PropIndex, isPropType, propFootprints } from '../src/portal/props.js';
import { PortalSimulation } from '../src/portal/simulation.js';
import { glbSize, readPropSizes } from '../tools/model-sizes.mjs';

/** A minimal binary glTF: one mesh node with a POSITION box, optionally scaled. */
function glb(min, max, node = {}) {
    const json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, ...node }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ componentType: 5126, count: 8, type: 'VEC3', min, max }] });
    const padded = json + ' '.repeat((4 - (json.length % 4)) % 4);
    const buffer = Buffer.alloc(20 + padded.length);
    buffer.writeUInt32LE(0x46546c67, 0); buffer.writeUInt32LE(2, 4); buffer.writeUInt32LE(buffer.length, 8);
    buffer.writeUInt32LE(padded.length, 12); buffer.writeUInt32LE(0x4e4f534a, 16); buffer.write(padded, 20);
    return buffer;
}

test('a model size is read from the box around its positions, after the node transform', () => {
    assert.deepEqual(glbSize(glb([-1, 0, -2], [1, 3, 2])), { x: 2, y: 3, z: 4 });
    assert.deepEqual(glbSize(glb([-1, 0, -2], [1, 3, 2], { scale: [2, 1, 0.5] })), { x: 4, y: 3, z: 2 });
    assert.equal(glbSize(Buffer.from('not a model at all, just text')), null);
    const sizes = readPropSizes({ sdk: 'sdk', types: ['Wall', 'Missing', '../escape'], read: file => (file.includes('Wall.glb') ? glb([0, 0, 0], [1.234, 2, 3]) : null) });
    // A model whose origin is at a corner also says how far its middle is from the origin, so it is drawn where it really is.
    assert.deepEqual(sizes, { Wall: { x: 1.23, y: 2, z: 3, cx: 0.62, cz: 1.5 } });
    const centred = readPropSizes({ sdk: 'sdk', types: ['Wall'], read: () => glb([-1, 0, -2], [1, 3, 2]) });
    assert.deepEqual(centred, { Wall: { x: 2, y: 3, z: 4 } }, 'a centred model has no offset');
});

const wall = (name, x, z, extra = {}) => ({ type: name, spatialType: name, name, position: { x, y: 0, z }, right: { x: 1, y: 0, z: 0 }, front: { x: 0, y: 0, z: 1 }, ...extra });
const sizes = { Wall: { x: 4, y: 2, z: 1 }, Rug: { x: 4, y: 0.05, z: 4 }, Floor_Tile: { x: 4, y: 1, z: 4 }, Curb: { x: 4, y: 0.4, z: 1 }, Crate: { x: 1, y: 0.5, z: 1 } };

test('footprints are turned by the object, and flat things, floors and roads can be walked on', () => {
    const turned = propFootprints([wall('Wall', 10, 5, { right: { x: 0, y: 0, z: 1 }, front: { x: -1, y: 0, z: 0 } })], sizes)[0];
    assert.deepEqual(turned.corners.map(c => [Math.round(c.x * 100) / 100, Math.round(c.z * 100) / 100]), [[10.5, 3], [10.5, 7], [9.5, 7], [9.5, 3]]);
    const props = propFootprints([wall('Wall', 0, 0), wall('Rug', 0, 0), wall('Floor_Tile', 0, 0), wall('Curb', 0, 0), wall('Crate', 0, 0), wall('Unsized', 0, 0), wall('HQ_PlayerSpawner', 0, 0)], { ...sizes, HQ_PlayerSpawner: { x: 1, y: 1, z: 1 } });
    assert.deepEqual(props.map(p => [p.type, p.blocks]), [['Wall', true], ['Rug', false], ['Floor_Tile', false], ['Curb', true], ['Crate', true]]);
    assert.equal(isPropType('AI_Spawner') || isPropType('FX_Smoke') || isPropType('SFX_Beep_OneShot2D') || isPropType('VFX_Sparks'), false);
    assert.equal(isPropType('BarrierStoneBlock_01_C'), true);
});

test('soldiers cannot walk through a solid prop but slide along it, and one inside a prop is not trapped', () => {
    const index = new PropIndex(propFootprints([wall('Wall', 0, 0), wall('Rug', 20, 0)], sizes)); // wall: x -2..2, z -0.5..0.5
    assert.equal(index.blocked(0, 0), true);
    assert.equal(index.blocked(0, 0.8), true, 'the soldier has a radius');
    assert.equal(index.blocked(0, 1.2), false);
    assert.equal(index.blocked(20, 0), false, 'a rug is walkable');
    assert.deepEqual(index.move({ x: -5, z: 3 }, { x: -4, z: 3 }), { x: -4, z: 3 }, 'open ground');
    assert.deepEqual(index.move({ x: 0, z: 2 }, { x: 0, z: 0.5 }), { x: 0, z: 2 }, 'stopped at the wall');
    assert.deepEqual(index.move({ x: -1, z: 1.5 }, { x: 1, z: 0.5 }), { x: 1, z: 1.5 }, 'slides along it');
    assert.deepEqual(index.move({ x: 0, z: 0 }, { x: 0, z: 1 }), { x: 0, z: 1 }, 'a soldier inside may leave');
});

test('a tall prop stops a line of sight where it stands; low ones do not', () => {
    const index = new PropIndex(propFootprints([wall('Wall', 0, 0), wall('Crate', 10, 0)], sizes));
    assert.ok(Math.abs(index.firstCover({ x: 0, z: -10 }, { x: 0, z: 10 }) - 9.5) < 1e-9, 'stopped at the near face of the wall');
    assert.equal(index.clear({ x: 0, z: -10 }, { x: 0, z: -1 }), true, 'a target in front of the wall is visible');
    assert.equal(index.clear({ x: 10, z: -5 }, { x: 10, z: 5 }), true, 'a low crate is not cover');
    assert.equal(index.clear({ x: -10, z: 3 }, { x: 10, z: 3 }), true, 'a line that passes beside it is clear');
    assert.equal(index.clear({ x: 0, z: 0 }, { x: 0, z: 8 }), true, 'starting inside a prop is not stopped by it');
});

test('the simulation walks around props and enemies behind cover are not engaged', async () => {
    const sim = new PortalSimulation({ spatial: { Portal_Dynamic: [{ type: 'Wall', name: 'Wall', ObjId: 5, position: { x: 0, y: 0, z: 0 }, right: { x: 1, y: 0, z: 0 }, front: { x: 0, y: 0, z: 1 } }] },
        propSizes: { Wall: { x: 40, y: 2, z: 1 } } });
    sim.load(() => ({}));
    const a = sim.addSoldier({ team: 1 }), b = sim.addSoldier({ team: 2 });
    a.alive = b.alive = true;
    a.position = { x: 0, y: 0, z: -10 }; b.position = { x: 0, y: 0, z: 10 };
    assert.equal(sim.combat.nearestEnemy(a, 30), undefined, 'the wall is between them');
    b.position = { x: 30, y: 0, z: -10 };
    assert.equal(sim.combat.nearestEnemy(a, 40), b, 'clear line');
    a.behavior = { kind: 'moveTo', position: { x: 0, y: 0, z: 10 } };
    for (let i = 0; i < 50; i++) sim.moveSoldiers(0.1);
    assert.ok(a.position.z < -0.4, `stopped at the wall, at z ${a.position.z}`);
    sim.dispose();
});
