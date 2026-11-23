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

`src/core/controller.js` selectively adapts default directional movement and controlled-sprite bindings from `libs/game/controller.ts`. `src/core/info.js` adapts score and deadline-based countdown operations from `libs/game/info.ts`, without the upstream HUD implementation.

`src/core/image.js` is a local indexed-color storage implementation supporting the image semantics needed by this subset; no upstream native image implementation is copied. `src/phaser/renderer.js` is a local adapter using Phaser's public Graphics API.

## MakeCode Arcade — Chase the Pizza

- Upstream: https://github.com/microsoft/pxt-arcade
- Revision inspected: `0642e6159d3fdb652fb1465a0aff73c5b8188578`
- Sources: `docs/tutorials/chase-the-pizza.md` (final example, including smiley and pizza image literals), and `libs/device/pxt.json` (default palette).
- License: upstream root MIT license reviewed; the tutorial contains no separate license notice. Its Microsoft notice and terms are retained in `public/licenses/microsoft-MIT.txt`.

`src/examples/chase-the-pizza.js` ports the final tutorial's sprite art, default controller movement, overlap scoring, inclusive random positioning, and three-second countdown reset. The browser adds stay-in-screen behavior, WASD, an HTML HUD, and restart controls. It does not import the tutorial's optional external extension, screenshots, or other documentation assets. `src/main.js` uses the default Arcade palette.

## Browser dependencies

- Phaser: https://github.com/phaserjs/phaser — installed through npm; MIT notice in `public/licenses/phaser-MIT.txt`.
- EventEmitter3 (Phaser dependency): https://github.com/primus/eventemitter3 — MIT notice in `public/licenses/eventemitter3-MIT.txt`.

Exact installed versions and integrity hashes are locked in package-lock.json. Vite copies `public/licenses/` into the production build so these notices accompany browser delivery. Vite is a development/build dependency; it is not the game runtime.
