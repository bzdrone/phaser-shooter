# Scope

What this project does, what it does not, and how we decide what to add. The Portal simulator is the part with the most to decide; the shooter and the pizza demo are small by design.

## The promise

Run **your TypeScript experience script** on **your map** with simulated players, so you can check its **rules, scoring, UI flow and logic** quickly while you debug. It is a stand-in for the real game, not a replacement: it makes no claim about balance, feel or exact behaviour. Where it guesses, [ASSUMPTIONS.md](ASSUMPTIONS.md) says so.

You bring your own script, strings and experience export. The repository ships none of them and none of the Portal SDK. Converting a block-built experience to TypeScript is a separate tool ([portal-rules](https://github.com/bzdrone/portal-rules)), not part of this project.

## What is supported

Tested, and listed in ASSUMPTIONS.md with its status:

- Events, `Ongoing` rules, handlers that wait, variables, arrays, math, messages, `modlib` helpers
- UI text and containers, with parent-relative layout, anchors, depth, visibility and alpha
- Teams, soldiers, AI spawners and scripted AI orders, deploy, death, kills and scoring, ending a match
- Capture points, MCOMs, sectors and HQs, read from your map (from your experience export, a map file, or Godot scenes converted with your own Portal SDK)
- Simulated players for experiences that expect people on the teams, with team sizes and maps read from your experience export
- A **Script notes** panel that tells you what your script touched that the simulator does not really do

## Template modes and other mods

The **template modes** (Custom Conquest, Breakthrough and Rush) are the core: their calls are what the simulator is built and tested around, and they should work on every map their templates ship with. Other mods, such as the SDK's `unsupported` examples or mods written against an earlier API, are **best effort**: [UNSUPPORTED_MODS.md](UNSUPPORTED_MODS.md) says how to attempt them and what to expect.

## Best effort

Accepted and ignored, and shown in Script notes so you can see them: sound, music, VFX, world icons, scoreboard, equipment, AI aim toggles, and similar presentation calls. If your script's logic depends on one of these, the simulation will not match the game there.

## Added when real scripts need it

A `mod` function is added only when both hold:

1. **Evidence:** real experience scripts call it. We count calls across example and user scripts; the most frequent come first.
2. **It matters to logic:** its return value is used, or it changes game state a script can observe. Purely cosmetic calls stay ignored.

The current candidates, from the SDK's own examples: UI buttons, object movement and transforms, spawn mode, and player movement multipliers.

## Out of scope

- Real Battlefield terrain, navigation, physics, vehicles and aircraft
- Audio, networking and anti-cheat
- Balance, weapon feel and exact combat numbers (combat is a simple stand-in)
- Exact visual parity with Portal's UI (fonts, blur and scaling are approximations in both UI renderers: the default Arcade-derived one and the optional Phaser one, `?ui=phaser`)
- Running blocks natively (use portal-rules to convert them first)
- Screen-reader support in the games and demos: they follow MakeCode Arcade, which has none
- Platforms other than Windows for converting Godot scenes (the rest runs wherever Node does)
- Any claim of compatibility beyond what is tested

## Bundled experiences

These are **bundled**: each is playable in the browser on the project's GitHub Pages site with nothing to install, as well as locally with `npm run dev`. Only bundled experiences run on the site. Your own experience (script, strings and map or export) is prepared and run locally, as described in [PREPARING_EXPERIENCES.md](PREPARING_EXPERIENCES.md); nothing you own is uploaded or hosted. Bundled experiences are also supported: each is kept working, a change that breaks one is a bug, and each has automated tests.

| Experience | What it is | Covered by |
|---|---|---|
| **Deathmatch** (`shooter.html`) | Arcade Shooter's deathmatch ported onto the Arcade-derived core: you and a bot teammate against two bots, first to ten eliminations, with its Portal-style HUD | `tests/shooter.test.js`, `tests/tilemap.test.js`; an optional real-browser check (`tools/check-shooter-browser.mjs`) |
| **Hold the Point** (simulator example) | A small original Portal experience (script, strings and map) that runs in the simulator | `tests/example.test.js` |
| **Chase the Pizza** (`pizza.html`) | The MakeCode Arcade tutorial ported onto the same core, as a compatibility check | `tests/pizza.test.js` |

Supported means kept working and tested here. It does not mean validated against the real Arcade simulator or Battlefield Portal: see [VALIDATION.md](VALIDATION.md). Growing the deathmatch into a functional superset of Arcade Shooter is a long-term direction recorded in [PLAN.md](PLAN.md), not a promise.

## How the scope is kept honest

- Every guess lives in ASSUMPTIONS.md, with a status: guess, inferred, limitation or observed.
- A behaviour moves to **observed** only with a note on how it was seen and a test.
- New evidence (a real-game observation, an odd run, a new template or SDK version) is used to question existing rows, not only to add new ones: see "Questioning assumptions" in ASSUMPTIONS.md.
- If something in this file stops being true, change it here first.
