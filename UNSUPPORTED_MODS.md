# Running older or unsupported mods

Two kinds of experience go through the simulator, and they are treated differently:

- **Template modes** (Custom Conquest, Breakthrough and Rush). Their calls are the ones the simulator is built and tested around, so they **should work**. If one does not, that is a bug.
- **Everything else**: the mods in the SDK's `unsupported` folder, mods that were developed against an earlier version of the API, and mods nobody has kept up to date. There is **no promise** here. This page describes how to make a real attempt, what to expect, and how to move a mod from "does not run" towards "runs well enough to check its rules".

Start with [PREPARING_EXPERIENCES.md](PREPARING_EXPERIENCES.md) if you have not run an experience in the simulator before. [SCOPE.md](SCOPE.md) says what is supported, and [ASSUMPTIONS.md](ASSUMPTIONS.md) lists what is guessed.

## 1. Point the tool at the mod's folder

The SDK's `unsupported/<Mod>/` folders already have the layout the tool wants: the script (`<Mod>.ts`), its strings (`<Mod>.strings.json`) and the map as Godot scene files (`.tscn`).

```sh
node tools/prepare-portal.mjs <your-sdk>/unsupported/Vertigo
npm run dev
```

Open `/simulator.html`. The tool only reads the folder; it writes into the ignored `local/` folder. The scenes are converted with your own Portal SDK, which the tool finds by itself (see the guide for where it looks). A folder that also holds an experience export or a `.spatial.json` uses those for the map instead.

### A minimal experience JSON

Some mods expect a particular player setup that only the experience export states, such as how many people are on each team. The tool never writes into the SDK's folders, so copy the script, strings and map file into a folder of your own and add a small export beside them. It only needs the settings the mod depends on:

```json
{
  "name": "My Mod",
  "mutators": {},
  "mapRotation": [],
  "teamComposition": [
    [1, { "humanCapacity": 4, "aiCapacity": 0, "aiType": 0 }],
    [2, { "humanCapacity": 0, "aiCapacity": 0, "aiType": 0 }]
  ],
  "gameMode": "ModBuilderCustom",
  "attachments": []
}
```

Name it anything ending in `.json` (not `.strings.json` or `.spatial.json`). When it sets the team sizes, the simulator fills each team with simulated players to those sizes, even when the mod spawns its own AI. Without it the simulator only fills teams for mods with no AI spawners. To try a different setup without editing the file, add the export's own names to the page address, for example `?teamComposition.1.humanCapacity=4&teamComposition.2.humanCapacity=0` or `?mutators.MaxPlayerCount_PerTeam=8`. When you get a mod running, add what its export needs to its section below.

## 2. Check the script still matches the API

If a mod was written for an earlier version of the API, the first question is whether its calls still exist. Type-check the script against the SDK's current declarations (`code/types/mod/index.d.ts`) before you try to simulate it.

