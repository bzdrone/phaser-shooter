# Contributing

Thanks for looking. This is a small project and feedback is welcome: bug reports, unclear documentation, and notes on where the simulator behaves differently from the real game.

## Reporting a problem

Open an issue and say what you ran (the page, or the `node tools/...` command), what you expected and what happened, plus your Node.js version and operating system. For a script that misbehaves in the simulator, include the **Script notes** panel's contents and the smallest script that shows the problem.

## Do not include SDK or game content

Please do not paste anything from the Portal SDK or the game into an issue, a pull request, a test or a document: no SDK scripts, maps, scenes, strings, declaration text or documentation, and no game assets. This project describes behaviour in its own words and tests it with small synthetic scripts and maps. If a fix depends on how the SDK behaves, describe the behaviour you saw and how you saw it.

If you have your own copy of the SDK, `node tools/check-sdk-overlap.mjs` compares the commits you are about to push with it; see [DEVELOPERS.md](DEVELOPERS.md).

## Making a change

- Start with [DEVELOPERS.md](DEVELOPERS.md) and [PLAN.md](PLAN.md). Run `npm test` and `npm run check` before you send anything.
- Put a test next to a behaviour change, using synthetic data.
- Record a new guess in [ASSUMPTIONS.md](ASSUMPTIONS.md) with its status (guess, inferred, limitation or observed), and say honestly what was and was not run.
- Borrowed code needs its source, revision and licence in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Do not add assets without a licence that allows redistribution.
- Games are named in the repository only if they are in [DRIVER_GAMES.md](DRIVER_GAMES.md).

By contributing you agree that your contribution is licensed under the project's [MIT licence](LICENSE).
