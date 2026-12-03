# Driver games

The games, experiences and compatibility targets whose needs decide what this project supports. A capability is added when one of these needs it (see [SCOPE.md](SCOPE.md)); a game on this list is a test case, not a promise that it runs.

Only games and targets on this list are named in this repository's tracked files, commit messages, tests and comments. Anything else that informed the work is described by what it needs ("a mode with runtime-spawned walls"), not by name. Adding a game here is a deliberate decision, made before it is named anywhere else.

## Compatibility target

| Target | What it drives |
|---|---|
| MakeCode Arcade | The core is a selective port of Arcade's game library, so what Arcade creators already know keeps working: sprites, kinds and overlaps, tilemaps and the camera, the score and countdown display, the game over screen, and image drawing. |
| Deathmatch (a port of this project's own Arcade Shooter) | A bundled, supported experience (see SCOPE.md). It drives the shooter engine, the Portal-named API layer and the Portal-style HUD that the simulator reuses. |

**Image drawing.** Arcade code draws with lines, rectangle outlines, circle outlines, filled circles, filled rectangles, text and transparent images. The shape primitives (lines with Arcade's endpoint, tie-break and clipping rules, rectangle and circle outlines, filled circles) are ported so that Arcade-style drawing code, and the Portal UI drawn on the same layer, behave as Arcade creators expect. Their tests use source-derived examples; they do not compare pixels with a running Arcade simulator. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the upstream sources and [VALIDATION.md](VALIDATION.md) for what is checked.

This is a port of selected behaviour, not full PXT or source compatibility.

## Template modes

The core. Their calls are what the simulator is built and tested around, and they should work on every map their templates ship with.

| Game | Source |
|---|---|
| Custom Conquest | Portal SDK template |
| Custom Breakthrough | Portal SDK template |
| Custom Rush | Portal SDK template |

## Unsupported modes

Best effort. See [UNSUPPORTED_MODS.md](UNSUPPORTED_MODS.md) for how to run them and what is known.

| Game | Source |
|---|---|
| Besieged | Portal SDK `unsupported` folder |
| BombSquad | Portal SDK `unsupported` folder |
| Exfil | Portal SDK `unsupported` folder |
| Skirmish | Portal SDK `unsupported` folder |
| Vertigo | Portal SDK `unsupported` folder |
| WarFactory | Portal SDK `unsupported` folder |

None of their scripts, maps, text or assets are included here; you run them from your own copy of the SDK.
