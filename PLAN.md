# Core design

## Architecture

The lowest layer is a selective port of MakeCode Arcade functionality, independent of Phaser and the DOM. Shooter rules and creator customization will build on it. This includes the underlying UI drawing: port and extend Arcade/PXT image drawing, shapes, text, and compositing wherever practical, then implement Portal widget layout and behavior above that foundation. Phaser supplies final presentation and browser input integration; do not run a second Phaser physics simulation over these sprites.

Use plain ES modules for the dependency-free foundation. This lets Node's built-in test runner exercise the simulation without a browser or a transpiler. It does not prescribe the eventual creator-facing authoring language.

- `src/core/image.js`: indexed-color pixel storage with transparent index 0.
- `src/core/runtime.js`: isolated scene state, kinds, sprites, lifecycle, movement, overlaps, and updates.
- `src/core/controller.js`: directional button state and controlled-sprite velocity.
- `src/core/info.js`: score and deadline-based countdown state.
- `src/core/tilemap.js`, `camera.js`, `scene-render.js`: Arcade tilemap data and wall layer, camera follow/clamp, and an indexed scene composer (tiles, sprites, renderables). Wall collision lives in `runtime.js`.
- `src/shooter/`: the Arcade Shooter port. `engine.js` (matches, soldiers, combat, bots), `pathing.js`, `weapons.js`, `modifiers.js`, `messages.js`, `mod.js` (Portal-named API), `deathmatch.js`, `maps.js`, `tiles.js` (placeholder art), `hud.js` (Portal UI widgets) and `index.js` (assembly). `src/shooter-main.js` and `shooter.html` are the browser host: a 160×120 Arcade gameplay view scaled 9× beside a separate 1920×1080 Portal UI surface.
- `src/phaser/renderer.js`: presentation-only adapter receiving a Phaser Scene and palette.
- `src/examples/chase-the-pizza.js`: selective port of the MakeCode tutorial, including sprite art.
- `src/main.js`: pizza browser host, keyboard bridge, HUD, and restart lifecycle. Vite supplies development serving and production bundling.
- `src/core/drawing.js`, `font8.js`, `rgba-image.js`: Arcade-derived clipped drawing and bitmap text shared by indexed gameplay images and the high-resolution RGB/alpha UI surface.
- `src/portal/ui.js`: dependency-free Portal widget hierarchy, layout, styles, and software rasterization.
- `src/portal/arena.js`: converter-specific spatial-to-tile reader and top-down arena exploration. An Arcade image and sprites render walls, cover, spawns, and soldiers on an independent world surface. The local substep/AABB collision adapter treats wall and cover tiles as solid; it is not a general PXT tilemap or Portal physics port. Bots are stationary markers linked to the mod's actual simulated deployment/death events.
- `src/portal/preview.js`: deterministic player/event/time harness for a prepared mod; simulated bot seats, health/loadout state, messages, scores, and match end, not combat or navigation.
- `src/portal/scheduler.js`, `modlib.js`, `core-api.js`, `host.js`: the rules runtime, independent of Phaser. A virtual-time scheduler (`mod.Wait`), the `modlib` helpers and condition states, the object-independent `mod` API (variables, arrays, math, vectors, messages), and a host that loads a prepared script, ticks its Ongoing rules and dispatches events. Strict mode throws on an unimplemented `mod` function; probe mode records it.
- `src/portal/world-view.js`, `hud.js`, `map-view.js`, `src/conquest-main.js`, `conquest.html`: the views of a simulated experience and the development-only page that hosts them. `WorldView` is the gameplay view: a camera following the controlled soldier over the combat area's floor, drawn at Arcade resolution (4 px per metre) with the deathmatch's soldier sprites (`createSoldierImage` in `engine.js`), floor tile and palette (`src/core/palette.js`), and scaled by a whole factor (12, 10, 8 or 6) to the 1920×1080 UI reference so Portal UI at native resolution lines up with it. `MapView` is the whole-map overview. `ConquestHud` builds the stand-in for the native Conquest HUD (tickets, health) from ordinary Portal UI widgets. `debug.js` holds the debug actions (teleport targets sorted by distance, teleport, respawn, heal) as plain logic; the page's HTML Debug panel only renders and calls them. They are developer conveniences, not Portal behaviour. The page has WASD, fire, zoom, overview, pause and time scaling. `tools/render-portal-map.mjs` renders the same view to a PNG headlessly. `tools/prepare-portal.mjs --map` keeps a full experience map and writes `local/portal-preview/conquest.js`, separate from the arena preview's `mod.js`.
- `src/portal/world.js`, `capture.js`, `api.js`, `simulation.js`: the Portal object model built from a spatial file (teams, soldiers, capture points, HQs, spawners, sectors, ...), capture point rules, the object-aware `mod` API, and `PortalSimulation`, which ties these to the Portal UI layer and moves scripted soldiers. `tools/probe-portal.mjs` runs a script headlessly and reports what it still needs.
- `tools/prepare-portal.mjs`: explicit trusted TypeScript-to-JavaScript preparation into ignored local storage using Node's built-in transformer.
- `src/portal-main.js`, `portal.html`: development-only 1920×1080 preview host and external event controls. `src/phaser/surface-renderer.js` only uploads the Arcade-composited pixels. Vite exposes the prepared module through one development endpoint, excludes local files from its watcher, and denies direct local-file serving.

