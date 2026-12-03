# Developing

Notes for people working on the code. For using the simulator with your own experience, see [PREPARING_EXPERIENCES.md](PREPARING_EXPERIENCES.md); for what is and is not supported, [SCOPE.md](SCOPE.md).

## Run checks

The full test suite requires Node.js 24+ for Portal TypeScript preparation, but no installed packages. Building and playing require the existing dependencies. Node.js 24+ is also required to run the dev server and to build, since both prepare the bundled examples first (`npm run build:examples`).

```sh
npm test
npm run check
```

See [PLAN.md](PLAN.md) for the architecture and compatibility limits, [VALIDATION.md](VALIDATION.md) for checks and remaining runtime comparisons, and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream provenance and licensing.

```sh
npm run build    # production files in dist/ (the home page, the shooter and the pizza demo)
npm run preview  # serve the production build locally
```

The build includes third-party license notices under `dist/licenses/`. Vite warns about the large Phaser bundle; the build still succeeds. Nothing is published by these commands. The simulator is development-only and is not part of the build.

## Check that nothing from the SDK was copied

This repository must contain only behaviour inferred for the simulation, never SDK text or data. With your own SDK installed, compare the lines you are about to push with the SDK's text files:

```sh
node tools/check-sdk-overlap.mjs [--sdk <folder>] [--since <ref> | --all]
```

By default it checks the commits `main` has that its upstream branch does not. `--since <ref>` checks the commits after a ref, and `--all` the whole history (worth doing after a change to the rules). It reports long lines and runs of eight words that also appear in the SDK, and exits with 1 if there are any. It finds copied wording only, not paraphrase, and it reads no binary files. Some matches are expected and harmless (HTML boilerplate, one-line API calls, the shape of a map object in a test); read each one and rewrite anything that is SDK wording. Run it before each push.

## The published site and the bundled examples

`.github/workflows/pages.yml` tests, builds (`npm run build`) and publishes `dist/` to GitHub Pages on every push to `main` (Settings > Pages > Source: GitHub Actions). The site is the landing page, the deathmatch, the pizza demo and the simulator running the built-in examples. To add an example, put `<id>/<id>.ts`, `.strings.json` and `.spatial.json` under `examples/` (original work only: no SDK or game content), list it in `examples/index.json`, and `npm run build:examples` turns it into `public/examples/<id>.js` (generated and ignored). Check the build locally with `npm run build` and `npm run preview`. Only the built-in examples run on the site; your own experience runs locally.

## Chase the Pizza

Run `npm run dev` and open `/pizza.html` at the address Vite prints (normally `http://127.0.0.1:5173/`). Use **WASD or arrow keys** to move and **R** or the Restart button to restart. Collecting pizza adds a point, relocates it randomly, and resets a three-second countdown. Both sprites start centered, so the first pizza is collected automatically, as in the tutorial. The player stays within the screen as a browser convenience.

The core handles movement, pixel overlaps, score, and countdown. Phaser handles drawing and keyboard input. The score and countdown are drawn on the canvas as MakeCode draws them (top right and top centre), and the game over screen is MakeCode's (melting final frame, dialog, then any key restarts). Only the restart button and notes are HTML. Desktop keyboard play only; no touch controls yet.

## The shooter (deathmatch)

Run `npm run dev` and open `http://127.0.0.1:5173/shooter.html` (use the port Vite reports). It ports Arcade Shooter's engine, Portal-named `mod` layer and deathmatch rules: you (blue, white helmet stripe) and a bot teammate face two red bots, and the first team to ten eliminations wins. **WASD / arrows** move, **Space / J / Z** fire in the direction you last moved, and **R** restarts. Choose the training yard (10×7 tiles) or the combat compound (25×19, scrolled by a camera). Your movement defaults to 24 px/s (about 6 m/s at 4 px per metre), an estimate of a Portal sprint; Arcade Shooter uses 70 px/s. Pass `humanSpeed` to `createShooterGame` to change it. Bots keep Arcade's 10 px/s.

Ported: soldiers with per-life bodies and respawns, ranged projectiles, wall and cover collision, bot navigation and targeting (breadth-first distance fields), weapon categories, modifiers (health, incoming damage, respawn time, friendly fire), per-player variables, messages, and deathmatch scoring through the `mod` event API. The gameplay view is Arcade's 160×120 and the HUD is Portal-style widgets on a separate 1920×1080 surface, both drawn with Arcade-derived software drawing. Not ported: gun game, `mod.Wait` (it throws), blocks, the original tile art (tiles are placeholders), and Fx8 fixed-point behavior. Behavior has **not** been compared against the real Arcade simulator. This page is included in `npm run build`.

```js
import { createShooterGame } from './src/shooter/index.js';
const { arcade, shooter, mod } = createShooterGame({ map: 'combatCompound', configure: m => m.setMaxHealth(150) });
arcade.step(16); // advance one frame (milliseconds)
mod.OnPlayerEarnedKill((killer, victim, weaponKind) => {});
```

## The simulator as a library

`src/portal/` also contains a headless runtime for **converted Portal rules scripts** (a rules workspace converted to TypeScript, with its strings file) running against the experience's spatial map. It is independent of Phaser and the Arcade drawing layer, and is tested without a browser.

```sh
node tools/probe-portal.mjs <trusted-script.ts> <strings.json> <map.spatial.json> [seconds] [soldiersPerTeam] [--humans=<team 1>,<team 2>]
```

The probe runs the script for the given simulated time and lists any `mod` function it calls that the simulator does not implement, plus script errors. With `--humans=4,4` it plays like the simulator page (you plus simulated people up to that many a team) and also reports how many AI soldiers the script created and how many left, which is how to exercise a script that tops its teams up with its own AI: a full lobby (`--humans=32,32`) leaves it nothing to do, a nearly empty one makes it spawn and replace bots all match. **This executes trusted JavaScript, not sandboxed uploads.**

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
