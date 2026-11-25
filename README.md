# Phaser Shooter

A Phaser-based shooter for creators ready to move beyond MakeCode Arcade, a companion to Arcade Shooter.

## Related project

[arcade-shooter](https://github.com/bzdrone/arcade-shooter) is the existing MakeCode Arcade implementation that this project aims to become a superset of.

> **Unofficial.** This is a community project. It is not affiliated with or endorsed by Electronic Arts, DICE or Microsoft. Battlefield and Portal are trademarks of Electronic Arts; MakeCode and Arcade are Microsoft's. This repository contains no EA code, SDK files, samples, maps, fonts or game assets. The Portal layer reuses the Portal scripting API's names so that creators' own scripts can run; you bring your own script and map (see [BRING_YOUR_OWN_EXPERIENCE.md](BRING_YOUR_OWN_EXPERIENCE.md)).

The implementation contains a dependency-free Arcade-derived simulation/drawing core (sprites, physics, tilemaps with wall collision, camera), a Phaser renderer, a playable browser port of MakeCode Arcade's **Chase the Pizza** tutorial, a **Portal mod UI/rules preview**, and a playable port of Arcade Shooter's **deathmatch**. Gun game is not ported yet, so the superset is not complete.

## Direction

Phaser Shooter is intended to become a **functional superset of Arcade Shooter**, not just a separate recreation. Preserve the Arcade shooter's supported gameplay and creator-facing concepts, then extend them beyond Arcade's constraints. This is a target, not a claim that the shooter has already been ported.

The highest-priority extension is support for **real Battlefield 6 Portal UI concepts and layout expectations**: widget hierarchy, anchors, positions, sizes, and text. The Phaser presentation viewport must accommodate Portal UI coordinates and proportions rather than inheriting Arcade's 160×120 screen limit. Use **1920×1080 (16:9)** as the working shooter/UI reference viewport, scaling it uniformly to the browser. Drive widget behavior and dimensions from the SDK sample experiences: their large panels, anchored headers, and readable text are the implementation reference. This is a development baseline, not a measured claim about Portal's root resolution; refine concrete differences when they arise.

The UI's underlying drawing should also be **Arcade-derived wherever practical**: port image primitives, shapes, text, and compositing from MakeCode Arcade/PXT, then build Portal widget layout and behavior on top. Extend that foundation for high-resolution UI rather than defaulting to a separate Phaser-native or HTML in-game UI. Phaser remains the presentation backend; any capability that needs a Phaser-specific implementation should have an explicit reason.

Keep the Arcade simulation's logical coordinates separate from the presentation/UI viewport. The pizza example deliberately retains its 160×120 compatibility viewport; that example is not the resolution specification for the future shooter or Portal UI layer.

Provide a path beyond MakeCode Arcade without discarding the gameplay functionality and concepts creators already know. The lowest-level implementation should port the MakeCode Arcade functionality needed by the shooter onto Phaser, rather than independently reinventing that behavior. Build the shooter and creator-facing customization on that foundation, with room to grow beyond Arcade's constraints.

This port-first foundation also makes it easier to reuse MIT-licensed code from MakeCode Arcade and PXT. For each borrowed component, verify the upstream file's license, record its source and revision, and retain required copyright and license notices. Do not assume all code or assets in an upstream repository have the same license.

Keep Phaser-specific implementation and tooling here, separate from MakeCode Arcade's PXT constraints. A functionality port does not imply full PXT compatibility, Blocks support, or unchanged execution of Arcade projects. Arcade and Phaser source should not be assumed to run unchanged in Battlefield 6 Portal.

## Play in a browser

Requires Node.js **22.12 or newer** (or Node.js 24+).

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite (normally `http://127.0.0.1:5173/`). Use **WASD or arrow keys** to move and **R** or the Restart button to restart. Collecting pizza adds a point, relocates it randomly, and resets a three-second countdown. Both sprites start centered, so the first pizza is collected automatically, as in the tutorial. The player stays within the screen as a browser convenience.

The core handles movement, pixel overlaps, score, and countdown. Phaser handles drawing and keyboard input. The HUD and restart button are HTML. Desktop keyboard play only; no touch controls yet.

```sh
npm run build    # production files in dist/
npm run preview  # serve the production build locally
```

The build includes third-party license notices under `dist/licenses/`. Vite currently warns about the large Phaser bundle; the build still succeeds. Nothing is published by these commands.

## Play deathmatch

Run `npm run dev` and open `http://127.0.0.1:5173/shooter.html` (use the port Vite reports). It ports Arcade Shooter's engine, Portal-named `mod` layer and deathmatch rules: you (blue, white helmet stripe) and a bot teammate face two red bots, and the first team to ten eliminations wins. **WASD / arrows** move, **Space / J / Z** fire in the direction you last moved, and **R** restarts. Choose the training yard (10×7 tiles) or the combat compound (25×19, scrolled by a camera). Your movement defaults to 24 px/s (about 6 m/s at 4 px per metre), an estimate of a Portal sprint; Arcade Shooter uses 70 px/s. Pass `humanSpeed` to `createShooterGame` to change it. Bots keep Arcade's 10 px/s.

Ported: soldiers with per-life bodies and respawns, ranged projectiles, wall and cover collision, bot navigation and targeting (breadth-first distance fields), weapon categories, modifiers (health, incoming damage, respawn time, friendly fire), per-player variables, messages, and deathmatch scoring through the `mod` event API. The gameplay view is Arcade's 160×120 and the HUD is Portal-style widgets on a separate 1920×1080 surface, both drawn with Arcade-derived software drawing. Not ported: gun game, `mod.Wait` (it throws), blocks, the original tile art (tiles are placeholders), and Fx8 fixed-point behavior. Behavior has **not** been compared against the real Arcade simulator. This page is included in `npm run build`.

```js
import { createShooterGame } from './src/shooter/index.js';
const { arcade, shooter, mod } = createShooterGame({ map: 'combatCompound', configure: m => m.setMaxHealth(150) });
arcade.step(16); // advance one frame (milliseconds)
mod.OnPlayerEarnedKill((killer, victim, weaponKind) => {});
```

## Preview a Portal mod's UI and rules

These pages need your own TypeScript experience script, its strings and your experience export (or a map); see [BRING_YOUR_OWN_EXPERIENCE.md](BRING_YOUR_OWN_EXPERIENCE.md). The repository ships none.

The development-only `/portal.html` page shows the **actual converted arena from above** underneath the mod's Portal UI. Supply the matching spatial file along with the trusted script and strings. The compound renders as a 25×19-tile arena (400×304 Arcade pixels; 100×76 m in Portal), including rooms, doorways, courtyard cover, and three spawns per team. This is not a first-person Portal renderer.

The page runs the actual converted Arcade deathmatch runtime against simulated players and match events: bot filling and respawns, score updates, the mod's top-centre score panel, and a ten-kill win. You can explore as the human soldier using Arcade controller movement and a simple local solid-tile collision adapter. Firing, bot movement/navigation, networking, terrain height, and Battlefield engine physics are **not** implemented.

With **Node.js 24+**, prepare a script and its strings file, then start Vite:

```sh
node tools/prepare-portal.mjs <trusted-script.ts> <strings.json> <converted.spatial.json>
npm run dev
```

Open `http://127.0.0.1:5173/portal.html` (use the port Vite reports). Click the arena and use **WASD / arrows** to explore; your blue soldier has a white helmet stripe. Walls and cover block movement. Bots are stationary markers. Wait for bots to join, then use **Blue eliminates red**, **Red eliminates blue**, **Advance 6 seconds**, **Pause**, and **Restart**. Eliminations are injected events, not a combat simulation. Advance time to let eliminated players respawn. The pizza example remains at `/`.

Preparation writes only ignored `local/portal-preview/mod.js`; it does not change the input. **This executes trusted JavaScript, not sandboxed uploads. Never prepare unknown scripts.** The tool strips TypeScript using Node's built-in transformer and accepts only the `modlib` import and exported Portal event functions; that is a compatibility restriction, not a security check. Unsupported Portal APIs fail explicitly rather than becoming silent no-ops. Changing the prepared file requires a page reload. No dependencies are added.

The UI is built **on top of Arcade drawing**, not Phaser widgets: shared clipped image primitives, Microsoft's ASCII `font8`, transparent indexed-image blits, and an RGB/alpha extension feed the Portal widget layer. Phaser only uploads/presents the composited surface. The working viewport is 1920×1080, uniformly scaled independently of the 160×120 pizza example. Outer diagnostic controls/roster are HTML, not in-game widgets.

Supported UI: containers and text, parent-relative nine-anchor layout, independent text alignment, position/size/padding, inherited visibility, receiver filtering for the preview player/team, depth, background/text RGB and alpha, label/style updates, recursive deletion, messages and timed notifications. Blur is approximated by a flat fill; ASCII bitmap metrics and scaling are not Portal font parity. Text clips to its own padded box; no wrapping, proprietary fonts, image widgets, interactive in-game buttons, full notification-slot layout, or parent clipping yet. Names must be unique. The level uses its own Arcade-resolution surface and sprite simulation, uniformly fitted beneath the separate 1920×1080 UI surface. The spatial reader supports only the Arcade converter's object-id/team-spawn conventions (up to 50×50 tiles with a perimeter), not arbitrary Portal maps. Omitting the optional spatial argument leaves a UI-only preview with a visible missing-level message.

This harness and its private prepared module are **not included in `npm run build`**; the production build contains the pizza example and the deathmatch page. The loopback-only development server exposes just the prepared module through `/__portal-preview/mod.js` and denies direct access to other `local/` files. Do not expose the development server publicly or publish its local artifacts.

## Run a Portal rules script against a map

`src/portal/` also contains a headless runtime for **converted Portal rules scripts** (a rules workspace converted to TypeScript, with its strings file) running against the experience's spatial map. It is independent of Phaser and the Arcade drawing layer, and is tested without a browser.

```sh
node tools/probe-portal.mjs <trusted-script.ts> <strings.json> <map.spatial.json> [seconds] [soldiersPerTeam]
```

The probe runs the script for the given simulated time and lists any `mod` function it calls that the simulator does not implement, plus script errors. **This executes trusted JavaScript, not sandboxed uploads.**

```js
import { PortalSimulation } from './src/portal/simulation.js';
const sim = new PortalSimulation({ strings, spatial });   // spatial: parsed .spatial.json
sim.load(createEvents);                                    // from tools/prepare-portal.mjs
sim.addSoldier({ team: 1, ai: false });
await sim.start();                                         // Ongoing rules tick, then OnGameModeStarted
await sim.step(30);                                        // 30 simulated seconds
```

What runs: a virtual clock where `mod.Wait` and `modlib.WaitUntil` suspend a rule; `Ongoing*` rules evaluated every tick with edge-triggered condition states, and event rules that fire on every event; `modlib` array and condition helpers; global and per-object variables; arrays, math, vectors, messages; teams, soldiers, and the spatial objects (capture points, HQs, spawners, sectors, interact points, area triggers, MCOMs); capture points (neutralize, then capture, contested points hold); game mode scores and end; AI spawning with scripted soldiers that walk straight to the position of their `AIMoveToBehavior` / `AIDefendPositionBehavior` order and fire `OnAIMoveToSucceeded`; and the Portal UI widget layer. A short list of sound, music, camera, scoreboard, vehicle and equipment calls is accepted and ignored (`ACCEPTED_AND_IGNORED` in `src/portal/api.js`).

Combat is a simple stand-in (`src/portal/combat.js`): hitscan shots at the nearest enemy in range with a cooldown and a hit chance that falls with distance, no line of sight, cover or navigation. Dead soldiers redeploy after five seconds at a spawn point of a capture point their team owns (else the HQ), unless the AI's spawner was told to unspawn on death. The shooter engine in `src/shooter/` has real projectile combat and bot pathing but is built for two teams of two on small tile maps; generalising it to many soldiers and large maps is the intended replacement for this stand-in.

Not implemented: navigation, vehicles, terrain, scoreboard and audio behaviour. Capture timing defaults, movement speeds and the initial value of an unset variable are estimates; see [PLAN.md](PLAN.md).

### Watch and play it

The development-only `/conquest.html` page follows your soldier from above, like the deathmatch: the same pixel-art soldier sprites (your white helmet stripe, blue and red teams), floor tile and palette, drawn at Arcade resolution (4 px per metre) and scaled by a whole factor to the 1920×1080 Portal UI reference, so UI drawn at native resolution lines up with the world. The default view is 240×135 pixels (60 × 34 m, scaled ×8); **Z / X** or the Zoom buttons step through 40 × 22 m to 80 × 45 m, and **M** or Overview shows the whole map. The script's own Portal UI is drawn over the world, plus a stand-in for the game's native HUD (team tickets and your health) built from ordinary Portal UI widgets. Prepare the script with the full map, then start the dev server:

```sh
node tools/prepare-portal.mjs <trusted-script.ts> <strings.json> [<map.spatial.json>] --map [--name <name>] [--experience <export.json>]   # writes local/portal-preview/<name>.js (default conquest); the maps (when no spatial file is given), team sizes and name can come from the export
npm run dev
```

Open `http://127.0.0.1:5173/conquest.html` (use the port Vite reports; add `?experience=<name>` for a module prepared with `--name`). **WASD / arrows** move your soldier at about 6 m/s; hold **Space** or **J** to shoot the nearest enemy within 60 m (auto-aim). Pause, Slower and Faster (×1 to ×64) control time. A **Debug** panel beside the view teleports you to a capture point, an HQ, or next to another soldier (each list is nearest first, with distance, owner or capture progress, team colour and health), and has **Respawn me** and **Heal me**. The map has no terrain, only the experience's objects drawn as markers on the combat area's floor, and soldiers walk straight lines.

Without a browser, `node tools/render-portal-map.mjs [seconds] [out.png] [--overview] [--follow-nearest-fight]` runs the prepared module headlessly and writes a 1920×1080 PNG of what the page shows.

## Run checks

The full test suite requires Node.js 24+ for Portal TypeScript preparation, but no installed packages. Building and playing require the existing dependencies. The core/pizza runtime itself retains its Node.js 22.12+ compatibility target.

```sh
npm test
npm run check
```

See [PLAN.md](PLAN.md) for the architecture and compatibility limits, [VALIDATION.md](VALIDATION.md) for checks and remaining runtime comparisons, and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream provenance and licensing.

## Use the core

```js
import { ArcadeRuntime } from './src/core/runtime.js';
import { ArcadeImage } from './src/core/image.js';

const arcade = new ArcadeRuntime(); // 160 × 120 logical pixels
const image = new ArcadeImage(4, 4);
image.fill(2); // palette index 0 is transparent
const player = arcade.sprites.create(image, arcade.SpriteKind.Player);
player.setPosition(40, 60);
player.setVelocity(50, 0); // pixels per second
arcade.step(20); // elapsed milliseconds; player moves one pixel
```

Supported functionality includes tilemaps (Arcade's data format and wall layer), wall collision with destroy-on-wall, bounce and ghost flags, a camera that follows a sprite and clamps to the map, indexed images and image-text parsing, sprite kinds, center-based positions, velocity and acceleration, lifecycle callbacks, pixel overlaps, projectile creation from sprites, lifespan, directional controller movement, score, countdown, basic game-over freezing, and selected flags. The core has no global scene state or dependency on Phaser physics.

## Phaser integration

Import `PhaserRenderer` from `src/phaser/renderer.js`. In a Phaser Scene's `create()`, construct it with `(this, arcade, palette)`, where `palette` is an array of 16 RGB integers. In `update(time, delta)`, call `arcade.step(delta)` followed by `renderer.render()`. Call `renderer.destroy()` on scene shutdown. For the pizza compatibility example, configure the host for a 160×120 logical viewport and pixel-art scaling. Do not use that size as the default for future shooter/Portal UI presentation; map the gameplay view and UI through separate coordinate spaces.

The adapter uses the Scene's Graphics API without importing Phaser. It is covered by a Graphics test double and exercised in the browser example; see VALIDATION.md for browser checks. The core is a selective functionality port, not a full Arcade emulator or a drop-in PXT runtime.

## Assumptions

The Portal simulation runs on inferred and guessed behaviour that is refined as differences from the real game are observed. ASSUMPTIONS.md lists each guess and its status.

## License

MIT, copyright bzdrone: see LICENSE. Third-party code and notices (Microsoft MakeCode, Phaser, EventEmitter3) are listed in THIRD_PARTY_NOTICES.md and keep their own licenses.
