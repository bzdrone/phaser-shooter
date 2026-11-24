// Port of Arcade Shooter's deathmatch.ts (MIT, same author): first team to ten eliminations wins.
// Written against the `mod` API so it reads almost like a Portal script.
import { Mode } from './engine.js';

export function registerDeathmatch(shooter, mod) {
    shooter.registerMode(Mode.Deathmatch, () => {
        mod.OnGameModeStarted(() => {
            mod.SetGameModeTargetScore(10);
        });
        mod.OnPlayerEarnedKill((eventPlayer, eventOtherPlayer) => {
            // Self-inflicted and friendly eliminations score nothing.
            if (mod.Equals(eventPlayer, eventOtherPlayer)) return;
            const team = mod.GetTeam(eventPlayer);
            if (mod.Equals(team, mod.GetTeam(eventOtherPlayer))) return;
            mod.SetGameModeScore(team, mod.GetGameModeScore(team) + 1);
            if (mod.GetGameModeScore(team) >= mod.GetTargetScore()) mod.EndGameMode(team);
        });
    });
}
