# Phaser Shooter

This directory owns the Phaser-based shooter implementation, a distinct tool within the **arcade** project. Read README.md, PLAN.md, VALIDATION.md, and THIRD_PARTY_NOTICES.md before changing the core.

## Boundaries

- Target creators who want to move beyond MakeCode Arcade while retaining familiar gameplay functionality and concepts.
- Make the lowest-level implementation a port of the MakeCode Arcade functionality needed by the shooter onto Phaser. Build shooter rules and creator-facing customization above that foundation; prefer porting existing behavior over independently reinventing it.
- Reuse MIT-licensed MakeCode Arcade/PXT code where useful. Verify licenses per borrowed component, record upstream source and revision, and preserve required copyright and license notices. Check assets separately.
- Validate ported behavior against Arcade; do not imply full PXT or source compatibility without implementing and testing it.
- Keep Phaser source, dependencies, build configuration, and tests in this directory.
- The sibling `../arcade-shooter` is the MakeCode Arcade implementation. Its PXT, Blocks, and PNG-delivery requirements do not apply here.
- Consult the sibling implementation as needed for gameplay and Battlefield 6 Portal context; do not change it as a side effect of Phaser work.
- Do not assume Arcade or Phaser source runs unchanged in Portal. Distinguish intended compatibility from tested behavior.
- Use **creator** for someone building maps and game modes and **player** for someone playing.
- Prefer one small playable mechanic and one focused learning activity at a time.

## Workflow

- Ask before adding dependencies, installing toolchains, or publishing.
- Do not use unlicensed external assets.
- Keep durable setup and usage documentation in README.md; introduce local design and validation documents as needed.
- Keep browser/gameplay validation distinct from static checks. Report what was actually run.
- This repository is intended for public release. Keep private details, credentials, machine-specific absolute paths, and private project references out of tracked files and commit messages. Use ignored `local/` for temporary working material, but do not treat ignore rules as a security boundary.
- Do not publish or add a remote without explicit approval.
- Do not commit without explicit user approval.
