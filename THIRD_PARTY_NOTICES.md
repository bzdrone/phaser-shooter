# Third-party notices

## Microsoft MakeCode common packages

- Upstream: https://github.com/microsoft/pxt-common-packages
- Revision inspected: `45ada3b7a33fba7ab1949b753a0aec57588fcc12`
- License: MIT; upstream root LICENSE reviewed. Required notice and terms are retained in `public/licenses/microsoft-MIT.txt`.

`src/core/runtime.js` adapts the following game-library behavior into standalone JavaScript:

- `libs/game/spritekind.ts`: built-in kind values and custom kind allocation.
- `libs/game/sprites.ts`: creation, kind queries, projectile-from-sprite placement, auto-destroy flag, and supported flag values.
- `libs/game/spriteevents.ts`: kind-filtered lifecycle and ordered overlap-handler registration.
- `libs/game/sprite.ts`: centered initial placement, center-based coordinates, velocity, lifespan, and nontransparent-pixel overlap semantics.
- `libs/game/physics.ts`: 100 ms movement cap, default 500 px/s per-axis speed limit, averaged old/new velocity integration, and subdivided movement before overlap dispatch.

These are selective adaptations, not unmodified upstream files. PXT globals, fibers, fixed-point arithmetic, spatial indexing, tile collisions, and scaled/rotated hitboxes are not ported. The substep scheduler and synchronous event dispatch are simplified local implementations, not claims of exact upstream equivalence.

`src/core/info-hud.js` adapts the score and countdown that MakeCode draws on the game screen from `libs/game/info.ts` (`drawScore`, `drawTimer`, `formatDecimal` and the default HUD colours: white box, pink border and text; score top right, countdown top centre, flashing under ten seconds), and `src/core/font5.js` holds the ASCII subset (U+0020–U+007E) of `image.font5` from `libs/screen/text.ts` (which cites the micro:bit font as its source), with the original MIT notice retained. Lives, multiplayer banners, the game-over screen and high scores are not ported. `src/core/info.js` also tracks whether a score has been set, as MakeCode shows no score until then. All at the same revision as above.

`src/core/game-over.js` and `src/core/game-over-art.js` adapt MakeCode's game over screen for a single-player game: from `libs/game/game.ts` (`_gameOverImpl`: the final frame becomes the background, the lose effect runs on it, the dialog appears after 400 ms and the cursor 500 ms later, then any button restarts; the default messages), `libs/game/textDialogs.ts` (`BaseDialog` with the 3×3 splash frame, `GameOverDialog` layout, the best-score logic, and the image art for the cursor, the small and large trophies and the sleepy icon, copied as image text), `libs/game/effects.ts` (`melt`, and `startScreenEffect`'s 15 repeats 125 ms apart) and `libs/game/mathUtil.ts` (`FastRandom`), at the same revision. The win effect (confetti), all sound, multiplayer scores and trophies, winner overrides, high-score saving, custom messages and effects, and custom dialog frames are not ported.

`src/core/controller.js` selectively adapts default directional movement and controlled-sprite bindings from `libs/game/controller.ts`. `src/core/info.js` adapts score and deadline-based countdown operations from `libs/game/info.ts`, without the upstream HUD implementation.

`src/core/image.js` is a local indexed-color storage implementation supporting the image semantics needed by this subset; it now exposes the shared drawing operations below. `src/phaser/renderer.js` is a local adapter using Phaser's public Graphics API.

`src/core/drawing.js` also adapts line clipping and rasterization and filled circles from `libs/screen/image.cpp`, and rectangle outlines and circle outlines from `libs/screen/image.ts`. For these shapes the inspected source was the MIT-licensed `pxt-common-packages` npm package version `14.2.1`; its package version, rather than a Git revision, identifies the inspected copy. Line clipping follows the native implementation, whose bottom-edge clipping differs from the simulator source. Runtime parity is not established.

`src/core/drawing.js` selectively adapts clipped rectangle and transparent-image semantics from `libs/screen/image.cpp` (`fillRect`, `drawTransparentImage`) and column-major glyph drawing, control-character handling, and newline advancement from `libs/screen/text.ts` (`helpers.imagePrint`). Storage, clipping loops, and fractional-size rasterization are local JavaScript adaptations, not native-image or fixed-point parity. `src/core/font8.js` contains only the ASCII glyph subset (U+0020–U+007E) of that file's Microsoft `image.font8`, with the original MIT notice retained. It does not include `font5`, `font12`, Source Han Sans assets, or Portal fonts. Unknown characters use the question-mark glyph rather than Arcade's blank fallback.