With the [portal-rules](https://github.com/bzdrone/portal-rules) tool installed, from its folder:

```sh
npm run typecheck:out -- <your-sdk>/unsupported/Vertigo/Vertigo.ts
```

It prints `0 errors`, or the TypeScript errors with their codes. The SDK's folders also carry a `tsconfig.json` that points at its typings, so TypeScript run inside the SDK should check them in place; I have not tried that route.

What the answer means:

- **Errors such as "Property 'X' does not exist on type 'typeof mod'"**: the API changed under the mod. Fix those calls first (rename them, or replace them with their current form). The simulator can only run calls that exist.
- **0 errors**: the script still matches the API. Anything that goes wrong in the simulator is then about what the simulator does not simulate yet, not about the mod being out of date.

All six scripts in the SDK's `unsupported` folder (Besieged, BombSquad, Exfil, Skirmish, Vertigo, WarFactory) type-check with 0 errors against SDK 2.1.2.0, and so do the 17 example mods in `GodotProject/mods`. They use the current weapon API (weapon packages, `AddEquipment`, inventory slots). The SDK's documentation does not say what "unsupported" means, so this is what the folder holds today, not a rule: a mod written for an earlier SDK, with calls since removed, is exactly what this step finds.

Two cautions about what the check cannot see. First, a deprecated function still compiles: the declarations mark `SetWorldIconPosition`, `AllPlayers`, `AllCapturePoints` and `AllVehicles` as `@deprecated`, and TypeScript does not turn that into an error (search the declarations for `@deprecated` if you want to know). Second, a function can be declared yet behave differently in the game; only the game shows that.

### Check the assets too

Old mods can also lean on prefabs, sounds and effects that have since gone. The compiler covers the names a script uses live (sound, effect and spawnable-object names are enums in the same declarations), but not the map. For the map, check that every prefab the scene instances still exists under the SDK's `GodotProject`, that each object type is still in `FbExportData/asset_types.json`, and that an object's properties are still ones its asset type declares.

For the nine scenes of the six `unsupported` mods (SDK 2.1.2.0) none of those checks found a problem: no missing prefab file, no unknown object type, and the only properties the current asset types did not declare were Godot editor bookkeeping (`visible`, `metadata/_edit_group_`, `metadata/_edit_lock_`). Something the compiler cannot see is commented-out code: Besieged has commented-out sound calls (`SoundEvents3D.Alarm_Start`, `SoundEvents2D.NewObjectiveGiven`) and Skirmish has commented-out gadget entries (`MiscGadgets.SoftArmor`, `WeaponCallin`) whose names are no longer in the declarations. That looks like the authors switching off things the API dropped, so read the comments of an old mod as a hint of what changed.

## 3. Run it and read the Script notes

Below the match, the **Script notes** panel lists what the script touched that the simulator does not really do. Each kind needs a different response:

| Section | What it means | What to do |
|---|---|---|
| **Errors** | The script threw. The rule that failed stopped at that point. | Read the message. "Cannot read properties of undefined" usually means a call in *Not supported* returned nothing and the script used the result. |
| **Not supported** | Called, but not simulated at all: it did nothing and returned nothing. | If the script's logic depends on it, the simulation diverges there. Either add support (section 5), or leave it and judge the rest. |
| **Ignored** | Accepted but has no effect here (sound, music, effects, world icons, scoreboard and so on). | Nothing. These are cosmetic. |
| **Tolerated** | The simulator carried on with a stand-in, for example a UI widget or map object the script looked up that does not exist. | Check the map really has the objects the script expects. Many of these usually mean the wrong map or no map. |

For a quick headless look without the browser:

```sh
node tools/probe-portal.mjs <script.ts> <strings.json> <map.spatial.json> 60
```

It lists every call the simulator does not implement, and the script errors.

## 4. What to expect: the SDK's `unsupported` examples

A snapshot, from running each folder as in section 1 for 90 simulated seconds on its first map, against SDK 2.1.2.0 and this version of the simulator. It will go stale; rerun it before relying on it.

| Mod | Maps | Result | Not supported |
|---|---|---|---|
| Besieged | 1 (shipped map file) | Runs, no errors. Only the controlled soldier was alive after 90 s (not investigated). | none |
| BombSquad | 3 scenes | Runs. One error, an undefined result read as an object, most likely from a call in the next column. | `IsInventorySlotActive`, `MoveObjectOverTime`, `EnableInteractPoint`, `EnableUIInputMode`, `AddUIButton`, `SetInventoryAmmo`, `SetInventoryMagazineAmmo`, `AddUIIcon` |
| Exfil | 1 scene | Runs, no errors. | `EnablePlayerDeploy`, `HasEquipment`, `EnableAllInputRestrictions`, `EnableInteractPoint`, `SetRedeployTime` |
| Skirmish | 1 scene | Runs, no errors. Many map lookups tolerated. | `EnableUIButtonEvent`, `AddUIButton`, `EnableInteractPoint` |
| Vertigo | 1 scene | Runs, no errors. Mostly UI. | `GetRoundTime`, `SetFriendlyFire`, `EnableAreaTrigger` |
| WarFactory | 1 scene | Runs, no errors. | `EnableInteractPoint` |

"Runs" means it started, ran its rules and stayed up. It does not mean the experience plays the way it does in the game.

Two problems this exercise turned up, both fixed: a script that loops on `mod.Wait(0)` used to hang the simulator, and a script that uses more than two teams used to crash it. If a mod hangs or crashes the simulator itself (as opposed to its own script erroring), that is a simulator bug worth reporting.

The calls most of these mods lean on, and the ones to add first: `EnableInteractPoint` (4 of 6), `Kill` (3 of 6) and `AddUIButton` (2 of 6).

## 5. Moving a mod further

1. **Count first.** Run the mod and list the *Not supported* calls. Note which ones its logic depends on.
2. **Add support only where it matters.** [SCOPE.md](SCOPE.md) has the rule: real scripts call it, and its return value or the game state it changes matters to logic. Cosmetic calls are added to the ignored list in `src/portal/api.js` instead.
3. **Write it down.** A new behaviour goes into [ASSUMPTIONS.md](ASSUMPTIONS.md) as a guess, with a test beside the code. It becomes observed only with a note on how it was seen in the game.
4. **Keep the map honest.** A mod that needs map objects the converted map lacks will misbehave however well its calls are supported. Use the experience export, or the right scene, for that mod.

## What this will not do

It will not make an out-of-date mod correct, and it does not tell you whether a mod is fun or balanced. It checks rules, scoring and UI flow against a stand-in for the game. If a mod depends on vehicles, physics, terrain or exact weapon behaviour, the simulator cannot say much about it.

## Notes per experience

What is known about each mod, beyond what the Script notes show. Add a section when you get one running or learn what it expects.

### Besieged

A wave-based co-op mode: human players hold a position against waves of AI enemies, with a buy station, cash and a limited pool of redeploys.

- **Players it expects:** four humans on team 1 and none on team 2. `OnGameModeStarted` waits in a loop until `minimumInitialPlayerCount` (4) humans have joined; only players that are not AI count, from `OnPlayerJoinGame`. The enemies are AI: any AI soldier that joins is moved to team 2 by the script, and the waves are spawned from its AI spawners with `SpawnAIFromAISpawner`.
- **Minimal export:** `teamComposition` of `[1, { "humanCapacity": 4, "aiCapacity": 0, "aiType": 0 }]` and `[2, { "humanCapacity": 0, "aiCapacity": 0, "aiType": 0 }]`, a name and an empty `mapRotation` (the map file supplies the map). Put it beside a copy of the script, strings and `.spatial.json`. With that the simulator fills team 1 with you and three simulated players, the script starts, and the first wave spawns.
- **Why it sat idle without it:** the page only adds simulated players for experiences with no AI spawners, and Besieged has 48. With one human it waits for four forever. It also needs the deploy calls (`EnableAllPlayerDeploy`, `DeployPlayer`) to do something, which they now do.
- **Backfill AI:** in the game, backfill AI fill open player slots until a real player joins and takes the place, which is useful for testing with one human and three AI that act like players. The export's `aiType` per team is believed to choose it (every template uses 0; the SDK READMEs call the default AI "backfill/static" and say it fills at most 12 slots). The simulator does not model it: the simulated players stand in, and count as human to the script. What each `aiType` value means, and whether the game's backfill soldiers count as AI to `OnPlayerJoinGame`, is not confirmed.
- **Map:** it ships a map file for Aftermath and scenes for Aftermath and Abbasid. A `.spatial.json` beside the script is used first.
- **The shop:** stand at the buy station (the interact point with ObjId 1, a cash register on the map) and press E. The script opens a tabbed shop (guns, gadgets, ammo, upgrades) built from containers, buttons, text and weapon and gadget images, and turns UI input mode on: click an item to buy it, the red X to close. In the simulator, weapon and gadget images are labelled boxes (no game art) and the font is blockier than the game's. Teleport to the buy station from the debug panel's point list, or run `portalDebug.ui()` in the browser console to print the widget tree (names, where each widget is drawn, fills, text, button states and who can see it).
- **Last run:** the minimal export starts the match and the first wave; the shop opens at the buy station, an item button click bought a $100 item (cash $1000 to $900), with no errors and no unsupported calls. Ignored calls: weapon packages and attachments, equipment, world icons and the scoreboard. Later waves, combat balance and what each item does (equipment is not simulated) have not been checked.
