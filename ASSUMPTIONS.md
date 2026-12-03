# Assumptions

The Portal simulation is built from inferred and guessed behaviour, then corrected as differences from the real game are observed. This file records what is not yet known, so a guess is never mistaken for a fact. It covers the simulated Portal match (`src/portal/`). Arcade-derived behaviour is tracked in THIRD_PARTY_NOTICES.md and VALIDATION.md.

## Status

- **guess**: invented to make something run. No evidence either way.
- **inferred**: read from how existing experiences and scripts use the API (not measured here). Likely right, not confirmed.
- **limitation**: deliberately not simulated.
- **observed**: seen in the real game. Say how, and name the test that locks it in.

## How to use this file

- When you add or change a guessed behaviour, add or update its row. Describe the behaviour; the current numbers live in the code.
- When the real game differs, fix the code beside the row, change the status to **observed** with a short note on how it was seen, and add a test.
- Keep rows short. Rationale and design discussion belong in PLAN.md.

## Questioning assumptions

Any row can be wrong, including an **inferred** one and one a test already locks in: a test records the current guess, not the truth. Treat new evidence as a reason to re-read the rows it touches, not only to add new ones.

- **Evidence worth acting on**, strongest first: something observed in the real game; a script that behaves oddly in the simulator (stalls, never ends, a count that is zero or never changes, one team always winning); a new or updated template, driver game or SDK version; a creator's report; a test that has to be bent to pass.
- **When it arrives**, find the rows it touches (search by function name or file), say what the evidence is and where it came from, and decide: it *confirms* the row (keep it; move to **observed** only if the real game showed it), it *contradicts* it (fix the code, the test and the row together, and say what changed), or it leaves the question *open* (add a note or a new row). A surprising result that no row explains means a row is missing.
- **Say what an inferred row rests on**: the template or SDK version, or the script and call it was read from, so it can be rechecked when that changes.
- **Do not let a guess harden** because it is old, convenient or passes its tests. When a test only encodes a guess, say so in the row.
- Keep the outcome in the row and the history in the commit message; do not add progress logs here.

## Rules runtime

