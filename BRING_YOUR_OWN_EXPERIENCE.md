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
node tools/prepare-portal.mjs <script.ts> <strings.json> <map.spatial.json> --map
npm run dev
```

To keep several experiences side by side, add `--name <name>`; the page then opens with `?experience=<name>` after its address. An experience with no AI spawners (Rush, for example) expects people on the teams, so the page fills each team with simulated players (16 by default; add `players=<n>` to the page address to change it, up to 64). Open the match page at the address Vite prints (the README names the page). Preparation writes a module into the ignored `local/portal-preview/` folder and leaves your inputs untouched. Run it again whenever the script or map changes, then reload the page.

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
