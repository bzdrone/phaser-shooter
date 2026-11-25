# Validation

## Local checks

Use Node.js 24+ for the full suite and Portal TypeScript preparation. Core/pizza runtime compatibility still targets Node.js 22.12+. Tests need no package installation; browser serving and production builds require the existing dependencies (`npm ci` on a fresh checkout).

```sh
npm test
npm run check
npm run build
npm audit
git diff --check
```

The built-in Node test runner covers indexed images, kind allocation, centered sprite placement, lifecycle and kind queries, velocity/acceleration and elapsed-time limits, transparent-pixel overlaps and flags, projectile hits and destruction, handler ordering, lifespan, screen bounds, callback-created sprites, and frame input validation.

The renderer unit test uses a fake Phaser Graphics object to verify palette lookup, drawing order, hidden sprites, pixel positions, and resource disposal. This is an adapter contract test, distinct from browser validation. Pizza tests cover image-text parsing, directional input, score, countdown reset/stop/expiry, default game-over freezing, collection, relocation, and fresh game state.

## Arcade comparison

Expected behavior is derived from the upstream sources recorded in THIRD_PARTY_NOTICES.md. The tests currently exercise this implementation only; they do not execute PXT or compare live runtimes.

Before asserting parity, run matching fixtures in the Arcade simulator and here. Compare initial position, constant-velocity movement, acceleration, overlapping transparent images, kind-filtered callback argument order, destruction during overlap, and projectile lifespan. Include fractional coordinates, long frames, and velocity changes inside callbacks to characterize the documented differences.

## Browser validation

Run `npm run dev` and open the localhost URL. Verify:

- A 160×120 logical canvas showing the smiley, pizza, and Arcade background/palette.
- Arrow and WASD movement, release to stop, and screen boundaries.
- The score box (top right) and countdown box (top centre) drawn in the game as MakeCode draws them: white with a pink border, the countdown flashing under ten seconds.
- The game over screen: the final frame melts, "GAME OVER" and the score appear in a black band after 400 ms, the button cursor after 900 ms, and any key then restarts.
- Initial automatic collection, subsequent collection, one-point score increments, random relocation, and three-second timer reset.
- Timeout freezing, R restart, and Restart button; repeat restarts without extra canvases or duplicate listeners.
- Browser console free of errors; no external asset requests required.
- Narrow and wide viewports maintain 4:3 scaling. FIT scaling can use fractional pixel sizes.

The development host has been exercised in headless Chrome with real Phaser: canvas dimensions, arrow/WASD movement, keyboard-driven collection, timer reset, timeout, and both restart paths passed without browser errors. The rendered page was inspected from a screenshot. This does not establish Arcade simulator parity or cross-browser support.

For browser automation importing the host module, use the actual module script URL from the page, including any Vite timestamp query. Importing a second URL for the entry module creates a second Phaser game and invalidates input tests.

`tests/info-hud.test.js` checks the ported score and countdown drawing against the formulas in MakeCode's `info.ts`: box positions and colours, the score box flush with the right edge, hundredths in the small font, minutes beyond a minute, the colour flash on odd seconds under ten, a million-plus score in the small font, and showing the score only once one is set. It does not compare pixels with a real MakeCode screenshot, and the page was checked by eye only.

`tests/game-over.test.js` checks the ported game over screen: the LFSR sequence, that melt only drips pixels down two rows, the 15 repeats 125 ms apart, the 400 ms and 900 ms timings, the dialog's frame, centring, message and score positions and colours, the blinking cursor, the sleepy icon and trophy, the best-score rules, and that the final frame is copied. It does not cover confetti or sound (not ported). In the browser pane the page ran at a few frames a second while the pane was not focused, so the screens were checked by stepping the game by hand.

## Deathmatch port

`tests/tilemap.test.js` covers Arcade tilemap loading (both maps), wall and cover collision (flush stop, sliding, destroy-on-wall, ghost and clipping sprites), camera follow and clamp, and scene composition. `tests/shooter.test.js` covers first-frame deployment events, real shots and hits, wall-blocked shots, friendly fire, self damage, weapon categories, the ten-kill win and freeze, modifiers, respawn timing, the `mod` API, hands-off bot matches on both maps (scores equal eliminations), and the Portal UI HUD. These check this implementation against the Arcade source's expected behavior. **They do not compare against the real Arcade simulator**; fixed-point differences, tile-collision edge cases, bot pacing and balance are unverified.

