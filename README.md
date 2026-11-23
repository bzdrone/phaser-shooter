# Phaser Shooter

A Phaser-based shooter for creators ready to move beyond MakeCode Arcade, developed as a distinct tool within the **arcade** project.

## Workspace

Open `../project-hub/workspaces/arcade-shooter.code-workspace` to work with both implementations:

- `arcade-shooter`: the existing MakeCode Arcade implementation.
- `phaser-shooter`: this Phaser implementation.

This directory currently contains project guidance only. No Phaser dependencies, build tooling, or gameplay implementation have been added.

## Direction

Provide a path beyond MakeCode Arcade without discarding the gameplay functionality and concepts creators already know. The lowest-level implementation should port the MakeCode Arcade functionality needed by the shooter onto Phaser, rather than independently reinventing that behavior. Build the shooter and creator-facing customization on that foundation, with room to grow beyond Arcade's constraints.

This port-first foundation also makes it easier to reuse MIT-licensed code from MakeCode Arcade and PXT. For each borrowed component, verify the upstream file's license, record its source and revision, and retain required copyright and license notices. Do not assume all code or assets in an upstream repository have the same license.

Keep Phaser-specific implementation and tooling here, separate from MakeCode Arcade's PXT constraints. A functionality port does not imply full PXT compatibility, Blocks support, or unchanged execution of Arcade projects. Arcade and Phaser source should not be assumed to run unchanged in Battlefield 6 Portal.

Choose the first functionality to port, its behavior checks against Arcade, and the build setup before adding dependencies or implementation.