Keep upstream provenance in THIRD_PARTY_NOTICES.md. Preserve the MIT notice when adapting upstream code. Distinguish source-derived expected behavior from runtime comparisons against Arcade.

## Superset and Portal UI target

The product target is a functional superset of Arcade Shooter: retain its gameplay and creator-facing functionality, then extend it. Current implementation is the simulation/drawing foundation, pizza compatibility example, and a focused Portal mod UI/event preview, not that completed superset.

Real Battlefield 6 Portal UI support is the highest-priority extension. Do not constrain its widget layout or text to a 160×120 framebuffer. Maintain separate coordinate spaces:

1. **Gameplay/world**: Arcade-derived simulation units and camera, preserving gameplay speeds and collision behavior.
2. **UI reference viewport**: Portal-style widget coordinates, hierarchy, anchors, sizes, and text; independent of sprite resolution.
3. **Browser display**: scale and letterbox the reference viewport without changing the simulation or silently distorting UI proportions. Pointer input must be mapped back into reference coordinates.

The pizza example stays 160×120 as a compatibility fixture. Use **1920×1080 (16:9)** as the working reference viewport for the future shooter/Portal UI host, scaled uniformly to fit the browser. This is a project baseline for developing SDK-style layouts, not a claim that Portal's root has been measured at that size. Do not equate physical monitor resolution with Portal UI units. Use the SDK sample experiences as the practical implementation reference; do not block initial UI work on exhaustive in-game measurement.

### SDK sample layout evidence

Inspected the separately supplied SDK 2.1.2.0 examples under `unsupported/`:

- **BombSquad**, `BombSquad.ts`, round indicator: a 150×60 container at TopCenter with offset (0, 30); nested timer and scores use text size 24, with independent widget anchors and text anchors. The version label is 180×40 at TopRight with text size 18.
- **Vertigo**, `Vertigo.ts`, lobby UI: a 700×300 TopCenter panel at offset (0, 100), inset background, BottomCenter divider, two title labels at text size 72, and a BottomCenter status label at size 36. These dimensions alone rule out a 160×120 UI coordinate space.
- **Skirmish**, `Skirmish.ts`, buy menu: zero-sized Center root groups, explicit reparenting, nested category visibility, Center-relative offsets (including negative offsets), independent text alignment, depth, background fill/alpha, and interactive buttons.
- **modlib**, `code/modlib/index.ts`, custom notifications: TopRight header at offset (50, 250 + slot spacing), size 250×60, text size 30; subtext uses 125×40 and size 20. Positive edge offsets should not simply be interpreted as top-left browser coordinates.

