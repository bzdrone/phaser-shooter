import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpatialArena, ArenaPreview, ARENA_PALETTE } from '../src/portal/arena.js';
import { PortalPreview } from '../src/portal/preview.js';

function fixture() {
    const objects = [];
    for (let row = 0; row < 5; row++) for (let column = 0; column < 7; column++) {
        if (!row || row === 4 || !column || column === 6 || (column === 3 && row === 2))
            objects.push({ id: `ArcadeWall_${column}_${row}` });
    }
    for (let i = 0; i < 9; i++) objects.push({ id: `ArcadeCover_4_2_${i}` });
    for (const team of [1, 2]) {
        objects.push({ id: `HQ${team}`, type: 'HQ_PlayerSpawner', Team: `Team${team}`, InfantrySpawns: [`spawn${team}`] });
        objects.push({ id: `spawn${team}`, position: { x: team === 1 ? -8 : 8, z: 0 } });
    }
    return { Portal_Dynamic: objects };
}

test('spatial converter wall/cover ids reconstruct actual dimensions and team spawns', () => {
    const level = readSpatialArena(fixture());
    assert.deepEqual([level.width, level.height], [7, 5]);
    assert.equal(level.cells.filter(cell => cell.role === 'cover').length, 1, 'nine cover blocks become one tile');
    assert.deepEqual(level.spawns, { 1: [{ x: 24, y: 40 }], 2: [{ x: 88, y: 40 }] });
    assert.throws(() => readSpatialArena({ Portal_Dynamic: [] }), /No Arcade-converted/);
    assert.throws(() => readSpatialArena({ Portal_Dynamic: [{ id: 'ArcadeWall_50_0' }] }), /50×50/);
    const missingSpawn = fixture();
    missingSpawn.Portal_Dynamic = missingSpawn.Portal_Dynamic.filter(object => object.id !== 'spawn2');
    assert.throws(() => readSpatialArena(missingSpawn), /Invalid team spawn/);
});

test('arena renders at Arcade resolution, with independent Portal UI resolution', () => {
    const preview = new PortalPreview();
    preview.human = preview.newPlayer(preview.teams[1], false, 'Player');
    preview.newPlayer(preview.teams[2], true, 'Bot');
    const arena = new ArenaPreview(readSpatialArena(fixture()), preview);
    arena.step(0); arena.render();
    assert.deepEqual([arena.surface.width, arena.surface.height], [112, 80]);
    assert.deepEqual([preview.ui.surface.width, preview.ui.surface.height], [1920, 1080]);
    assert.deepEqual([arena.human.x, arena.human.y], [24, 40]);
    assert.equal(arena.actors.size, 2);
    assert.ok(arena.surface.data.some(value => value));
    assert.equal(arena.base.data[(1 * arena.surface.width + 1) * 4], ARENA_PALETTE[5] >> 16);
});

test('Arcade controller movement stops at walls/cover and freezes without moving the UI', () => {
    const preview = new PortalPreview();
    preview.human = preview.newPlayer(preview.teams[1], false, 'Player');
    const arena = new ArenaPreview(readSpatialArena(fixture()), preview);
    arena.step(100, { right: true });
    assert.equal(arena.human.x, 31, 'Arcade movement at 70 pixels/second');
    for (let i = 0; i < 20; i++) arena.step(100, { right: true });
    assert.ok(arena.human.x <= 44 && arena.human.x > 42, '8-pixel soldier stops within one substep of wall edge');
    const before = arena.human.x;
    arena.step(100, { left: true }, true);
    assert.equal(arena.human.x, before, 'paused');
    assert.equal(arena.canPlace(arena.human, 72, 40), false, 'cover also blocks');
    assert.equal(arena.canPlace(arena.human, -1, 40), false, 'world boundary');
    assert.equal(preview.ui.root.size.x, 1920);
    preview.human.alive = false;
    arena.step(0);
    assert.equal(arena.actors.size, 0);
    preview.human.alive = true;
    arena.step(0);
    assert.deepEqual([arena.human.x, arena.human.y], [24, 40], 'deployment returns to a team spawn');
});
