# Bring your own experience

The development match page and the headless tools run **your** Portal experience script on **your** map. This repository ships none of yours or the game's: no Portal scripts, maps or strings from the SDK or the game, no SDK code and no game assets. The one experience it includes is a small original example, [Hold the Point](examples/hold-the-point/), written for this repository: run `node tools/prepare-portal.mjs examples/hold-the-point` to try the simulator without anything of your own. The shooter (`/shooter.html`) needs nothing extra.

Everything here is development-only and local. The prepared output goes to the ignored `local/` folder and is never part of a build.

## What you need

Keep your experience in one folder, as you already do. It needs three files:

| File | What it is |
|---|---|
| Your script, `<name>.ts` | The experience script from your project. It can export helpers, constants, enums and classes beside the event functions (`OnGameModeStarted`, `OnPlayerDeployed` and so on), and its handlers can `await mod.Wait(...)`. The only import supported is `modlib`. |
| Your strings, `<name>.strings.json` | The strings file that goes with it. |
| Your experience export, any name `.json` | The export of your experience: the JSON that holds its rules, its attached maps and its settings. The simulator reads the maps, the team sizes and the experience name from it, and nothing else. |

Other files in the folder (`tsconfig.json` and so on) are ignored. The files are found by name and, for the export, by what is inside it, so the export can be called anything.

The maps come from the first of these that the folder has:

1. your **experience export**;
2. a **map file**, `<map>.spatial.json`;
3. your **Godot scene files** (`.tscn`), converted with your own Portal SDK (Windows only for now). The tool looks for a folder whose name starts with `PortalSDK` (anything may follow, such as `PortalSDK-2.1.2.0`, in any capitalisation) at the root of a drive, in your home folder and in `Documents`; if it finds several it uses the latest version in the name and says so. Set `PORTAL_SDK` to the SDK folder, or pass `--sdk <folder>`, to choose one yourself. It runs the converter that comes with the SDK, using the SDK's own Python, once per scene; nothing from the SDK is copied into this project. A folder with several scenes gets the Map drop-down.

Which map objects you need depends on your script: HQs with infantry spawns, capture points with capture areas, MCOMs, sectors and a combat area for the floor are the ones the simulator uses. Objects it does not know are loaded but do nothing. From the map's own settings it reads whether an MCOM, capture point or HQ starts enabled, who owns an MCOM or capture point at the start, and which team an HQ belongs to; everything else about an object is ignored (see ASSUMPTIONS.md).

## Prepare and run

Needs Node.js 24+ (TypeScript types are stripped with Node's built-in transformer).

```sh
node tools/prepare-portal.mjs <your-folder>
npm run dev
```

Open `/simulator.html` at the address Vite prints. The tool says which files it picked, and tells you plainly if something is missing or ambiguous (no script, several exports, no map). Preparation writes a module into the ignored `local/portal-preview/` folder and leaves your files untouched. Your script and strings stay ordinary files you edit and debug: run the command again after each change (the export is read each time), then reload the page.

- **Naming the files yourself:** `node tools/prepare-portal.mjs <script.ts> <strings.json> --experience <export.json>`, or with a map file in place of an export: `node tools/prepare-portal.mjs <script.ts> <strings.json> <map.spatial.json>`. Team sizes then default to 16 a side.
- **Props:** walls, crates and barriers in the map are drawn as footprints, and are solid for movement and (when tall) for shots, using their sizes from your SDK's model files. This needs your Portal SDK (found the same way as for scenes, or pass `--sdk <folder>`); without one the props are not drawn. The sizes are read when you prepare and nothing from the models is copied.
- **Several maps:** if the export lists several maps in its rotation, the page shows a **Map** drop-down (`map=<n>` in the address picks the one to start with).
- **Several experiences:** add `--name <name>`; the page then opens with `?experience=<name>` after its address (the default name is `experience`).
- **No AI spawners:** an experience that does not spawn its own AI expects people on the teams, so the page fills each team with simulated players (the size from the export, else 16; override it with `?teamComposition.1.humanCapacity=<n>&teamComposition.2.humanCapacity=<n>` or `?mutators.MaxPlayerCount_PerTeam=<n>` on the page address, up to 64). An export that sets the team sizes also fills the teams for an experience that has AI spawners; see [UNSUPPORTED_MODS.md](UNSUPPORTED_MODS.md) for a minimal export. A capacity is a ceiling, not a lobby size, so filling to it makes a *full* lobby: a script that tops its teams up with its own AI (the Conquest and Breakthrough templates do) finds no room and spawns none. The page says who was simulated and why in the line under the roster, and shows how to try a partly filled lobby with the same address options.

## The simulator page

The page follows your soldier from above (the **shooter view**) with your script's own UI drawn over it, plus a stand-in for the game's team-ticket HUD and your health. **Map view** (or **M**) shows the whole map; there the mouse wheel zooms, dragging pans, **0** or **Reset** restores real-time speed and the default zoom, and a right click offers **Teleport here**.

- **Objective markers:** each enabled MCOM and capture point gets a lettered box with a caption such as `ARM 45m`, `DEFEND 0:24 12m` or `CAPTURE 80m`, floating over the objective when it is in view and pinned to the edge of the screen, with an arrow, when it is not. Attackers are told to arm and capture, defenders to defend and defuse. An armed MCOM shows the seconds left on its fuse once in each view: a large red clock under its marker box in the shooter view (in view or pinned to the edge), and the seconds under its box in the map view. The fuse bar over the MCOM in the world also shrinks. The distance is dropped once you are close enough to act on the objective. They are a stand-in for the game's own markers.
- **Move and fight:** **WASD** or the arrow keys move you (about 6 m/s). Hold **Space** or **J** to shoot: the nearest enemy within 60 m is auto-aimed, and with none in range you fire along the way you face.
- **Time:** Pause, Slower and Faster (×1 to ×64), and Restart.
- **Stop server:** stops the development server this page came from (after a confirmation); start it again with `npm run dev`.
- **Zoom:** **Z** / **X**, the mouse wheel or the buttons in the shooter view.
- **Your script's UI:** buttons work with the pointer while the script has UI input mode on, and **E** uses an interact point (a shop, say) you stand at. The UI is drawn with the Arcade bitmap font by default; add `ui=phaser` to the page address for smooth text and gradients drawn by Phaser (the look is a stand-in; the game's own font and colours are not matched yet). In the browser console, `portalDebug.ui()` prints the widget tree (where each widget is drawn, its fill, text, button state and who can see it) and, with `ui=phaser`, `portalDebug.phaser()` prints the Phaser objects, to help work out why a UI looks wrong.
- **Debug panel:** teleport to a capture point, an HQ or next to another soldier (each list nearest first), and **Respawn me** and **Heal me**.