For a real-browser check, using an existing Puppeteer (nothing is installed):

```sh
PUPPETEER_MODULE=<path-to-existing-puppeteer> ARCADE_BROWSER=<chrome-executable> node tools/check-shooter-browser.mjs
```

It starts its own loopback Vite server and checks the 1920×1080 canvas, the 160×120 view, uploaded world and UI textures, arrow/WASD movement, fire input, R restart with one canvas, camera scrolling on the compound, the ended-match status, and browser errors. Screenshots go to ignored `local/shooter-browser/`. The headless run passed, and `play.png` and `result.png` were inspected. Combat outcomes under human play, cross-browser behavior and visual match to the original tile art are not established.

## Portal UI and mod preview

`npm test` checks Arcade rectangle clipping, transparent blits, shared indexed/RGBA font pixels, source-over alpha compositing, all nine parent-relative anchors, inward edge offsets, independent text alignment, inherited visibility, recursive deletion, parent-cycle rejection, text clipping, depth, dirty-surface rendering, and reference-coordinate conversion through letterboxing. A renderer test checks pixel upload and resource disposal without Phaser drawing/text APIs.

The mod-harness tests compile a synthetic TypeScript namespace/event fixture with Node's transformer and run its real exported events, checking score changes, win, message substitution, target filtering, expiry, isolation, and unsupported APIs. A separate local integration check runs the prepared **converted deathmatch** mod through bot filling, repeated respawns, score-panel updates, and a ten-kill win. It is explicitly skipped when `local/portal-preview/mod.js` is absent. Prepare the current converted deathmatch before running it; this test expects its `arcade-score` widget and first-to-ten rules, not arbitrary mods.

Arena tests reconstruct converter wall/cover tiles and team spawns, reject unsupported spatial input, check transparent world rendering independently of the UI viewport, and exercise Arcade controller movement, wall/cover/boundary blocking, pause, and redeployment. The simple collision adapter can stop within one two-pixel substep of a tile edge; it is not full Arcade collision parity.

For a real-browser check, first prepare the deathmatch script **and compound spatial file** as described in README.md, then use an already installed Puppeteer module (no dependency is installed by the check):

```sh
PUPPETEER_MODULE=<path-to-existing-puppeteer> ARCADE_BROWSER=<chrome-executable> node tools/check-portal-browser.mjs
```

The checker creates and closes its own loopback Vite server and browser. It uses an ignored profile and writes screenshots under `local/portal-preview/browser/`. It checks real Phaser canvas dimensions, the actual 25×19 compound (136 wall and 12 cover tiles, four soldier markers), uploaded world/UI texture pixels, keyboard exploration, the actual mod's initial panel and subsequent score, injected eliminations, ten-kill win, one persistent score panel, restart, desktop/narrow layouts, and browser errors. Inspect `desktop.png`, `win.png`, and `narrow.png`; state assertions alone cannot prove pixels were displayed. The prepared deathmatch has been exercised in headless Chrome, and the desktop panel was visually inspected. This does not establish Portal visual or gameplay parity.

Manual check: open `/portal.html`, verify the larger compound and all six team spawn markers, explore with WASD/arrows, and confirm walls and cover block movement. Wait for four players, pause, inject kills for both teams, advance through respawns, and restart repeatedly. Confirm one canvas, no stale score/actors, a high-contrast readable panel, and no console errors. The actual compound layout and desktop screenshot have been checked; natural play, combat, navigation, in-game button interaction, blur, wrapping, full notification slots, and exact Portal fonts/scaling are not implemented. Keep the pizza compatibility checks at 160×120. Future fixtures should exercise the SDK sample-derived lobby and timer at the separate 1920×1080 UI baseline.

Also run `npm run build` and `npm run preview` before release; confirm `dist/licenses/` contains the Microsoft, Phaser, and EventEmitter3 notices. The current unoptimized Phaser bundle exceeds Vite's chunk-size warning threshold.