### Drawing foundation

Portal-style widgets must use the Arcade-derived drawing foundation wherever practical, not form a parallel Phaser-native or DOM UI system. Port suitable MIT-licensed Arcade/PXT image primitives and text rendering before independently reimplementing them. Support high-resolution UI drawing surfaces independently of the low-resolution gameplay surface; Arcade-derived does not mean limited to 160×120 or enlarged bitmap text.

Keep widget layout separate from drawing commands so parent-relative anchors, text alignment, visibility, and depth can be tested without a Phaser Scene. Extend the drawing backend for Portal needs such as RGB colors, alpha, and readable high-resolution text as required, preserving the Arcade-compatible indexed-color path. Decide font sources and rendering details during that implementation, with license review. Use Phaser-only facilities where the Arcade-derived layer cannot reasonably provide a capability, and record why; final texture upload/presentation is a natural Phaser responsibility.

The current pizza host's HTML HUD and direct Phaser Graphics pixel adapter are starter presentation, not the target architecture for Portal UI. The outer web page and development controls may remain HTML.

The focused widget subset now implements containers/text, parent-relative layout, the nine anchors, separate text alignment, visibility inheritance, depth, RGB/alpha, and text updates. The converted deathmatch mod creates its own score panel through this API, and injected elimination events run its actual rules. No shooter gameplay is implied. Next exercise larger sample-derived lobby/timer layouts, then add buttons and interaction for the buy-menu path. Preserve native-sized UI units and readable text rather than drawing the UI into an enlarged Arcade framebuffer. Treat blur, exact font metrics, aspect-ratio behavior, and asset styling as approximations until exercised; no proprietary fonts or artwork are required.

The samples establish the intended widget model and useful dimensions. They do not explicitly declare a root resolution. Check any concrete anchor/scaling discrepancy when it blocks a sample layout, rather than requiring a complete Portal rendering specification up front.

Reference source: the official separately supplied Portal SDK, `code/types/mod/index.d.ts`; do not vendor SDK code, fonts, UI artwork, or game assets without license review. Matching supported UI behavior is distinct from reproducing proprietary visual assets or claiming exact Portal rendering.

## Simulation contract

The host calls `step(deltaMs)` once per frame. The runtime applies controller input, snapshots sprites and overlap registrations, advances movement, dispatches overlaps, expires sprites, invokes update handlers, then checks countdown expiry. Default countdown expiry freezes subsequent frames; a registered countdown-end handler overrides this behavior. Sprites created during those callbacks can be queried immediately but do not move until the next frame. Destruction immediately removes a sprite from queries and prevents later overlap callbacks involving it.

Physics uses at most 100 ms of each frame, clamps velocity per axis to 500 px/s, and integrates acceleration using the average of old and new velocity. Movement is subdivided into steps no larger than two pixels per axis. Each overlapping sprite pair dispatches at most once per frame, in registered kind order. Timers consume the original elapsed time, not the physics-clamped interval.

Overlap callbacks are synchronous. Movement is calculated at frame start: changing velocity inside an overlap callback takes effect on the next frame. Destroying a projectile takes effect immediately. This differs from Arcade's fiber-based handlers and in-frame velocity adjustment.

## Next work

- Port gun game (weapon ladder and the `eventWeapon` kill parameter) onto the existing engine, then the remaining creator surface.
- Compare the deathmatch against the real Arcade simulator (movement speed, shot range, bot behavior, kill pacing) before claiming parity; the sibling project's simulator tests are natural fixtures.
- Decide on tile art, and add a Portal-spatial-to-tilemap path so converted maps run in the shooter, retiring the preview's ad-hoc arena collision.
- Provide an async scheduling equivalent so `mod.Wait` works.

