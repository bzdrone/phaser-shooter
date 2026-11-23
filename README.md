# Phaser Shooter

A Phaser-based shooter for creators ready to move beyond MakeCode Arcade, developed as a distinct tool within the **arcade** project.

## Workspace

Open `../project-hub/workspaces/arcade-shooter.code-workspace` to work with both implementations:

- `arcade-shooter`: the existing MakeCode Arcade implementation.
- `phaser-shooter`: this Phaser implementation.

The implementation contains a dependency-free Arcade-derived simulation core, a Phaser renderer, and a playable browser port of MakeCode Arcade's **Chase the Pizza** tutorial. The shooter itself is not implemented yet.

## Direction

Phaser Shooter is intended to become a **functional superset of Arcade Shooter**, not just a separate recreation. Preserve the Arcade shooter's supported gameplay and creator-facing concepts, then extend them beyond Arcade's constraints. This is a target, not a claim that the shooter has already been ported.

The highest-priority extension is support for **real Battlefield 6 Portal UI concepts and layout expectations**: widget hierarchy, anchors, positions, sizes, and text. The Phaser presentation viewport must accommodate Portal UI coordinates and proportions rather than inheriting Arcade's 160×120 screen limit. Use **1920×1080 (16:9)** as the working shooter/UI reference viewport, scaling it uniformly to the browser. Drive widget behavior and dimensions from the SDK sample experiences: their large panels, anchored headers, and readable text are the implementation reference. This is a development baseline, not a measured claim about Portal's root resolution; refine concrete differences when they arise.

The UI's underlying drawing should also be **Arcade-derived wherever practical**: port image primitives, shapes, text, and compositing from MakeCode Arcade/PXT, then build Portal widget layout and behavior on top. Extend that foundation for high-resolution UI rather than defaulting to a separate Phaser-native or HTML in-game UI. Phaser remains the presentation backend; any capability that needs a Phaser-specific implementation should have an explicit reason.

Keep the Arcade simulation's logical coordinates separate from the presentation/UI viewport. The pizza example deliberately retains its 160×120 compatibility viewport; that example is not the resolution specification for the future shooter or Portal UI layer.

Provide a path beyond MakeCode Arcade without discarding the gameplay functionality and concepts creators already know. The lowest-level implementation should port the MakeCode Arcade functionality needed by the shooter onto Phaser, rather than independently reinventing that behavior. Build the shooter and creator-facing customization on that foundation, with room to grow beyond Arcade's constraints.

This port-first foundation also makes it easier to reuse MIT-licensed code from MakeCode Arcade and PXT. For each borrowed component, verify the upstream file's license, record its source and revision, and retain required copyright and license notices. Do not assume all code or assets in an upstream repository have the same license.

Keep Phaser-specific implementation and tooling here, separate from MakeCode Arcade's PXT constraints. A functionality port does not imply full PXT compatibility, Blocks support, or unchanged execution of Arcade projects. Arcade and Phaser source should not be assumed to run unchanged in Battlefield 6 Portal.

## Play in a browser

Requires Node.js **22.12 or newer** (or Node.js 24+).

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite (normally `http://127.0.0.1:5173/`). Use **WASD or arrow keys** to move and **R** or the Restart button to restart. Collecting pizza adds a point, relocates it randomly, and resets a three-second countdown. Both sprites start centered, so the first pizza is collected automatically, as in the tutorial. The player stays within the screen as a browser convenience.

The core handles movement, pixel overlaps, score, and countdown. Phaser handles drawing and keyboard input. The HUD and restart button are HTML. Desktop keyboard play only; no touch controls yet.

```sh
npm run build    # production files in dist/
npm run preview  # serve the production build locally
```

The build includes third-party license notices under `dist/licenses/`. Vite currently warns about the large Phaser bundle; the build still succeeds. Nothing is published by these commands.

## Run checks

The simulation tests need only Node.js; building and playing require the installed dependencies.

```sh
npm test
npm run check
```

See [PLAN.md](PLAN.md) for the architecture and compatibility limits, [VALIDATION.md](VALIDATION.md) for checks and remaining runtime comparisons, and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream provenance and licensing.

## Use the core

```js
import { ArcadeRuntime } from './src/core/runtime.js';
import { ArcadeImage } from './src/core/image.js';

const arcade = new ArcadeRuntime(); // 160 × 120 logical pixels
const image = new ArcadeImage(4, 4);
image.fill(2); // palette index 0 is transparent
const player = arcade.sprites.create(image, arcade.SpriteKind.Player);
player.setPosition(40, 60);
player.setVelocity(50, 0); // pixels per second
arcade.step(20); // elapsed milliseconds; player moves one pixel
```

Supported functionality includes indexed images and image-text parsing, sprite kinds, center-based positions, velocity and acceleration, lifecycle callbacks, pixel overlaps, projectile creation from sprites, lifespan, directional controller movement, score, countdown, basic game-over freezing, and selected flags. The core has no global scene state or dependency on Phaser physics.

## Phaser integration

Import `PhaserRenderer` from `src/phaser/renderer.js`. In a Phaser Scene's `create()`, construct it with `(this, arcade, palette)`, where `palette` is an array of 16 RGB integers. In `update(time, delta)`, call `arcade.step(delta)` followed by `renderer.render()`. Call `renderer.destroy()` on scene shutdown. For the pizza compatibility example, configure the host for a 160×120 logical viewport and pixel-art scaling. Do not use that size as the default for future shooter/Portal UI presentation; map the gameplay view and UI through separate coordinate spaces.

The adapter uses the Scene's Graphics API without importing Phaser. It is covered by a Graphics test double and exercised in the browser example; see VALIDATION.md for browser checks. The core is a selective functionality port, not a full Arcade emulator or a drop-in PXT runtime.