There is no terrain: the map is the experience's objects drawn as markers on the combat area's floor, and soldiers walk straight lines. These are developer conveniences, not Portal behaviour.

## Script notes

Below the match, a **Script notes** panel lists what your script has touched that the simulator does not really do, with how many times: calls it does not support at all, calls it accepts but ignores (sound, music, scoreboard, world icons, effects and similar), things it tolerated with a stand-in, and any errors the script threw. A script with nothing to report shows no panel. Use it to tell what is real in the simulation and what is not.

## Trust

A prepared script is ordinary JavaScript that runs in the page and in Node. **It is not sandboxed.** Prepare only scripts you wrote or trust.

## Check what the simulator supports

```sh
node tools/probe-portal.mjs <script.ts> <strings.json> <map.spatial.json> [seconds] [soldiersPerTeam] [--humans=<team 1>,<team 2>]
```

The probe runs the script headlessly and lists every `mod` function it calls that the simulator does not implement, plus any script errors. Add `--humans=4,4` to play it like the page, with that many people a team, and see how many AI soldiers the script spawned and replaced (a script that fills the match with its own bots does so only when the teams are not already full of people). That tells you what a script needs before you try it on the page. Many calls for sound, music, scoreboards, world icons, effects, vehicles and equipment are accepted and ignored; the list is in `src/portal/api.js`.

To see a match without a browser:

```sh
node tools/render-portal-map.mjs [seconds] [out.png] [--overview] [--follow-nearest-fight]
```

## If you built your experience with blocks

The simulator runs TypeScript, so a block-built experience has to be converted first. [portal-rules](https://github.com/bzdrone/portal-rules) is a separate, unofficial community tool by the same author that does this: it turns an exported block experience into a TypeScript script and a strings file, in the browser at [bzdrone.github.io/portal-rules](https://bzdrone.github.io/portal-rules/) or with its command line. Its README explains the export steps, and warns that the conversion is not guaranteed complete, so review the script before relying on it. Then follow the steps above with the files it gives you: put them in one folder with your export. This project does not depend on it.

## What to expect

The template modes should work. For an older mod, or one from the SDK's `unsupported` folder, see [UNSUPPORTED_MODS.md](UNSUPPORTED_MODS.md).

The simulator is based mainly on behaviour inferred from the official template modes (Custom Conquest, Breakthrough and Rush), with guesses where those say nothing, so it will differ from the real game. Capture times, movement speeds, combat and AI choices are estimates; see [ASSUMPTIONS.md](ASSUMPTIONS.md) for each one and its status. There is no terrain, navigation, vehicles or audio. If something behaves differently from what you see in the real game, that is useful to know.

## Keep your files private

`local/` is git-ignored. Do not commit or redistribute scripts, maps or strings that are not yours to share, including samples that came with the Portal SDK, and do not copy them into the tests. The tests use small hand-written fixtures for that reason.