| Behaviour | Current guess | Where | Status |
|---|---|---|---|
| Ongoing rules fire when their condition becomes true, per object; event rules fire on every matching event | edge triggered vs not | `modlib.js` | inferred |
| Ongoing rules tick once before `OnGameModeStarted` | scripts initialise variables in an Ongoing rule that `OnGameModeStarted` reads | `simulation.js` `start` | inferred |
| An event handler that waits (`await mod.Wait(...)`) | the match carries on without it: `start` and deploys return once the handler's first stretch has run, and the wait finishes as simulated time passes | `simulation.js` `dispatch` | inferred (hand-written scripts do this routinely) |
| `mod.Wait(0)` (or any wait shorter than a frame) | waits one frame, about 1/30 s, so a loop on `Wait(0)` lets time move | `scheduler.js` | inferred (a script that loops on `Wait(0)` would otherwise hang the simulator) |
| Teams | any id from 0 to 31 exists once asked for; `mod.SetTeam` with something that is not a team is ignored and recorded | `world.js`, `api.js` | guess |
| A rule continues after `mod.Wait` on the simulated clock; a call to another subroutine is not awaited by its caller | virtual-time scheduler | `scheduler.js`, `host.js` | inferred |
| A variable that was never set | reads as 0 | `core-api.js` | guess |
| Message text (a string argument to `mod.Message`, or world-icon text) | a plain string is shown as it is; a `stringkeys` key is read from the strings file, and a missing key throws | `core-api.js` `messageText` | limitation: a text value that is not in the strings file (the real game shows it as Unknown) is accepted here, so a script that builds text at runtime passes the simulator and shows Unknown in the game. TODO: catch text arguments that are not defined in the strings file |
| Reading the position or rotation of a missing object (for example `ClosestPlayerTo` for a team with nobody alive) | origin, recorded in `host.warnings` | `api.js` | guess |
| `AllPlayers` | includes soldiers that are not deployed | `world.js`, `api.js` | guess |
| Looking up a UI widget that does not exist (yet) | returns a detached widget, so later updates do nothing; recorded in `host.warnings` | `ui.js`, `simulation.js` | guess |
| Array helpers and `CountOf` on a variable that was never set (reads as 0) | treated as an empty array | `modlib.js`, `core-api.js` | guess |
| Many `mod` calls (sound, music, scoreboard, vehicles, equipment, effects, VFX, AI aim toggles, damage factors, `AIForceFire`) | accepted and ignored | `api.js` `ACCEPTED_AND_IGNORED` | limitation |
| `mod.SpawnObject` | returns the object itself, which the script passes to `mod.UnspawnObject`, `mod.SetObjectTransform` and the calls that act on it (the SDK's examples do this; it is not documented that the result is an object rather than an id) | `simulation.js` `spawnObject`, `api.js` | inferred (SDK examples) |
| A spawned interact point, AI spawner or world icon | is found by `mod.GetInteractPoint`, `mod.GetSpawner`, `mod.GetWorldIcon` with `mod.GetObjId`, and an interact point can be used; their ObjIds start at 100000. That the real game lets scripts spawn an AI spawner and then spawn bots from it is not confirmed | `world.js` `addRuntimeObject`, `api.js` | guess |
| A spawned prop (a wall, a floor tile) | gets a footprint from its model's size times the spawn's uniform scale (only `scale.x` is read), at its position with no rotation applied; solid when at least 0.3 m tall, cover when at least 1 m. A type whose size is unknown (it is not in the map and the script does not name it as `mod.RuntimeSpawn_*.<Type>`) is not drawn and has no collision, and is reported once; effect and sound objects (names starting `FX_`, `SFX_` or `VFX_`) are not props and are not reported | `simulation.js` `spawnObject`, `props.js` | guess |
| A model whose origin is not at the middle of its box (a floor tile with its origin at a corner) | its footprint is placed by the offset between its origin and the middle of its box, read from the model | `model-sizes.mjs`, `props.js` | inferred (the model files) |
| `mod.SetObjectTransform` on a spawned or placed object | moves it at once (position and rotation); a prop's footprint follows. `mod.SetWorldIconPosition` does the same | `simulation.js` `setObjectTransform` | guess |
| `mod.UnspawnAllAIsFromAISpawner` | every bot made by that spawner leaves the game now (with `OnPlayerUndeploy` and `OnPlayerLeaveGame`) and its pending spawn requests are dropped | `simulation.js` `unspawnAllAIs` | guess |
| World icons | `mod.SetWorldIconText`, `SetWorldIconColor`, `SetWorldIconImage`, `SetWorldIconOwner` and the two `EnableWorldIcon*` calls are kept on the icon; the gameplay view draws an icon whose image is switched on as a cross in the nearest palette colour, with its text beside it when the text is on, and an enabled interact point as a small yellow ring. Real icons are seen through walls at any distance; the simulator draws them only inside the view. The image shape and owner are not shown | `api.js`, `world-view.js` `drawMarkers` | guess |
| `mod.Heal` | adds health up to the soldier's maximum; a dead soldier is not healed; vehicles are not simulated | `api.js` | guess |

## Objectives and deployment

| Behaviour | Current guess | Where | Status |
|---|---|---|---|
| Default capture time, neutralisation time and maximum capture multiplier | 10 s, 10 s, 1 (scripts normally set all three) | `capture.js` | guess |
| Capture progress | one team alone on a point makes progress, a contested or empty point does not change, progress speeds up with numbers up to the multiplier, a partly neutralised point recovers for its owner | `capture.js` | guess |
| MCOMs | an MCOM is defended by its starting owner (the map's `StartingOwnerTeamID`, Team2 when it says nothing) and attacked by every other team; an enabled MCOM is armed by an attacker who stays within 4 m for 4 s with no defender near, burns a fuse (30 s unless the script sets it), is defused by a defender who stays near for 4 s, else is destroyed; MCOMs start enabled unless the map says `Enabled` false | `mcom.js` | guess (the roles are inferred from the Rush template; that Team2 owns an MCOM by default is the editor's default, and no shipped map changes it) |
| The player on `OnMCOMArmed`, `OnMCOMDefused` and `OnMCOMDestroyed` | not given: the events carry the MCOM only, and a script that wants to know who armed it has to track that itself | `mcom.js` | inferred (the Rush template tracks armers itself and its notes say the game gives no player on these events) |
| Where a simulated defender stands in an MCOM mode | on a ring about 15 m from an MCOM that is not armed (not on top of it), and closes in to defuse once it is armed; attackers walk up to it. Standing on it left a defender within the 4 m that stops arming, so attackers almost never armed | `simulation.js` `moveSoldier` | guess (the 15 m is the distance the Breakthrough template's own defend orders keep, 15 to 25 m; the lethality of the simulated combat per soldier is the same in Conquest, Breakthrough and Rush, so the stand-in AI is the part that differs) |
| Which MCOM a simulated player heads for | the players of a team spread over the enabled MCOMs by weight instead of all taking the nearest one: a defending team puts weight 3 on an armed MCOM and 1 on one not armed (most go to defuse, the rest hold the other), an attacking team puts 1 on one still to arm and 0.5 on an armed one (most go to arm, some protect it); each goes to the MCOM with the smallest share so far for its weight, the nearest on a tie. The plan is kept until the MCOMs' states or the team's players change | `simulation.js` `mcomAssignments` | guess (a stand-in for people choosing; the weights are not from the game) |
| Capture area | a polygon on the ground plane, height ignored | `capture.js`, `world.js` | guess |
| Which HQ a team uses and where it spawns | the HQ whose ObjId equals the team id, at its first infantry spawn | `simulation.js` `spawnPosition` | inferred |
| Which HQ a team starts at | the team's first enabled HQ. An HQ's team is the one a script gave it with `mod.SetHQTeam`, else the map's `Team` property, else a `TEAM_<n>` name, else the ObjId (1 or 2, or 3xx and 4xx) | `simulation.js` `hqTeam`, `api.js` | inferred (the shipped maps set `Team` to Team2 on exactly the 4xx HQs and leave the default on the 3xx ones, matching the names and ids; both templates hand HQs over with `SetHQTeam`) |
| What a map file says about its objects | a map lists a property only when it differs from the editor's default. The simulator reads: an MCOM's `Enabled` and `StartingOwnerTeamID`, a capture point's `Enabled` and `InitialOwner` (the Breakthrough maps start their points as Team2's, fully owned), and an HQ's `HQEnabled` and `Team`. Everything else (tactical advice for AI, camera settings, outlines, `RequiresCarriableToArm`) is ignored | `world.js` `teamIdOf`, `capture.js`, `mcom.js`, `simulation.js` | inferred (the editor's object definitions and the shipped maps) |
| Where a soldier deploys | a random infantry spawn of a capture point its team owns, else the HQ | `simulation.js` `deployPosition` | guess |
| Respawn delay | a few seconds (5 s) | `simulation.js` | guess |
| `mod.EnableAllPlayerDeploy(false)` | players (not AI) do not deploy at the start of the match and do not redeploy until it is switched back on or the script calls `mod.DeployPlayer`; switching it on or off replaces any per-player setting. A person who never deployed (it was off at the start) deploys as soon as it is on, with no delay, because the real game lets them choose | `simulation.js` `canDeploy`, `api.js` | inferred (from the SDK's description of the function) |
| `mod.EnablePlayerDeploy(player, allowed)` | holds back or allows one player; `mod.DeployPlayer` deploys a waiting player whatever the settings and does nothing to a living one | `simulation.js`, `api.js` | inferred (SDK description) |
| `mod.SetRedeployTime(player, seconds)` | overrides that player's redeploy delay, between 0 and 60 s | `simulation.js` `redeployDelay` | inferred (SDK description) |
| `mod.SpawnPlayerFromSpawnPoint(player, spawner)` | deploys a waiting player now, at a random spawn point of that spawner (by ObjId or object), else at the object itself; a living player is left alone; an unknown id is ignored and recorded. Called from `OnPlayerUndeploy` it replaces the usual deploy, once | `simulation.js` `spawnFrom`, `api.js` | inferred (from the SDK's description of the function; Besieged uses it to jail players) |
| `mod.UndeployPlayer` on a human | goes back to the deploy screen and deploys again after the redeploy time, if deploying is allowed | `simulation.js` `undeploy` | guess |
| `mod.UndeployPlayer` on an AI soldier | it leaves the game, whether it is alive or lying dead, and the script's own top-up spawns a replacement (a human returns to the deploy screen; one who is already down just keeps waiting) | `simulation.js` `undeploy` | inferred (from the Breakthrough template, which undeploys misplaced AI and counts `AllPlayers`) |
| AI spawned from a spawner with `AISetUnspawnOnDead` | leaves the game after the spawner's unspawn delay (3 s default); otherwise AI redeploy like players | `simulation.js` `cleanUpDead` | guess (the SDK's description is interpreted) |

## Movement

| Behaviour | Current guess | Where | Status |
|---|---|---|---|
| `mod.MoveSpeed` speeds | walk 2, run 4, sprint 6 m/s (the same as the controlled soldier); default run | `simulation.js` | guess |
| The controlled soldier's speed | 6 m/s, between run and sprint | `simulation.js` | guess |
| Pathing | straight lines, no terrain, no walls, no navigation | `simulation.js` `moveSoldier` | limitation |
| Arrival | within 3 m of a move order succeeds; a defend order holds within its max distance (at least 3 m) | `simulation.js` | guess |
| `AIBattlefieldBehavior` | walk to the nearest enabled capture point the team does not fully hold, else stand still | `simulation.js` `battlefieldTarget` | guess |
| Soldiers' personal space | pushed apart below 0.8 m | `simulation.js` `separate` | guess |
| Velocity and facing | velocity from movement; facing is the movement direction, or the enemy being shot | `simulation.js` | guess |

## Combat (a stand-in, see PLAN.md)

| Behaviour | Current guess | Where | Status |
|---|---|---|---|
| Weapon | hitscan; 60 m range, 25 damage, 0.35 s between shots; 60% hit chance at point blank, falling to 30% of that at maximum range | `combat.js` `RIFLE` | guess |
| Maps from Godot scenes | converted by the creator's own Portal SDK (`code/gdconverter`), so they are what the SDK produces; this project reads the result and ships none of that code. Windows only; the SDK is looked for as a folder named PortalSDK… at a drive root, in the home folder or in Documents, or via `--sdk` / `PORTAL_SDK` | `tools/sdk-convert.mjs` | inferred (checked against one scene and its shipped map: 486 of 487 objects identical) |
| Settings from the export | only the maps, team sizes and the name are used (the script is the same for every map in the rotation; a map the script does not suit may misbehave); AI capacity, factions, scoreboard type and the other mutators are ignored | `experience.js` | limitation |
| Soldier health | 100 | `world.js` | guess |
| AI engagement | stops and fights the nearest enemy within 30 m (so everything that shoots is inside the default 80 × 45 m view) | `combat.js` | guess |
| Line of sight, cover, recoil, projectile travel | not simulated | `combat.js` | limitation |
| The controlled soldier's shot | auto-aims at the nearest enemy in range; with none, fires along its facing and hits only what is within 1 m of the line | `combat.js` | guess |
| `AISetTarget`, vehicles, equipment | not simulated | `api.js` | limitation |
| Experiences with no AI spawners (Rush) | simulated players (human-like to the script) fill each team to the experience's human capacity (read from the export's `teamComposition`, else its per-team maximum, else 16), go to enabled MCOMs or the nearest unheld capture point, and fight; they are a stand-in for people. An export's (or the address's) team sizes fill the teams whether or not the experience has AI spawners, and a capacity is a ceiling, so that is a full lobby in which a script's own AI top-up spawns nothing; the page says so in its lobby note | `simulation.js` `fillTeams`, `objectiveGoal`, `experience.js` `teamFillPlan` | guess |
| A call that acts on an object that does not exist (such as `EnableHQ` for a missing sector) | does nothing, recorded in `host.warnings` | `api.js` | inferred (the Rush template does it) |

