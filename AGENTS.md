# Phaser Shooter

This directory owns the Phaser-based shooter implementation. Read README.md, SCOPE.md, PLAN.md, VALIDATION.md, and THIRD_PARTY_NOTICES.md before changing the core.

## Boundaries

- Target creators who want to move beyond MakeCode Arcade while retaining familiar gameplay functionality and concepts.
- Build toward a functional superset of the sibling Arcade Shooter. Preserve its supported gameplay and creator surface while adding Phaser/Portal capabilities; do not claim the superset is complete before it is implemented and tested.
- Prioritize real Battlefield 6 Portal UI concepts and layout expectations. Separate Arcade gameplay coordinates from the Phaser presentation/UI viewport; 160×120 is a compatibility example size, not the shooter UI target. Use SDK sample experiences as the practical UI reference, with a 1920×1080 working presentation baseline. Do not assume display pixels equal Portal UI units or block initial implementation on exhaustive parity research; investigate concrete layout discrepancies as they arise.
- Make the lowest-level implementation a port of the MakeCode Arcade functionality needed by the shooter onto Phaser. Build shooter rules and creator-facing customization above that foundation; prefer porting existing behavior over independently reinventing it.
- Base underlying UI drawing on ported MakeCode Arcade/PXT functionality wherever practical, including image drawing, shapes, text, and compositing. Portal widget layout and behavior sit above that drawing layer. Keep high-resolution UI separate from the 160×120 gameplay view; do not default to Phaser widgets, Phaser text, or HTML as the in-game UI implementation merely because they are available. Use Phaser-specific rendering only where the Arcade-derived layer cannot reasonably supply the capability, and document the boundary.
- Reuse MIT-licensed MakeCode Arcade/PXT code where useful. Verify licenses per borrowed component, record upstream source and revision, and preserve required copyright and license notices. Check assets separately.
- Validate ported behavior against Arcade; do not imply full PXT or source compatibility without implementing and testing it.
- Keep Phaser source, dependencies, build configuration, and tests in this directory.
- The sibling `../arcade-shooter` is the MakeCode Arcade implementation. Its PXT, Blocks, and PNG-delivery requirements do not apply here.
- Consult the sibling implementation as needed for gameplay and Battlefield 6 Portal context; do not change it as a side effect of Phaser work.
- Do not assume Arcade or Phaser source runs unchanged in Portal. Distinguish intended compatibility from tested behavior.
- Use **creator** for someone building maps and game modes and **player** for someone playing.
- Avoid the word "vendor" (and "vendored") in documentation and comments: it is not broadly understood. Say "copy into the repository" or "bundle" instead.
- Prefer one small playable mechanic and one focused learning activity at a time.

## Workflow

- Ask before adding dependencies, installing toolchains, or publishing.
- Do not use unlicensed external assets.
- Name a game in tracked files, commit messages, tests or comments only if it is listed in DRIVER_GAMES.md. For any other game, describe the capability it needs and keep the game's name, scripts, maps and notes in ignored `local/`. Do not add a game to the list without explicit approval.
- Keep durable setup and usage documentation in README.md; introduce local design and validation documents as needed.
- When a run or test surprises you, look up the rows it touches in ASSUMPTIONS.md before changing code, and update them with what the evidence shows (see "Questioning assumptions" there).
- Keep browser/gameplay validation distinct from static checks. Report what was actually run.
- This repository is public. Keep private details, credentials, machine-specific absolute paths, and private project references out of tracked files and commit messages. Use ignored `local/` for temporary working material, but do not treat ignore rules as a security boundary.
- Do not publish or add a remote without explicit approval.
- Do not commit without explicit user approval.
- Commit in focused pieces and run the normal tests as you go; no elaborate checks per commit. Before a push, ask for approval, then run the push checks: `npm test`, `npm run check`, `npm run build`, `node tools/check-sdk-overlap.mjs` (read each match), a search of the commits being pushed for private paths, unlisted game names and AI attribution. Push the branch explicitly, never `--all` or `--mirror`, and do not rewrite published history; fix mistakes with a new commit.