`src/core/rgba-image.js` is a local RGB/alpha extension of that same drawing contract, sharing the ported primitives and font. `src/phaser/surface-renderer.js` uses Phaser only for canvas-texture upload/presentation; no Phaser text or widget drawing is used in the Arcade-derived Portal UI surface. The separate, optional Phaser UI renderer (`src/phaser/ui-phaser.js`) draws the same widgets with Phaser Graphics and Text using system fonts; it bundles no fonts or artwork.

The Portal widget API adapter and event harness are local implementations written for interoperability with the Portal scripting API's names and shapes, informed by the layout observations in PLAN.md. No SDK implementation, proprietary UI art, fonts, or game assets are bundled.

`src/core/tilemap.js`, `src/core/camera.js` and the wall-collision step in `src/core/runtime.js` adapt `libs/game/tilemap.ts` (data layout, wall layer, outside-map obstacles, column-major tile lookup, camera clamping), `libs/game/camera.ts` (follow and clamp; no shake) and `libs/game/physics.ts` `tilemapCollisions` (flush stop, `DestroyOnWall`, `BounceOnWall`, clipping flag, `GhostThroughWalls`) at the same revision. Positions are floating point rather than Fx8. Obstacle registration, tile-overlap events, hit-wall events and `canResolveClipping` are not ported, and small explicit moves are not pushed out of walls. `src/core/scene-render.js` follows the scene draw order and `TileMap.draw` loop, drawing into an indexed `ArcadeImage`.

## Arcade Shooter (own project, MIT) — deathmatch port

- Source: the `arcade-shooter` project (https://github.com/bzdrone/arcade-shooter; same author, MIT `LICENSE`); files `shooter.ts`, `pathing.ts`, `messages.ts`, `modifiers.ts`, `weapons.ts`, `mod.ts`, `deathmatch.ts` and `tilemap.g.ts`. Its working tree had uncommitted changes when inspected, so no commit hash is recorded.
- `src/shooter/` ports that behavior to JavaScript on this repository's core: the engine, bot pathing, weapon categories, modifiers, message queues, the Portal-named `mod` layer and deathmatch rules. `src/shooter/maps.js` copies the two tilemaps' data (training yard and combat compound) verbatim; their tile art is not copied. `src/shooter/tiles.js` is locally drawn placeholder art. The HUD (`src/shooter/hud.js`) is a local Portal UI implementation, not the original framebuffer HUD. Gun game, blocks, `mod.Wait`, the PNG-delivery path and the Portal converter are not ported.

## MakeCode Arcade — Chase the Pizza

- Upstream: https://github.com/microsoft/pxt-arcade
- Revision inspected: `0642e6159d3fdb652fb1465a0aff73c5b8188578`
- Sources: `docs/tutorials/chase-the-pizza.md` (final example, including smiley and pizza image literals), and `libs/device/pxt.json` (default palette).
- License: upstream root MIT license reviewed; the tutorial contains no separate license notice. Its Microsoft notice and terms are retained in `public/licenses/microsoft-MIT.txt`.

`src/examples/chase-the-pizza.js` ports the final tutorial's sprite art, default controller movement, overlap scoring, inclusive random positioning, and three-second countdown reset. The browser adds stay-in-screen behavior, WASD, and restart controls. It does not import the tutorial's optional external extension, screenshots, or other documentation assets. `src/main.js` uses the default Arcade palette.

## The Portal SDK

No Portal SDK code, scenes, maps or tools are included in this repository. `tools/sdk-convert.mjs` runs the scene converter from the creator's own SDK installation, found through `--sdk`, `PORTAL_SDK`, or by looking for a `PortalSDK*` folder at a drive root, in the home folder and in Documents (Windows only), using the SDK's bundled Python; the result is read as data. The SDK's license terms apply to that use and are the creator's to review.

## Browser dependencies

- Phaser: https://github.com/phaserjs/phaser — installed through npm; MIT notice in `public/licenses/phaser-MIT.txt`.
- EventEmitter3 (Phaser dependency): https://github.com/primus/eventemitter3 — MIT notice in `public/licenses/eventemitter3-MIT.txt`.

Exact installed versions and integrity hashes are locked in package-lock.json. Vite copies `public/licenses/` into the production build so these notices accompany browser delivery. Vite is a development/build dependency; it is not the game runtime.
