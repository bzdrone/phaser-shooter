# Validation

## Local checks

Use Node.js 24+ for the full suite and Portal TypeScript preparation. Tests need no package installation; browser serving and production builds require the existing dependencies (`npm ci` on a fresh checkout).

```sh
npm test
npm run check
npm run build
npm audit
git diff --check
```

The built-in Node test runner covers indexed images, kind allocation, centered sprite placement, lifecycle and kind queries, velocity/acceleration and elapsed-time limits, transparent-pixel overlaps and flags, projectile hits and destruction, handler ordering, lifespan, screen bounds, callback-created sprites, and frame input validation.

The renderer unit test uses a fake Phaser Graphics object to verify palette lookup, drawing order, hidden sprites, pixel positions, and resource disposal. This is an adapter contract test, distinct from browser validation. Pizza tests cover image-text parsing, directional input, score, countdown reset/stop/expiry, default game-over freezing, collection, relocation, and fresh game state.

`tests/drawing-shapes.test.js` checks line endpoints, clipping and tie-breaking, rectangle outlines, circle outlines and filled circles against source-derived examples, including radius zero. This is not a pixel comparison with the Arcade simulator.

`tests/sdk-overlap.test.js` checks the SDK overlap tool on synthetic text: long-line and word-run matches, ignored files, one report per match, SDK folder reading and git history reading. The tool's result on the real history depends on your SDK and is not part of the suite; see DEVELOPERS.md.

`tests/example.test.js` prepares the included Hold the Point example, runs it with simulated players until a team wins, and checks for no script errors and no unsupported calls. The example's script also type-checks with no errors against the Portal SDK's own declarations (checked with the portal-rules type-check on one machine, not part of the suite). It has not been run in the real game.

`tests/portal-objective-markers.test.js` checks the objective markers' wording for attackers and defenders, for MCOMs and capture points, that disabled and destroyed objectives are left out, and that a marker sits over an objective in view and is pinned to the right or left edge when it is out of view. How they look on the page has only been checked in a headless render, not in a browser.

## Arcade comparison

Expected behavior is derived from the upstream sources recorded in THIRD_PARTY_NOTICES.md. The tests currently exercise this implementation only; they do not execute PXT or compare live runtimes.

Before asserting parity, run matching fixtures in the Arcade simulator and here. Compare initial position, constant-velocity movement, acceleration, overlapping transparent images, kind-filtered callback argument order, destruction during overlap, and projectile lifespan. Include fractional coordinates, long frames, and velocity changes inside callbacks to characterize the documented differences.

## Browser validation

The production build was served under a sub-path (`/phaser-shooter/`, as GitHub Pages does) and every page and asset returned 200. In headless Chrome the landing page rendered, and the simulator page loaded the Hold the Point example from the static build with its example picker, objective marker and lobby note. That was a one-off check on one machine, not an automated test, and the deployed site itself has not been checked.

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

## Portal UI

`npm test` checks Arcade rectangle clipping, transparent blits, shared indexed/RGBA font pixels, source-over alpha compositing, all nine parent-relative anchors, inward edge offsets, independent text alignment, inherited visibility, recursive deletion, parent-cycle rejection, text clipping, depth, dirty-surface rendering, and reference-coordinate conversion through letterboxing. A renderer test checks pixel upload and resource disposal without Phaser drawing/text APIs.

