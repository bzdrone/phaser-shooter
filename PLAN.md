# Core design

## Direction

Phaser Shooter is intended to become a **functional superset of Arcade Shooter**, not just a separate recreation. Preserve the Arcade shooter's supported gameplay and creator-facing concepts, then extend them beyond Arcade's constraints. This is a target, not a claim that the shooter has already been ported.

The highest-priority extension is support for **real Battlefield 6 Portal UI concepts and layout expectations**: widget hierarchy, anchors, positions, sizes, and text. The Phaser presentation viewport must accommodate Portal UI coordinates and proportions rather than inheriting Arcade's 160×120 screen limit. Use **1920×1080 (16:9)** as the working shooter/UI reference viewport, scaling it uniformly to the browser. Drive widget behavior and dimensions from the SDK sample experiences: their large panels, anchored headers, and readable text are the implementation reference. This is a development baseline, not a measured claim about Portal's root resolution; refine concrete differences when they arise.

The UI's underlying drawing should also be **Arcade-derived wherever practical**: port image primitives, shapes, text, and compositing from MakeCode Arcade/PXT, then build Portal widget layout and behavior on top. Extend that foundation for high-resolution UI rather than defaulting to a separate Phaser-native or HTML in-game UI. Phaser remains the presentation backend; any capability that needs a Phaser-specific implementation should have an explicit reason.

Keep the Arcade simulation's logical coordinates separate from the presentation/UI viewport. The pizza example deliberately retains its 160×120 compatibility viewport; that example is not the resolution specification for the future shooter or Portal UI layer.

Provide a path beyond MakeCode Arcade without discarding the gameplay functionality and concepts creators already know. The lowest-level implementation should port the MakeCode Arcade functionality needed by the shooter onto Phaser, rather than independently reinventing that behavior. Build the shooter and creator-facing customization on that foundation, with room to grow beyond Arcade's constraints.

This port-first foundation also makes it easier to reuse MIT-licensed code from MakeCode Arcade and PXT. For each borrowed component, verify the upstream file's license, record its source and revision, and retain required copyright and license notices. Do not assume all code or assets in an upstream repository have the same license.

Keep Phaser-specific implementation and tooling here, separate from MakeCode Arcade's PXT constraints. A functionality port does not imply full PXT compatibility, Blocks support, or unchanged execution of Arcade projects. Arcade and Phaser source should not be assumed to run unchanged in Battlefield 6 Portal.

## Architecture

The lowest layer is a selective port of MakeCode Arcade functionality, independent of Phaser and the DOM. Shooter rules and creator customization will build on it. This includes the underlying UI drawing: port and extend Arcade/PXT image drawing, shapes, text, and compositing wherever practical, then implement Portal widget layout and behavior above that foundation. Phaser supplies final presentation and browser input integration; do not run a second Phaser physics simulation over these sprites.

Use plain ES modules for the dependency-free foundation. This lets Node's built-in test runner exercise the simulation without a browser or a transpiler. It does not prescribe the eventual creator-facing authoring language.

