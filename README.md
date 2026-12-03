# Phaser Shooter

A Phaser shooter built on a port of MakeCode Arcade, with a simulator for checking Battlefield 6 Portal experience scripts. A companion to [Arcade Shooter](https://github.com/bzdrone/arcade-shooter).

![The simulator's map view of the Hold the Point example: two teams of simulated soldiers fighting over the capture point in the middle, with the script's banner and score at the top.](public/images/hold-the-point-map.png)

*The simulator's map view running the included example. The image is code-rendered by `tools/render-portal-map.mjs`; no generative model made it.*

> **Unofficial.** A community project, not affiliated with or endorsed by Electronic Arts, DICE or Microsoft. Battlefield and Portal are trademarks of Electronic Arts; MakeCode and Arcade are Microsoft's. This repository contains no EA code, no SDK files or samples, and no EA maps, fonts or game assets; the included example is original. The simulator uses the Portal scripting API's names so that your own scripts can run; you bring your own script and map, or try the small example here.

**Try it in your browser, nothing to install:** the [project site](https://bzdrone.github.io/phaser-shooter/) runs the bundled experiences.

**Status:** early and experimental. It is a development aid and a learning project, not a replacement for the real game. The simulator guesses where it must, and [ASSUMPTIONS.md](ASSUMPTIONS.md) lists every guess.

## What is here

**Bundled** means playable in the browser on the project's GitHub Pages site with nothing to install (and locally with `npm run dev`). Your own experience still runs only locally.

- **Deathmatch** (a supported, bundled experience): Arcade Shooter's deathmatch ported onto the same core. You and a bot teammate against two bots; first to ten eliminations.
- **Portal experience simulator:** run a Portal TypeScript experience on a map with simulated players, to check its rules, scoring and UI. Development only. Your script's UI is drawn in one of two modes: the Arcade-derived renderer (default, with a bitmap font) or, with `?ui=phaser` on the page address, a smoother Phaser renderer that is closer to how Portal looks. See [PLAN.md](PLAN.md).
- **Chase the Pizza** (bundled): the MakeCode Arcade tutorial, ported onto the same core, as a small compatibility check.
- **[Hold the Point](examples/hold-the-point/)** (bundled): a small example experience (script, strings and map) to try in the simulator. See [SCOPE.md](SCOPE.md) for what "supported" means.

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer and Git.

```sh
git clone https://github.com/bzdrone/phaser-shooter.git
cd phaser-shooter
npm ci
npm run dev
```

Open the address Vite prints (normally `http://127.0.0.1:5173/`). The home page links the shooter, the simulator and the pizza demo.

- **Shooter** (`/shooter.html`): **WASD** or the arrow keys move, **Space** fires, **R** restarts.
- **Chase the Pizza** (`/pizza.html`): move with **WASD** or the arrow keys and collect pizzas before the countdown ends.
- **Simulator** (`/simulator.html`): needs an experience prepared first; see the next section.

## Try the simulator

With the included example (nothing else needed):

```sh
node tools/prepare-portal.mjs examples/hold-the-point
npm run dev
```

Then open `/simulator.html`. You control the soldier with the white helmet stripe (**WASD** to move, hold **Space** to shoot), **M** switches to the whole-map view, and the **Script notes** panel lists what the script touched that the simulator does not really do.

### Your own experience

Put your TypeScript script, its strings file and your experience export (the JSON with your rules, maps and settings) in one folder, then prepare that folder the same way. The full steps, what the simulator reads from your export, the page controls and the Script notes are in [PREPARING_EXPERIENCES.md](PREPARING_EXPERIENCES.md). Converting Godot scenes into maps uses your own Portal SDK and works on Windows only for now.

Prepared scripts are trusted JavaScript and are not sandboxed: only prepare scripts you trust.

## What it does and does not do

The simulator checks your rules, scoring and UI flow; it makes no claim about balance, feel or exact game behaviour. [SCOPE.md](SCOPE.md) says what is supported and what is not ([UNSUPPORTED_MODS.md](UNSUPPORTED_MODS.md) covers older mods and the SDK's `unsupported` examples), and [ASSUMPTIONS.md](ASSUMPTIONS.md) lists every guess and its status.

## Where to read next

| If you want to... | Read |
|---|---|
| Run your own experience | [PREPARING_EXPERIENCES.md](PREPARING_EXPERIENCES.md) |
| Know what is and is not supported | [SCOPE.md](SCOPE.md), [ASSUMPTIONS.md](ASSUMPTIONS.md), [UNSUPPORTED_MODS.md](UNSUPPORTED_MODS.md) |
| Work on the code | [DEVELOPERS.md](DEVELOPERS.md), [CONTRIBUTING.md](CONTRIBUTING.md), [PLAN.md](PLAN.md) |
| See what has been checked | [VALIDATION.md](VALIDATION.md) |
| See the games that drive support | [DRIVER_GAMES.md](DRIVER_GAMES.md) |
| See where borrowed code comes from | [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |

```sh
npm test
npm run check
```

[AI-ASSISTANCE.md](AI-ASSISTANCE.md): much of this project was written or assisted by AI tools; it lists them. The one image in this repository is code-rendered, and there is no generated video or audio. [AGENTS.md](AGENTS.md) holds project instructions for coding agents.

## License

MIT, copyright bzdrone: see [LICENSE](LICENSE). Third-party code and notices (Microsoft MakeCode, Phaser, EventEmitter3) are listed in THIRD_PARTY_NOTICES.md and keep their own licenses.
