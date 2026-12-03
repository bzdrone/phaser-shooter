# Phaser Shooter

A Phaser shooter built on a port of MakeCode Arcade, with a simulator for checking Battlefield 6 Portal experience scripts. A companion to [Arcade Shooter](https://github.com/bzdrone/arcade-shooter).

> **Unofficial.** A community project, not affiliated with or endorsed by Electronic Arts, DICE or Microsoft. Battlefield and Portal are trademarks of Electronic Arts; MakeCode and Arcade are Microsoft's. This repository contains no EA code, SDK files, samples, maps, fonts or game assets. The simulator uses the Portal scripting API's names so that your own scripts can run; you bring your own script and map.

## What is here

- **Shooter:** deathmatch ported from Arcade Shooter. You and a bot teammate against two bots; first to ten eliminations.
- **Portal experience simulator:** run your own Portal TypeScript experience on your map with simulated players, to check its rules, scoring and UI. Development only, and it is a stand-in for the real game. Your script's UI is drawn in one of two modes: the Arcade-derived renderer (default, with a bitmap font) or, with `?ui=phaser` on the page address, a smoother Phaser renderer that is closer to how Portal looks. See [PLAN.md](PLAN.md).
- **Chase the Pizza:** the MakeCode Arcade tutorial, ported onto the same core, as a small compatibility check.

## Quick start

Needs Node.js 22.12 or newer (24+ for the simulator and the tests).

```sh
npm ci
npm run dev
```

Open the address Vite prints (normally `http://127.0.0.1:5173/`). The home page links the shooter, the simulator and the pizza demo. In the shooter, **WASD** or the arrow keys move, **Space** fires, and **R** restarts.

## Run your own experience

Put your TypeScript script, its strings file and your experience export (the JSON with your rules, maps and settings) in one folder, then:

```sh
node tools/prepare-portal.mjs <your-folder>
npm run dev
```

Then open `/simulator.html`. The full steps, what the simulator reads from your export, the page controls and the **Script notes** panel are in [PREPARING_EXPERIENCES.md](PREPARING_EXPERIENCES.md). Prepared scripts are trusted JavaScript and are not sandboxed: only prepare scripts you trust.

## What it does and does not do

The simulator checks your rules, scoring and UI flow; it makes no claim about balance, feel or exact game behaviour, and it guesses where it has to. [SCOPE.md](SCOPE.md) says what is supported and what is not ([UNSUPPORTED_MODS.md](UNSUPPORTED_MODS.md) covers older mods and the SDK's `unsupported` examples), and [ASSUMPTIONS.md](ASSUMPTIONS.md) lists every guess and its status.

## For contributors

- [DEVELOPERS.md](DEVELOPERS.md): running the checks, the build, using the core and the simulator as libraries
- [PLAN.md](PLAN.md): direction, architecture and compatibility limits
- [DRIVER_GAMES.md](DRIVER_GAMES.md): the games whose needs drive what the simulator supports
- [VALIDATION.md](VALIDATION.md): what has been checked, and what has not
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): upstream provenance and licenses
- [AI-ASSISTANCE.md](AI-ASSISTANCE.md): much of this project was written or assisted by AI tools; this lists them. The repository contains no generated images, video or audio.
- [AGENTS.md](AGENTS.md): project instructions for coding agents

```sh
npm test
npm run check
```

## License

MIT, copyright bzdrone: see [LICENSE](LICENSE). Third-party code and notices (Microsoft MakeCode, Phaser, EventEmitter3) are listed in THIRD_PARTY_NOTICES.md and keep their own licenses.