## Props (walls, crates, barriers)

Sizes come from the creator's own SDK models (`.glb` files, read by `tools/model-sizes.mjs` when the experience is prepared and an SDK is found); only the size is carried into the preview, never a model. No SDK, no props. Terrain and buildings of the base map are not in the map file, so only placed props exist.

| Behaviour | Current guess | Where | Status |
|---|---|---|---|
| Footprint | the model's x by z size, centred on the object's position and turned by its `right` and `front` directions; a mirrored or off-centre model is drawn a little out of place | `props.js` | guess |
| Which objects are props | any placed object with a model that is not a marker or a rules object (spawners, HQs, capture points, interact points, world icons, the combat area, effects) | `props.js` `isPropType` | guess |
| Walkable | flat props (lower than 0.3 m) and names containing floor, road, street, pavement, carpet, rug, path, tile, ground, plane or deck; everything else is solid | `props.js` | guess (props are mostly impassable) |
| Movement | soldiers cannot enter a solid prop (a 0.4 m radius counts) and slide along it one axis at a time; there is no pathfinding, so an AI soldier heading straight for a wall stays at it; a soldier already inside a prop can leave | `props.js` `move` | guess |
| Cover | a prop at least 1 m tall stops shots and hides a soldier from enemies behind it (AI do not engage what they cannot see); lower props do not | `props.js`, `combat.js` | guess |
| Drawing | solid props are filled pale stone with a brown edge, walkable ones are outlines; in the map view solid ones are filled grey | `world-view.js`, `map-view.js` | presentation |

