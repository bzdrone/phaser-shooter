# Core design

## Architecture

The lowest layer is a selective port of MakeCode Arcade functionality, independent of Phaser and the DOM. Shooter rules and creator customization will build on it. Phaser supplies presentation and, later, input integration; do not run a second Phaser physics simulation over these sprites.

Use plain ES modules for the dependency-free foundation. This lets Node's built-in test runner exercise the simulation without a browser or a transpiler. It does not prescribe the eventual creator-facing authoring language.

- `src/core/image.js`: indexed-color pixel storage with transparent index 0.
- `src/core/runtime.js`: isolated scene state, kinds, sprites, lifecycle, movement, overlaps, and updates.
- `src/core/controller.js`: directional button state and controlled-sprite velocity.
- `src/core/info.js`: score and deadline-based countdown state.
- `src/phaser/renderer.js`: presentation-only adapter receiving a Phaser Scene and palette.
- `src/examples/chase-the-pizza.js`: selective port of the MakeCode tutorial, including sprite art.
- `src/main.js`: Phaser browser host, keyboard bridge, HUD, and restart lifecycle. Vite supplies development serving and production bundling.

Keep upstream provenance in THIRD_PARTY_NOTICES.md. Preserve the MIT notice when adapting upstream code. Distinguish source-derived expected behavior from runtime comparisons against Arcade.

## Simulation contract

The host calls `step(deltaMs)` once per frame. The runtime applies controller input, snapshots sprites and overlap registrations, advances movement, dispatches overlaps, expires sprites, invokes update handlers, then checks countdown expiry. Default countdown expiry freezes subsequent frames; a registered countdown-end handler overrides this behavior. Sprites created during those callbacks can be queried immediately but do not move until the next frame. Destruction immediately removes a sprite from queries and prevents later overlap callbacks involving it.

Physics uses at most 100 ms of each frame, clamps velocity per axis to 500 px/s, and integrates acceleration using the average of old and new velocity. Movement is subdivided into steps no larger than two pixels per axis. Each overlapping sprite pair dispatches at most once per frame, in registered kind order. Timers consume the original elapsed time, not the physics-clamped interval.

Overlap callbacks are synchronous. Movement is calculated at frame start: changing velocity inside an overlap callback takes effect on the next frame. Destroying a projectile takes effect immediately. This differs from Arcade's fiber-based handlers and in-frame velocity adjustment.

## Next work

- Port tilemap storage and wall collision semantics for a small navigable arena.
- Expand controller support beyond directional state as shooter mechanics need it; keep browser input separate from simulation.
- Improve browser presentation and pixel-perfect integer scaling; the responsive viewport currently uses Phaser FIT scaling.
- Compare representative movement, overlap, projectile, and lifecycle scenarios in the actual Arcade simulator before claiming behavioral parity.
- Build one playable firing mechanic above the core, then grow the shooter rules.

## Deliberate limits

No PXT compiler or Blocks, fixed-point precision parity, PXT image-literal syntax, friction, tilemaps, wall collisions, camera scrolling, scaling/rotation, sprite following, effects, audio, scene stack, fibers, or update intervals yet. Image text is parsed explicitly rather than through PXT tagged literals. The game-over display is an HTML status, not Arcade's game-over UI. Projectiles only support creation from another sprite; destroy-on-wall requires the future wall implementation. Pixel overlaps use floored top-left coordinates. The simplified substep algorithm is not swept collision detection and does not guarantee every grazing or very small fast-moving collision is detected. All-pairs overlap checking and per-pixel Graphics drawing prioritize clarity over scale.