- `src/core/image.js`: indexed-color pixel storage with transparent index 0.
- `src/core/runtime.js`: isolated scene state, kinds, sprites, lifecycle, movement, overlaps, and updates.
- `src/core/controller.js`: directional button state and controlled-sprite velocity.
- `src/core/info.js`: score and deadline-based countdown state.
- `src/core/tilemap.js`, `camera.js`, `scene-render.js`: Arcade tilemap data and wall layer, camera follow/clamp, and an indexed scene composer (tiles, sprites, renderables). Wall collision lives in `runtime.js`.
- `src/shooter/`: the Arcade Shooter port. `engine.js` (matches, soldiers, combat, bots), `pathing.js`, `weapons.js`, `modifiers.js`, `messages.js`, `mod.js` (Portal-named API), `deathmatch.js`, `maps.js`, `tiles.js` (placeholder art), `hud.js` (Portal UI widgets) and `index.js` (assembly). `src/shooter-main.js` and `shooter.html` are the browser host: a 160×120 Arcade gameplay view scaled 9× beside a separate 1920×1080 Portal UI surface.
- `src/phaser/renderer.js`: presentation-only adapter that draws sprites through a Phaser Scene's Graphics API. It is covered by tests and no longer used by the demos, which compose the whole screen in software and upload it with `surface-renderer.js`.
- `src/examples/chase-the-pizza.js`: selective port of the MakeCode tutorial, including sprite art.
- `src/main.js`: pizza browser host: it composes the screen with `scene-render.js`, `info-hud.js` and `game-over.js`, uploads it with `surface-renderer.js`, and bridges the keyboard and restart. `src/core/info-hud.js` and `game-over.js` are ports of MakeCode's score and countdown HUD and its game over screen (melt effect, dialog, cursor). Vite supplies development serving and production bundling.
- `src/core/drawing.js`, `font8.js`, `rgba-image.js`: Arcade-derived clipped drawing and bitmap text shared by indexed gameplay images and the high-resolution RGB/alpha UI surface.
- `src/portal/ui.js`: dependency-free Portal widget hierarchy, layout, styles and input. It holds the widget model only and hands drawing to a renderer (see "Two UI renderers"). `src/portal/ui-arcade.js` is the Arcade-derived renderer (default); `src/phaser/ui-phaser.js` is the Phaser renderer.
- `src/portal/scheduler.js`, `modlib.js`, `core-api.js`, `host.js`: the rules runtime, independent of Phaser. A virtual-time scheduler (`mod.Wait`), the `modlib` helpers and condition states, the object-independent `mod` API (variables, arrays, math, vectors, messages), and a host that loads a prepared script, ticks its Ongoing rules and dispatches events. Strict mode throws on an unimplemented `mod` function; probe mode records it.
- `src/portal/world-view.js`, `hud.js`, `map-view.js`, `src/simulator-main.js`, `simulator.html`: the views of a simulated experience and the development-only page that hosts them. `WorldView` is the gameplay view: a camera following the controlled soldier over the combat area's floor, drawn at Arcade resolution (4 px per metre) with the deathmatch's soldier sprites (`createSoldierImage` in `engine.js`), floor tile and palette (`src/core/palette.js`), and scaled by a whole factor (12, 10, 8 or 6) to the 1920×1080 UI reference so Portal UI at native resolution lines up with it. `MapView` is the whole-map overview. `ConquestHud` builds the stand-in for the native Conquest HUD (tickets, health) from ordinary Portal UI widgets. `debug.js` holds the debug actions (teleport targets sorted by distance, teleport, respawn, heal) as plain logic; the page's HTML Debug panel only renders and calls them. They are developer conveniences, not Portal behaviour. The page has WASD, fire, zoom, overview, pause and time scaling. `tools/render-portal-map.mjs` renders the same view to a PNG headlessly. `tools/prepare-portal.mjs` reads an experience folder (or named files) and writes `local/portal-preview/<name>.js` (`--name`, default `experience`); the page loads one with `?experience=<name>`.
- `tools/sdk-convert.mjs`: turns Godot scenes into maps by running the converter of the creator's own Portal SDK (nothing of it is copied here).
- `src/portal/project.js`: finds a creator's script, strings file and experience export in one folder (`prepare-portal <folder>`), by name and, for the export, by contents.
- `src/portal/notes.js`, `experience.js`: a summary of what a script touched that is unsupported, ignored, tolerated or failed (shown as the page's Script notes), and the few settings and maps read from an experience export.
- `src/portal/mcom.js`: Rush MCOM objectives (arm, fuse, defuse, destroy) with stand-in rules.
- `src/portal/world.js`, `capture.js`, `api.js`, `simulation.js`: the Portal object model built from a spatial file (teams, soldiers, capture points, HQs, spawners, sectors, ...), capture point rules, the object-aware `mod` API, and `PortalSimulation`, which ties these to the Portal UI layer and moves scripted soldiers. `tools/probe-portal.mjs` runs a script headlessly and reports what it still needs.
- `tools/prepare-portal.mjs`: explicit trusted TypeScript-to-JavaScript preparation into ignored local storage using Node's built-in transformer.
- `src/phaser/surface-renderer.js` only uploads the Arcade-composited pixels. Vite exposes a prepared module through one development endpoint (`/__portal-preview/<name>.js`), excludes local files from its watcher, and denies direct local-file serving.

Keep upstream provenance in THIRD_PARTY_NOTICES.md. Preserve the MIT notice when adapting upstream code. Distinguish source-derived expected behavior from runtime comparisons against Arcade.

## Superset and Portal UI target

The product target is a functional superset of Arcade Shooter: retain its gameplay and creator-facing functionality, then extend it. Current implementation is the simulation/drawing foundation, pizza compatibility example, and a focused Portal mod UI/event preview, not that completed superset.

Real Battlefield 6 Portal UI support is the highest-priority extension. Do not constrain its widget layout or text to a 160×120 framebuffer. Maintain separate coordinate spaces:

1. **Gameplay/world**: Arcade-derived simulation units and camera, preserving gameplay speeds and collision behavior.
2. **UI reference viewport**: Portal-style widget coordinates, hierarchy, anchors, sizes, and text; independent of sprite resolution.
3. **Browser display**: scale and letterbox the reference viewport without changing the simulation or silently distorting UI proportions. Pointer input must be mapped back into reference coordinates.

The pizza example stays 160×120 as a compatibility fixture. Use **1920×1080 (16:9)** as the working reference viewport for the future shooter/Portal UI host, scaled uniformly to fit the browser. This is a project baseline for developing SDK-style layouts, not a claim that Portal's root has been measured at that size. Do not equate physical monitor resolution with Portal UI units. Use the SDK sample experiences as the practical implementation reference; do not block initial UI work on exhaustive in-game measurement.

### Two UI renderers

One widget model (`src/portal/ui.js`) is drawn by either of two renderers. They serve different goals, and both are kept.

| | Arcade renderer | Phaser renderer |
|---|---|---|
| Driven by | MakeCode Arcade compatibility | Portal's look |
| Code | `src/portal/ui-arcade.js` | `src/phaser/ui-phaser.js` |
| Draws with | the Arcade-derived layer: indexed or RGB/alpha images, the 8 px bitmap font, uploaded as one texture (`surface-renderer.js`) | Phaser Graphics and Text: smooth text in a system font stack, real gradients and outlines, one object per widget |
| Used by | the shooter, the simulator (default, `?ui=arcade`) | the simulator only (`?ui=phaser`) |
| Limits | blocky text (one bitmap font, scaled), no anti-aliased shapes | needs the browser's fonts, so text metrics vary between machines |
| Both | `Blur` is a darkened fill, and images are labelled boxes | |

The Arcade renderer is the foundation and the compatibility path: it needs no Phaser and no DOM, so it is covered by plain Node tests. The Phaser renderer exists because Portal creators expect readable, smooth UI that the Arcade layer cannot draw. It is the documented exception to "no Phaser text or widgets" (see AGENTS.md): Phaser-specific drawing is used here only because the Arcade layer cannot supply it, and layout, visibility, input and text stay in the shared model. Neither renderer's look is claimed to match Portal's exactly; see ASSUMPTIONS.md. Each project (the shooter, the simulator, a creator's own experience) makes clear which renderer it expects, so neither is the answer for every use; the page default is only a starting choice.

### Widget layout evidence

Layouts in Portal's official sample experiences were used as the practical reference. They establish the widget model and typical dimensions, and are described here only in general terms:

- Widgets are containers and text nested under a parent, each with its own anchor, offset and size. Several samples use zero-sized, Center-anchored root groups and reparent widgets explicitly.
- Text anchors are independent of widget anchors, and widgets carry depth, background fill and alpha, and visibility that nested widgets inherit. Buttons are interactive widgets.
- Typical sizes are far beyond a 160×120 space: panels several hundred units wide and text sizes from about 18 to 72. These dimensions alone rule out a 160×120 UI coordinate space.
- Offsets from an edge anchor are inward from that edge (for example from TopRight), so positive edge offsets should not simply be read as top-left browser coordinates.

### Drawing foundation

Portal-style widgets must use the Arcade-derived drawing foundation wherever practical, not form a parallel Phaser-native or DOM UI system. The one exception is the optional Phaser renderer described under "Two UI renderers". Port suitable MIT-licensed Arcade/PXT image primitives and text rendering before independently reimplementing them. Support high-resolution UI drawing surfaces independently of the low-resolution gameplay surface; Arcade-derived does not mean limited to 160×120 or enlarged bitmap text.

Keep widget layout separate from drawing commands so parent-relative anchors, text alignment, visibility, and depth can be tested without a Phaser Scene. Extend the drawing backend for Portal needs such as RGB colors, alpha, and readable high-resolution text as required, preserving the Arcade-compatible indexed-color path. Decide font sources and rendering details during that implementation, with license review. Use Phaser-only facilities where the Arcade-derived layer cannot reasonably provide a capability, and record why; final texture upload/presentation is a natural Phaser responsibility.

The pizza host draws MakeCode's score and countdown on the canvas through the Arcade-derived drawing layer (`info-hud.js`), and its game over screen through `game-over.js`. The pizza page has no HTML score; only the restart button and notes are HTML. The outer web page and development controls may remain HTML.

The focused widget subset now implements containers/text, parent-relative layout, the nine anchors, separate text alignment, visibility inheritance, depth, RGB/alpha, and text updates. The converted deathmatch mod creates its own score panel through this API, and injected elimination events run its actual rules. No shooter gameplay is implied. Next exercise larger lobby/timer layouts of the kind the samples use, then add buttons and interaction for the buy-menu path. Preserve native-sized UI units and readable text rather than drawing the UI into an enlarged Arcade framebuffer. Treat blur, exact font metrics, aspect-ratio behavior, and asset styling as approximations until exercised; no proprietary fonts or artwork are required.

The samples establish the intended widget model and useful dimensions. They do not explicitly declare a root resolution. Check any concrete anchor/scaling discrepancy when it blocks a layout, rather than requiring a complete Portal rendering specification up front.

This project is written for interoperability with the Portal scripting API's names and shapes. Do not copy Portal SDK code, samples, fonts, UI artwork, maps or game assets into this repository. Matching supported UI behavior is distinct from reproducing proprietary visual assets or claiming exact Portal rendering.

## Simulation contract

The host calls `step(deltaMs)` once per frame. The runtime applies controller input, snapshots sprites and overlap registrations, advances movement, dispatches overlaps, expires sprites, invokes update handlers, then checks countdown expiry. Default countdown expiry freezes subsequent frames; a registered countdown-end handler overrides this behavior. Sprites created during those callbacks can be queried immediately but do not move until the next frame. Destruction immediately removes a sprite from queries and prevents later overlap callbacks involving it.

Physics uses at most 100 ms of each frame, clamps velocity per axis to 500 px/s, and integrates acceleration using the average of old and new velocity. Movement is subdivided into steps no larger than two pixels per axis. Each overlapping sprite pair dispatches at most once per frame, in registered kind order. Timers consume the original elapsed time, not the physics-clamped interval.

Overlap callbacks are synchronous. Movement is calculated at frame start: changing velocity inside an overlap callback takes effect on the next frame. Destroying a projectile takes effect immediately. This differs from Arcade's fiber-based handlers and in-frame velocity adjustment.

## Next work

- **Script UI look** (smooth renderer built, matching the game still to do): the Arcade bitmap font is blocky and the game's is not, so it will not please Portal creators. The widget model has two renderers (see "Two UI renderers"): the Arcade one (default) and a Phaser one (`?ui=phaser`). Next: match the font, sizes, colours, corner shapes and button looks to screenshots of the game from the creator; then likely make the Phaser renderer the default.
- **Per-experience settings** (built in part): the experience export is the source (`teamComposition`, `mutators`), not a separate file. An export that sets the team sizes fills the teams whether or not the experience has AI spawners, and the page address overrides it under the export's own names (`?teamComposition.1.humanCapacity=4`, `?mutators.MaxPlayerCount_PerTeam=8`). Besieged needs 4 on team 1 and 0 on team 2: see the minimal export in UNSUPPORTED_MODS.md. Not built: acting on `aiCapacity`/`aiType` (backfill AI), and showing notes on the page.
- **Backfill AI**: understand it (what the game adds, from the export's `teamComposition` `aiCapacity`/`aiType` and the `AiSpawnType` mutator) and simulate it, which Besieged needs to start correctly.
- **API coverage report**: read the SDK's `code/types/mod/index.d.ts` (found like the converter) and list every declared `mod` function as implemented, ignored or missing, ranked by use in real scripts; and check every call the three template modes make is implemented.
- **Calls real scripts need next** (by use across the SDK's `unsupported` mods): `EnableInteractPoint` (4 of 6), `Kill` (3 of 6), `AddUIButton` (2 of 6), then `GetRoundTime`, `SetFriendlyFire`, `EnableAreaTrigger`, `IsInventorySlotActive`, `MoveObjectOverTime`.
- **One-command run with `--watch`** (parked): re-prepare when the script or strings change.
- Port gun game (weapon ladder and the `eventWeapon` kill parameter) onto the existing engine, then the remaining creator surface.
- Compare the deathmatch against the real Arcade simulator (movement speed, shot range, bot behavior, kill pacing) before claiming parity; the sibling project's simulator tests are natural fixtures.
- Decide on tile art, and add a Portal-spatial-to-tilemap path so converted maps run in the shooter.
- Provide an async scheduling equivalent so `mod.Wait` works.

- Extend the initial Arcade-derived drawing/Portal widget layer with sample-derived lobby and timer fixtures, then interactive buttons. Keep the pizza compatibility view available. Compare the existing deathmatch panel against its real Portal screenshot; current 1920×1080 coordinates, inward edge offsets, bitmap font metrics, flat blur approximation, and uniform scaling are working conventions, not measured Portal parity.
- Track Arcade Shooter gameplay/API coverage as its functionality is ported; preserve the existing surface while adding extensions.
- Expand controller support beyond directional state as shooter mechanics need it; keep browser input separate from simulation.
- Improve pixel-art gameplay scaling independently of high-resolution UI text/layout; the pizza viewport currently uses Phaser FIT scaling.
- Compare representative movement, overlap, projectile, and lifecycle scenarios in the actual Arcade simulator before claiming behavioral parity.
- Build one playable firing mechanic above the core, then grow the shooter rules.

## Portal rules runtime: behaviour and assumptions

Behaviour was inferred from how the official template experiences (Custom Conquest, Breakthrough and Rush) use their rules, not from measurement here:

- **Ongoing rules are edge triggered** (they fire when their condition becomes true, per object); **event rules are not** (they run on every event whose conditions hold).
- **Ongoing rules tick once before `OnGameModeStarted`**: those experiences initialise the variables that `OnGameModeStarted` reads in an Ongoing rule.
- Rules continue after `mod.Wait` on the simulated clock; a call to another subroutine is not awaited by its caller.

Everything else the simulator assumes, with its status (guess, inferred, limitation or observed), is listed in ASSUMPTIONS.md. Keep guesses distinct from observed behaviour there.

## Combat in the Portal simulation: a stand-in

`src/portal/combat.js` is deliberately simple: hitscan at the nearest enemy in range, a fire interval, and a hit chance that falls with distance. Its numbers (60 m range, 25 damage, 0.35 s interval, 60% accuracy at point blank) are estimates. AI soldiers stop to fight an enemy within 45 m; the controlled soldier fires on request with auto-aim, or along its facing (hitting what is within 1 m of the line) when no enemy is in range. A dead soldier redeploys after five seconds at a spawn point of a capture point its team owns (else the HQ). AI whose spawner was told `AISetUnspawnOnDead` leave after the spawner's unspawn delay; otherwise they stay and redeploy (the option's documentation suggests it controls whether AI leave the game when killed; this is an interpretation).

**Later: generalise the shooter engine.** The engine in `src/shooter/` (projectiles, weapons, bot pathing and targeting, health and respawn) is the Arcade-derived implementation and should replace this module, but it is built for two teams of two on small tile maps. Replacing it means a many-soldier soldier model, large tile maps or another navigation structure, and scale-appropriate weapon numbers. Keep `combat.js`'s surface small (`update`, `tracers` and the soldier fields it documents) so that swap stays contained.

## Deliberate limits

No PXT compiler or Blocks, fixed-point precision parity, PXT image-literal syntax, friction, tile overlap events, obstacle/hit-wall events, camera shake, scaling/rotation, sprite following, effects, audio, scene stack, fibers, or update intervals yet. Wall collision is a floating-point adaptation of Arcade's `tilemapCollisions`, not Fx8-exact. Image text is parsed explicitly rather than through PXT tagged literals. The game-over display is an HTML status plus a Portal UI banner, not Arcade's game-over UI. Projectiles only support creation from another sprite. Pixel overlaps use floored top-left coordinates. The simplified substep algorithm is not swept collision detection and does not guarantee every grazing or very small fast-moving collision is detected. All-pairs overlap checking and per-pixel Graphics drawing prioritize clarity over scale.