`tests/prepare-portal.test.js` checks the preparation of a TypeScript script (types and namespaces stripped, the modlib-only import rule, the module's exports) and runs its real exported events in the simulator, checking score changes, a win and message substitution.

Also run `npm run build` and `npm run preview` before release; confirm `dist/licenses/` contains the Microsoft, Phaser, and EventEmitter3 notices. The current unoptimized Phaser bundle exceeds Vite's chunk-size warning threshold.

`tests/portal-project.test.js` checks that an experience folder's files are found: the script (one per folder, or the one with a strings file), the strings file (named after the script, else the only one, else an empty one with a note), the experience export recognised by its contents whatever its name, a map file in its place, case-insensitive names, and plain errors for no script, several scripts, several exports and several map files. Scene conversion (`tools/sdk-convert.mjs`) is tested without the SDK (finding it, the command, running each scene, errors). With the SDK installed it was tried on three SDK example folders: a scene-only folder converted in about a second, a three-scene folder gave three maps, and one scene converted to 487 objects of which 486 matched the map shipped beside it (the last object, a `DeployCam`, differed; not investigated). The folder tool was also tried on a folder holding a converted script and strings with a 28-map export; the maps and settings were read from the export and the script ran on all 28 maps for 30 simulated seconds with no script errors.

## Portal rules runtime

`tests/portal-runtime.test.js` and `tests/portal-simulation.test.js` cover the scheduler (deadline order, repeated waits, disposal), condition states (edge triggered versus every event), `modlib` helpers, variables and math, messages, strict and probe mode, Ongoing ticking before `OnGameModeStarted`, event versus Ongoing rule firing, a script-spawned soldier walking to and capturing a point, neutralize-then-capture and contested points, rules that wait, damage and kill events, and ending the match. They use a small self-contained script and spatial file, not a real experience.

Not covered by the repository's tests: running a full real experience (Conquest, Breakthrough or Rush). During development the Conquest script was run for 240 simulated seconds with the probe: no unsupported calls and no script errors, soldiers captured and neutralized points, tickets bled from 1500, and the timer widget updated. The Breakthrough template was run on each of the 12 maps its SDK folder ships, for up to 2000 simulated seconds with the probe: no unsupported calls and no script errors. The sectors advanced in order, and on 10 of the 12 maps the match had ended by then (most on the sector timer, which is a defender win; the other two were still going at the limit). In earlier runs the attackers took every sector on one map. Forcing every enabled point to the attackers ended the match as an attacker win. `tests/portal-bots.test.js` covers the same flow with an original script (top-up to a cap, one bot sent away every five seconds) and 1, 6 and 12 people. A first run found that `mod.UndeployPlayer` did nothing to a dead bot, so the template's bots were redeployed by the simulator instead of leaving and being replaced, which is now fixed and tested. It also found that a person never deployed when deploying was off at the start and switched on later (the template does this), which is now fixed and tested. The script tops the match up to 36 soldiers with its own bots, so the amount of bot activity depends on how many people are simulated. With the probe's `--humans` option on three maps for 600 simulated seconds: one person gave 145 to 195 bots created and 109 to 159 that left (36 or 37 soldiers throughout), four a team gave 119 to 183 created, sixteen a team (32 people, room for about 4 bots) gave 25 to 34 created, and 32 a team (what the template's own export sets) gave none. All with no script errors and no unsupported calls. These runs are not tests and depend on files outside this repository; who wins depends on the stand-in combat and AI. Nothing here has been compared with the real game: capture timing, movement speed and AI behaviour are estimates.

The Rush template was run on each of the 6 maps its SDK folder ships, with an export built from the template's own export skeleton and those maps (16 a side, the export's capacity), for up to 1800 simulated seconds with no script errors and no unsupported calls. With even teams the defenders won every map within about 3 to 9 minutes, mostly because the attackers die on the way (the stand-in soldiers walk straight at the objective with no cover or path finding); with 16 attackers against 8 or 4 the attackers armed and destroyed every pair and won on 11 of 12 runs, so the arm, defuse, destroy, sector change, win and ticket paths are all exercised. With 4 a team two maps were still unfinished at the limit. Deaths per soldier per minute (about 0.5 to 1.6) are in the same range as in the Conquest and Breakthrough runs on the same combat model. The MCOM events carry no player, as the template expects. These runs are not tests and depend on files outside this repository; who wins is a property of the stand-in AI and combat, not of the script.

`tests/portal-movement.test.js` covers battlefield orders (nearest unheld point, capture, moving on, idling when all are held), soldier velocity and facing, and separation of overlapping soldiers. Those behaviours are assumptions, not compared with the real game.

`tests/portal-map-view.test.js` checks the map view's fit and projection, capture point ownership and progress drawing, soldier drawing, and the controlled soldier's speed. `tests/png.test.js` checks the PNG encoder and UI compositing used by `tools/render-portal-map.mjs`. The `/simulator.html` page itself has not been run in a real browser: during development its modules were checked to be served by the development server, and the headless PNG of a simulated Conquest match (soldiers, capture owners, the script's timer) was inspected by eye. Browser behaviour such as keyboard focus, scaling and frame pacing is unverified.

`tests/portal-combat.test.js` covers: no shooting at teammates or beyond range, an AI soldier stopping to fight and the damage, died and kill events in order, the controlled soldier shooting only while firing and at the nearest enemy, hit chance falling with distance, tracers expiring, respawn of a dead human (undeploy then deployed), spawning at an owned capture point's spawns, and AI redeploying or unspawning according to the spawner. During development a 400-second headless Conquest run with combat showed about 16 to 19 soldiers alive per team, 273 deaths, capture points changing hands, tickets bleeding from 1500 to about 1300 on each side, and no script errors or unsupported calls. That run is not a test, and combat numbers are estimates with no comparison against the real game.

`tests/portal-world-view.test.js` checks that the zoom steps scale to the 1920 px reference by whole factors, the camera follow and 4 px per metre projection (and holding still while the soldier is down), the deathmatch sprites and palette colours on screen, floor versus black outside the combat area, capture flag owner and progress, shot colours, and the HUD widgets' labels. The rendered view was inspected by eye in a headless PNG (floor, sprites, UI layout over the world); the page was not run in a real browser by the author of this change, so scaling, focus and frame pacing are unverified.

`tests/portal-debug.test.js` covers the teleport target lists (nearest first, no self or dead soldiers, capture point letters, owner and progress), teleporting onto a point and next to a player, the capture rules seeing a teleported soldier, immediate respawn, and heal. The HTML Debug panel that renders those lists and handles clicks is not covered by tests and has not been run in a real browser.
