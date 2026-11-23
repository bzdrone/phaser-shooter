# Validation

## Local checks

Requires Node.js 22.12 or newer (or Node.js 24+). Simulation tests need no package installation; browser serving and production builds require `npm ci`.

```sh
npm test
npm run check
npm run build
npm audit
git diff --check
```

The built-in Node test runner covers indexed images, kind allocation, centered sprite placement, lifecycle and kind queries, velocity/acceleration and elapsed-time limits, transparent-pixel overlaps and flags, projectile hits and destruction, handler ordering, lifespan, screen bounds, callback-created sprites, and frame input validation.

The renderer unit test uses a fake Phaser Graphics object to verify palette lookup, drawing order, hidden sprites, pixel positions, and resource disposal. This is an adapter contract test, distinct from browser validation. Pizza tests cover image-text parsing, directional input, score, countdown reset/stop/expiry, default game-over freezing, collection, relocation, and fresh game state.

## Arcade comparison

Expected behavior is derived from the upstream sources recorded in THIRD_PARTY_NOTICES.md. The tests currently exercise this implementation only; they do not execute PXT or compare live runtimes.

Before asserting parity, run matching fixtures in the Arcade simulator and here. Compare initial position, constant-velocity movement, acceleration, overlapping transparent images, kind-filtered callback argument order, destruction during overlap, and projectile lifespan. Include fractional coordinates, long frames, and velocity changes inside callbacks to characterize the documented differences.

## Browser validation

Run `npm run dev` and open the localhost URL. Verify:

- A 160×120 logical canvas showing the smiley, pizza, and Arcade background/palette.
- Arrow and WASD movement, release to stop, and screen boundaries.
- Initial automatic collection, subsequent collection, one-point score increments, random relocation, and three-second timer reset.
- Timeout freezing, R restart, and Restart button; repeat restarts without extra canvases or duplicate listeners.
- Browser console free of errors; no external asset requests required.
- Narrow and wide viewports maintain 4:3 scaling. FIT scaling can use fractional pixel sizes.

The development host has been exercised in headless Chrome with real Phaser: canvas dimensions, arrow/WASD movement, keyboard-driven collection, timer reset, timeout, and both restart paths passed without browser errors. The rendered page was inspected from a screenshot. This does not establish Arcade simulator parity or cross-browser support.

For browser automation importing the host module, use the actual module script URL from the page, including any Vite timestamp query. Importing a second URL for the entry module creates a second Phaser game and invalidates input tests.

## Future Portal UI validation

Keep the pizza compatibility checks at 160×120. When implementing the separate high-resolution UI host, add headless layout checks for parent-relative anchors, independent text alignment, visibility inheritance, and depth. Render sample-derived BombSquad score/timer and Vertigo lobby layouts using the Arcade-derived drawing layer at the 1920×1080 working reference viewport. Check browser scaling and pointer-coordinate conversion separately from world movement and collision; changing UI resolution must not change gameplay speed. Treat screenshot/layout checks as local implementation validation, not proof of identical rendering in Portal.

Also run `npm run build` and `npm run preview` before release; confirm `dist/licenses/` contains the Microsoft, Phaser, and EventEmitter3 notices. The current unoptimized Phaser bundle exceeds Vite's chunk-size warning threshold.
