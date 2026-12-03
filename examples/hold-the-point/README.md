# Hold the Point

A small, complete example experience for the simulator, written for this repository: a script, its strings file and a map. Two teams fight over one capture point in the middle. Each second the holding team scores a point, and the first to 30 wins.

```sh
node tools/prepare-portal.mjs examples/hold-the-point
npm run dev
```

Open `/simulator.html`. Everything in this folder is original to this repository (MIT, like the rest). It uses only the map objects and `mod` calls the simulator supports, and it type-checks against the Portal SDK's own declarations, but it has not been run in the real game.

| File | What it is |
|---|---|
| `hold-the-point.ts` | The rules: scoring, the banner and the win condition. |
| `hold-the-point.strings.json` | The text the script shows. |
| `hold-the-point.spatial.json` | The map: a combat area, two HQs with spawn points, and one capture point. |

Because the folder holds a map file and no experience export, the simulator fills each team with 16 simulated players. To change the size of the teams, add `?teamComposition.1.humanCapacity=4&teamComposition.2.humanCapacity=4` to the page address.
