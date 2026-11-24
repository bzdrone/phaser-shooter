import test from 'node:test';
import assert from 'node:assert/strict';
import { ArcadeRuntime, SpriteFlag } from '../src/core/runtime.js';
import { ArcadeImage } from '../src/core/image.js';
import { TileMapData } from '../src/core/tilemap.js';
import { SceneRenderer } from '../src/core/scene-render.js';
import { MAPS, TILE } from '../src/shooter/maps.js';
import { createTileset } from '../src/shooter/tiles.js';

const yard = () => TileMapData.fromHex(MAPS.trainingYard.data, MAPS.trainingYard.walls);
const block = (size, color = 5) => { const image = new ArcadeImage(size, size); image.fill(color); return image; };

function world(width = 160, height = 120, map = yard()) {
    const arcade = new ArcadeRuntime({ width, height });
    arcade.setTileMap(map);
    return arcade;
}

test('Arcade tilemap data loads with its wall layer, column-major tile queries and spawns', () => {
    const map = yard();
    assert.deepEqual([map.width, map.height], [10, 7]);
    assert.equal(map.isWall(0, 0), true);
    assert.equal(map.isWall(1, 1), false);
    assert.equal(map.isWall(3, 2), true, 'cover tiles are in the wall layer');
    const arcade = world();
    assert.equal(arcade.tileMap.isObstacle(-1, 3), true, 'outside the map is an obstacle');
    assert.deepEqual(arcade.tileMap.getTilesByType(TILE.BlueSpawn).map(l => [l.column, l.row]), [[1, 2], [1, 4]]);
    assert.deepEqual(arcade.tileMap.getTilesByType(TILE.RedSpawn).map(l => [l.column, l.row]), [[8, 2], [8, 4]]);
    const compound = TileMapData.fromHex(MAPS.combatCompound.data, MAPS.combatCompound.walls);
    assert.deepEqual([compound.width, compound.height], [25, 19]);
    assert.throws(() => TileMapData.fromHex('0a000700', MAPS.trainingYard.walls), /declared size/);
});

test('a moving sprite stops flush against a wall and loses that velocity', () => {
    const arcade = world();
    const sprite = arcade.sprites.create(block(8), arcade.SpriteKind.Player);
    sprite.setPosition(40, 24);
    sprite.setVelocity(70, 0);
    for (let i = 0; i < 120; i++) arcade.step(16);
    // Right wall column 9 begins at x = 144, so the 8-pixel sprite's left edge stops at 136.
    assert.equal(sprite.left, 136);
    assert.equal(sprite.vx, 0);
    assert.equal(sprite.top, 20, 'the other axis is untouched');
    sprite.setVelocity(0, 70);
    for (let i = 0; i < 80; i++) arcade.step(16);
    assert.equal(sprite.bottom, 96, 'stops against the bottom wall row at y = 96');
});

test('cover blocks movement from the side and sliding along a wall still works', () => {
    const arcade = world();
    const sprite = arcade.sprites.create(block(8), arcade.SpriteKind.Player);
    sprite.setPosition(24, 40); // row 2, beside the cover at column 3 (x 48..64)
    sprite.setVelocity(70, 0);
    for (let i = 0; i < 60; i++) arcade.step(16);
    assert.equal(sprite.right, 48);
    sprite.setVelocity(70, 40);
    for (let i = 0; i < 10; i++) arcade.step(16);
    assert.ok(sprite.top > 36, 'continues along the blocked axis');
    assert.equal(sprite.right, 48);
});

test('DestroyOnWall removes projectiles, and ghost or clipping sprites pass through walls', () => {
    const arcade = world();
    const shot = arcade.sprites.createProjectileFromSprite(block(2), Object.assign(arcade.sprites.create(block(8), 7), {}), 100, 0);
    shot.setPosition(130, 24);
    shot.setFlag(SpriteFlag.DestroyOnWall, true);
    shot.setFlag(SpriteFlag.AutoDestroy, false);
    for (let i = 0; i < 30; i++) arcade.step(16);
    assert.equal(shot.destroyed, true);

    const ghost = arcade.sprites.create(block(8), arcade.SpriteKind.Player);
    ghost.setPosition(130, 24);
    ghost.setFlag(SpriteFlag.GhostThroughWalls, true);
    ghost.setVelocity(100, 0);
    for (let i = 0; i < 20; i++) arcade.step(16);
    assert.ok(ghost.x > 150, 'ghost passed through the boundary wall');

    const stuck = arcade.sprites.create(block(8), arcade.SpriteKind.Player);
    stuck.setPosition(8, 8); // placed inside the border wall: allowed to leave freely
    assert.equal(stuck.isFlagSet(SpriteFlag.IsClipping), true);
    stuck.setVelocity(40, 40);
    for (let i = 0; i < 40; i++) arcade.step(16);
    assert.equal(stuck.isFlagSet(SpriteFlag.IsClipping), false, 'flag clears once clear of walls');
});

test('the camera follows a sprite, clamps to the tilemap and keeps the gameplay view size', () => {
    const compound = TileMapData.fromHex(MAPS.combatCompound.data, MAPS.combatCompound.walls);
    const arcade = world(160, 120, compound);
    const sprite = arcade.sprites.create(block(8), arcade.SpriteKind.Player);
    sprite.setPosition(24, 24);
    arcade.camera.follow(sprite);
    assert.deepEqual([arcade.camera.offsetX, arcade.camera.offsetY], [0, 0], 'clamped at the top-left');
    sprite.setPosition(200, 150);
    arcade.camera.update();
    assert.deepEqual([arcade.camera.offsetX, arcade.camera.offsetY], [120, 90]);
    sprite.setPosition(390, 300);
    arcade.camera.update();
    assert.deepEqual([arcade.camera.offsetX, arcade.camera.offsetY], [240, 184], 'clamped at the bottom-right (400-160, 304-120)');
    assert.deepEqual([arcade.width, arcade.height], [160, 120]);
});

test('scene rendering draws tiles, sprites and renderables relative to the camera', () => {
    const arcade = world();
    arcade.backgroundColor = 15;
    const sprite = arcade.sprites.create(block(4, 7), arcade.SpriteKind.Player);
    sprite.setPosition(80, 24);
    arcade.createRenderable(10, target => target.fillRect(0, 0, 2, 2, 3));
    const renderer = new SceneRenderer(arcade, createTileset());
    const screen = renderer.render();
    assert.equal(screen.getPixel(0, 0), 3, 'renderable draws last');
    assert.equal(screen.getPixel(80, 24), 7, 'sprite pixel');
    assert.notEqual(screen.getPixel(40, 100), 15, 'floor tile drawn over the background');
    assert.equal(screen.getPixel(159, 119), 15, 'area outside the 10x7 map keeps the background color');
});