- Extend the initial Arcade-derived drawing/Portal widget layer with sample-derived lobby and timer fixtures, then interactive buttons. Keep the pizza compatibility view available. Compare the existing deathmatch panel against its real Portal screenshot; current 1920×1080 coordinates, inward edge offsets, bitmap font metrics, flat blur approximation, and uniform scaling are working conventions, not measured Portal parity.
- Track Arcade Shooter gameplay/API coverage as its functionality is ported; preserve the existing surface while adding extensions.
- Extend the converter-specific arena explorer toward a general Arcade-derived tilemap/collision implementation, then add shooting and bot navigation so eliminations can come from gameplay rather than external event controls.
- Expand controller support beyond directional state as shooter mechanics need it; keep browser input separate from simulation.
- Improve pixel-art gameplay scaling independently of high-resolution UI text/layout; the pizza viewport currently uses Phaser FIT scaling.
- Compare representative movement, overlap, projectile, and lifecycle scenarios in the actual Arcade simulator before claiming behavioral parity.
- Build one playable firing mechanic above the core, then grow the shooter rules.

## Portal rules runtime: behaviour and assumptions

Behaviour was taken from how the working Conquest, Breakthrough and Rush experiences use their rules (they ran as blocks in the real game), not from measurement here:

- **Ongoing rules are edge triggered** (they fire when their condition becomes true, per object); **event rules are not** (they run on every event whose conditions hold).
- **Ongoing rules tick once before `OnGameModeStarted`**: those experiences initialise the variables that `OnGameModeStarted` reads in an Ongoing rule.
- Rules continue after `mod.Wait` on the simulated clock; a call to another subroutine is not awaited by its caller.

Estimates, not measurements: default capture and neutralization time (10 s) and maximum capture multiplier (1); walk, run and sprint speeds for scripted soldiers (2.5, 5 and 7 m/s); a variable that was never set reads as 0; soldiers walk straight lines with no terrain collision, only a 0.8 m separation from each other; a `battlefield` AI order walks to the nearest objective the team does not fully hold (the real target choice is unknown); soldiers face their movement or the enemy they shoot, and report their velocity; `AllPlayers` includes soldiers that are not deployed. Keep these distinct from observed behaviour.

## Combat in the Portal simulation: a stand-in

`src/portal/combat.js` is deliberately simple: hitscan at the nearest enemy in range, a fire interval, and a hit chance that falls with distance. Its numbers (60 m range, 25 damage, 0.35 s interval, 60% accuracy at point blank) are estimates. AI soldiers stop to fight an enemy within 45 m; the controlled soldier fires on request with auto-aim, or along its facing (hitting what is within 1 m of the line) when no enemy is in range. A dead soldier redeploys after five seconds at a spawn point of a capture point its team owns (else the HQ). AI whose spawner was told `AISetUnspawnOnDead` leave after the spawner's unspawn delay; otherwise they stay and redeploy (the SDK describes the option as whether AI "will leave the game after they are killed"; this is an interpretation).

**Later: generalise the shooter engine.** The engine in `src/shooter/` (projectiles, weapons, bot pathing and targeting, health and respawn) is the Arcade-derived implementation and should replace this module, but it is built for two teams of two on small tile maps. Replacing it means a many-soldier soldier model, large tile maps or another navigation structure, and scale-appropriate weapon numbers. Keep `combat.js`'s surface small (`update`, `tracers` and the soldier fields it documents) so that swap stays contained.

## Deliberate limits

No PXT compiler or Blocks, fixed-point precision parity, PXT image-literal syntax, friction, tile overlap events, obstacle/hit-wall events, camera shake, scaling/rotation, sprite following, effects, audio, scene stack, fibers, or update intervals yet. Wall collision is a floating-point adaptation of Arcade's `tilemapCollisions`, not Fx8-exact. Image text is parsed explicitly rather than through PXT tagged literals. The game-over display is an HTML status plus a Portal UI banner, not Arcade's game-over UI. Projectiles only support creation from another sprite. Pixel overlaps use floored top-left coordinates. The simplified substep algorithm is not swept collision detection and does not guarantee every grazing or very small fast-moving collision is detected. All-pairs overlap checking and per-pixel Graphics drawing prioritize clarity over scale.
