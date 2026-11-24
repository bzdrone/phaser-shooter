// Assembles an Arcade Shooter match: core runtime, tilemap, engine, `mod` layer and deathmatch.
import { ArcadeRuntime } from '../core/runtime.js';
import { TileMapData } from '../core/tilemap.js';
import { MAPS } from './maps.js';
import { Shooter, Mode } from './engine.js';
import { createMod } from './mod.js';
import { registerDeathmatch } from './deathmatch.js';

export { Mode, MAPS };

// One tile is 16 px and 4 m in Portal, so 4 px = 1 m. Arcade Shooter moves the human at 70 px/s (17.5 m/s),
// far faster than a Portal soldier; 24 px/s is about 6 m/s, an estimate of a Portal sprint, not a measurement.
export const PORTAL_HUMAN_SPEED = 24;

/**
 * @param {object} options
 * @param {string} [options.map] key of MAPS
 * @param {number} [options.viewWidth] camera view in Arcade pixels (Arcade uses 160)
 * @param {number} [options.viewHeight]
 * @param {number} [options.humanSpeed] human movement in px/s (default 24; Arcade Shooter uses 70)
 * @param {(modifiers, shooter) => void} [options.configure] runs before the match starts
 * @param {boolean} [options.start] start immediately (default true)
 */
export function createShooterGame({ map = 'trainingYard', viewWidth = 160, viewHeight = 120,
    mode = Mode.Deathmatch, humanSpeed = PORTAL_HUMAN_SPEED, configure, start = true } = {}) {
    const definition = MAPS[map];
    if (!definition) throw new RangeError(`Unknown map: ${map}`);
    const arcade = new ArcadeRuntime({ width: viewWidth, height: viewHeight });
    arcade.setTileMap(TileMapData.fromHex(definition.data, definition.walls));
    const shooter = new Shooter(arcade, { humanSpeed });
    const mod = createMod(shooter, arcade);
    registerDeathmatch(shooter, mod);
    shooter.setMode(mode);
    configure?.(shooter.modifiers, shooter, mod);
    if (start) shooter.startGame();
    return { arcade, shooter, mod };
}
