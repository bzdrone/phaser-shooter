# Bring your own experience

The development match page and the headless tools run **your** Portal rules script on **your** map. This repository ships none: no scripts, maps, strings, SDK code or game assets. If you only want to try the project, start with the shooter (`/shooter.html`) described in the README; it needs nothing extra.

Everything here is development-only and local. The prepared output goes to the ignored `local/` folder and is never part of a build.

## Get your files

Use the [portal-rules web page](https://bzdrone.github.io/portal-rules/), an unofficial community tool by the same author. Export your experience from the Portal web builder (its README explains how), drop the export on the page, and download:

| File | What it is |
|---|---|
| `<name>.ts` | Your rules, converted to a TypeScript script. |
| `<name>.strings.json` | The script's strings. |
| `<name>.spatial.json` | The map's objects (capture points, HQs, spawn points, combat area and so on). Offered when the export contains a map. |

Nothing is uploaded; the page runs in your browser. Its README warns that the conversion may be incomplete, so review the script before relying on it.

Which map objects you need depends on your script. A Conquest-style experience needs HQs with infantry spawns, capture points with capture areas, and a combat area for the floor. Objects the simulator does not know are loaded but do nothing.

## Prepare and run

Needs Node.js 24+ (TypeScript types are stripped with Node's built-in transformer).

```sh
node tools/prepare-portal.mjs <script.ts> <strings.json> --map --experience <your-export.json>
npm run dev
```

`--experience` is optional. Give it the experience export you converted (the same file you dropped on the web page) and the simulator reads three things from it: the maps (so the spatial file argument can be left out), the team sizes and the experience name. If the experience has several maps in its rotation, the page shows a Map drop-down to switch between them (`map=<n>` in the address picks one to start with). That is all it takes from the export; the rules and every other setting are ignored. Without it, or for anything the export does not say, the defaults apply (16 players a side), and you must give a spatial file after the strings file.

To keep several experiences side by side, add `--name <name>`; the page then opens with `?experience=<name>` after its address. An experience with no AI spawners (Rush, for example) expects people on the teams, so the page fills each team with simulated players (the size from the export, else 16; add `players=<n>` to the page address to change it, up to 64). Open the match page at the address Vite prints (the README names the page). Preparation writes a module into the ignored `local/portal-preview/` folder and leaves your inputs untouched. The script and strings stay separate files so you can edit and debug them: run the command again after each change (the export is read each time), then reload the page.

## Script notes

Below the match, a **Script notes** panel lists what your script has touched that the simulator does not really do, with how many times: calls it does not support at all, calls it accepts but ignores (sound, music, scoreboard, vehicles and similar), things it tolerated with a stand-in, and any errors the script threw. A script with nothing to report shows no panel. Use it to tell what is real in the simulation and what is not.

## Trust

A prepared script is ordinary JavaScript that runs in the page and in Node. **It is not sandboxed.** Prepare only scripts you wrote or trust.

## Check what the simulator supports

```sh
node tools/probe-portal.mjs <script.ts> <strings.json> <map.spatial.json> [seconds] [soldiersPerTeam]
```

The probe runs the script headlessly and lists every `mod` function it calls that the simulator does not implement, plus any script errors. That tells you what a script needs before you try it on the page. Many calls for sound, music, scoreboards, vehicles and equipment are accepted and ignored; the list is in `src/portal/api.js`.

To see a match without a browser:

```sh
node tools/render-portal-map.mjs [seconds] [out.png] [--overview] [--follow-nearest-fight]
```

## What to expect

The simulator is based mainly on behaviour inferred from the official template modes (Custom Conquest, Breakthrough and Rush), with guesses where those say nothing, so it will differ from the real game. Capture times, movement speeds, combat and AI choices are estimates; see [ASSUMPTIONS.md](ASSUMPTIONS.md) for each one and its status. There is no terrain, navigation, vehicles or audio. If something behaves differently from what you see in the real game, that is useful to know.

## Keep your files private

`local/` is git-ignored. Do not commit or redistribute scripts, maps or strings that are not yours to share, including samples that came with the Portal SDK, and do not copy them into the tests. The tests use small hand-written fixtures for that reason.