`tests/portal-project.test.js` checks that an experience folder's files are found: the script (one per folder, or the one with a strings file), the strings file (named after the script, else the only one, else an empty one with a note), the experience export recognised by its contents whatever its name, a map file in its place, case-insensitive names, and plain errors for no script, several scripts, several exports and several map files. Scene conversion (`tools/sdk-convert.mjs`) is tested without the SDK (finding it, the command, running each scene, errors). With the SDK installed it was tried on three SDK example folders: a scene-only folder converted in about a second, a three-scene folder gave three maps, and one scene converted to 487 objects of which 486 matched the map shipped beside it (the last object, a `DeployCam`, differed; not investigated). The folder tool was also tried on a folder holding a converted script and strings with a 28-map export; the maps and settings were read from the export and the script ran on all 28 maps for 30 simulated seconds with no script errors.

## Portal rules runtime

`tests/portal-runtime.test.js` and `tests/portal-simulation.test.js` cover the scheduler (deadline order, repeated waits, disposal), condition states (edge triggered versus every event), `modlib` helpers, variables and math, messages, strict and probe mode, Ongoing ticking before `OnGameModeStarted`, event versus Ongoing rule firing, a script-spawned soldier walking to and capturing a point, neutralize-then-capture and contested points, rules that wait, damage and kill events, and ending the match. They use a small self-contained script and spatial file, not a real experience.

Not covered by the repository's tests: running a full real experience (Conquest, Breakthrough or Rush). During development the Conquest script was run for 240 simulated seconds with the probe: no unsupported calls and no script errors, soldiers captured and neutralized points, tickets bled from 1500, and the timer widget updated. That run is not a test and depends on files outside this repository. Nothing here has been compared with the real game: capture timing, movement speed and AI behaviour are estimates.

`tests/portal-movement.test.js` covers battlefield orders (nearest unheld point, capture, moving on, idling when all are held), soldier velocity and facing, and separation of overlapping soldiers. Those behaviours are assumptions, not compared with the real game.

`tests/portal-map-view.test.js` checks the map view's fit and projection, capture point ownership and progress drawing, soldier drawing, and the controlled soldier's speed. `tests/png.test.js` checks the PNG encoder and UI compositing used by `tools/render-portal-map.mjs`. The `/simulator.html` page itself has not been run in a real browser: during development its modules were checked to be served by the development server, and the headless PNG of a simulated Conquest match (soldiers, capture owners, the script's timer) was inspected by eye. Browser behaviour such as keyboard focus, scaling and frame pacing is unverified.

`tests/portal-combat.test.js` covers: no shooting at teammates or beyond range, an AI soldier stopping to fight and the damage, died and kill events in order, the controlled soldier shooting only while firing and at the nearest enemy, hit chance falling with distance, tracers expiring, respawn of a dead human (undeploy then deployed), spawning at an owned capture point's spawns, and AI redeploying or unspawning according to the spawner. During development a 400-second headless Conquest run with combat showed about 16 to 19 soldiers alive per team, 273 deaths, capture points changing hands, tickets bleeding from 1500 to about 1300 on each side, and no script errors or unsupported calls. That run is not a test, and combat numbers are estimates with no comparison against the real game.

`tests/portal-world-view.test.js` checks that the zoom steps scale to the 1920 px reference by whole factors, the camera follow and 4 px per metre projection (and holding still while the soldier is down), the deathmatch sprites and palette colours on screen, floor versus black outside the combat area, capture flag owner and progress, shot colours, and the HUD widgets' labels. The rendered view was inspected by eye in a headless PNG (floor, sprites, UI layout over the world); the page was not run in a real browser by the author of this change, so scaling, focus and frame pacing are unverified.

`tests/portal-debug.test.js` covers the teleport target lists (nearest first, no self or dead soldiers, capture point letters, owner and progress), teleporting onto a point and next to a player, the capture rules seeing a teleported soldier, immediate respawn, and heal. The HTML Debug panel that renders those lists and handles clicks is not covered by tests and has not been run in a real browser.