## Script UI (widgets, buttons, input mode, interact points)

The widget model is in `ui.js` and the drawing in `ui-arcade.js`; none of this was checked against the game.

| Behaviour | Current guess | Where | Status |
|---|---|---|---|
| A widget made for a player or a team | drawn only for the controlled soldier (that player, or its team); its children follow; it cannot be clicked otherwise; the UI redraws when the soldier's team changes | `simulation.js`, `ui.js` | inferred (the SDK's "receiver" parameter) |
| Button events sent by default | `ButtonUp` (the click) only; `ButtonDown`, `HoverIn`, `HoverOut`, `FocusIn` and `FocusOut` after `mod.EnableUIButtonEvent` | `ui.js` | guess (Besieged buys on any event it gets, so more than one default would double buy; the SDK's own mods enable focus events by hand) |
| What takes a click | the topmost visible, enabled button under the pointer; images and text over a button let the click through | `ui.js` `hit` | guess (Besieged puts an image and text over each item button) |
| Button colours | each state's colour and alpha multiply the button's own `bgColor` and `bgAlpha` (base, hover, pressed, disabled); a button with no fill draws nothing | `ui-arcade.js` | guess |
| `mod.EnableUIInputMode` | frees the pointer for buttons and stops the soldier from moving or shooting while on; a receiver for another player does not change it | `ui.js`, `simulator-main.js` | guess |
| Interact points | enabled until `mod.EnableInteractPoint(point, false)`; the controlled soldier reaches one from 3 m with the E key, which sends `OnPlayerInteract` unless UI input mode is on | `simulation.js` `interact` | guess |
| Text size 0 | draws at size 24 | `ui-arcade.js` | guess |
| Fills | `GradientLeft` is opaque at the left edge and clear at the right (and likewise for the other three); outlines are 4 px (thick) or 2 px (thin); `Blur` is a darkened translucent fill | `ui-arcade.js` | guess (the gradient direction is read from how Besieged lays out its panel) |
| Images | `AddUIImage`, `AddUIWeaponImage` and `AddUIGadgetImage` draw a label (the item's name or a short word) in place of the game's art, which is not available; icons also get an outline, weapon and gadget pictures do not | `ui-arcade.js` | limitation |
| Text | the one 8 px bitmap font, scaled to the size: letters are blockier and wider than the game's font, so a line too wide for its widget is drawn smaller (not below 8 px) instead of cut off, and two labels the script placed side by side can touch | `ui-arcade.js` | limitation |
| Smooth renderer (`?ui=phaser`) | draws the same widget model with Phaser Graphics (fills, real gradients, outlines) and Text, one fill and one text object per widget, layered in widget order; text is in the font stack Bahnschrift, Segoe UI, Helvetica Neue, Arial Narrow, Arial, sans-serif, sized 1:1 in UI units, and shrinks to fit its widget; `Blur` is still a darkened fill | `src/phaser/ui-phaser.js` | guess (a stand-in until the game's look is known; the font is whatever the browser has) |
| Widget names | unique among the children of one parent (from the Rush template) | `ui.js` | inferred |

## Presentation

| Behaviour | Current guess | Where | Status |
|---|---|---|---|
| Scale of the gameplay view | 4 px per metre; soldier sprites reused from the deathmatch | `world-view.js` | guess (a presentation choice) |
| Native HUD | tickets and health drawn from ordinary Portal UI widgets as a stand-in; the ticket panel is hidden until the script sets a score, so a mode that counts its own (Breakthrough draws its own) shows no second set of zeros; a mode that sets scores for something else (hold time, say) still gets tickets labelled as such | `hud.js` | limitation |
| Objective markers | each enabled MCOM and capture point is marked with a letter box and a caption (verb and distance in metres, the distance dim and left off once you are within 4 m of an MCOM or inside a capture point, where "1 m" beside a timer reads as a minute; an armed MCOM's seconds left are one large red clock under its box, in view or pinned, and the seconds under its box in the map view), over the objective in view or pinned to the screen edge with an arrow; MCOMs are lettered by id among the enabled ones, capture points by id among all, as the flags are; the defending team (see MCOMs) defends an MCOM and the rest attack it, and a capture point is defended by the team that holds it and captured by the rest; colours: amber to arm or capture, blue to defend, red to defuse | `objective-markers.js` | guess (the real markers' wording, colours and layout are not known; the idea is how Battlefield points at objectives) |
| Portal UI layout conventions | 1920×1080 reference, inward edge offsets, bitmap font, flat blur | `ui.js` | guess (see PLAN.md) |
