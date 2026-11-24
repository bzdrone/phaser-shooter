// Port of Arcade Shooter's mod.ts (MIT, same author; see THIRD_PARTY_NOTICES.md): the
// creator-facing scripting surface that copies Portal's `mod` names, argument order and
// event shapes for the subset game modes need. Handlers are plain JavaScript functions.
// `Wait` is not supported (the Arcade original uses MakeCode fibers); it fails explicitly.
import { weapons } from './weapons.js';

export class Variable {
    constructor(owner, index) { this.owner = owner; this.index = index; }
}

export function createMod(shooter, arcade) {
    const { Player, Team } = shooter;
    const gameModeStartedHandlers = [];
    const playerDeployedHandlers = [];
    const playerDiedHandlers = [];
    const playerEarnedKillHandlers = [];
    let modStarting = false;
    let modRunning = false;
    let pendingDeployments = [];
    const globalSlots = [], blueSlots = [], redSlots = [];

    const dispatchDeployed = player => { for (const handler of playerDeployedHandlers) handler(player); };

    // Bridge engine events. Start and the first deployments wait for the first frame,
    // so handlers registered anywhere in the program still see them.
    shooter.onMatchStarted(() => { modStarting = true; });
    shooter.onDeployed(player => {
        if (modRunning) dispatchDeployed(player);
        else pendingDeployments.push(player);
    });
    shooter.onElimination((attacker, victim, weapon) => {
        const kind = weapons.kindOf(weapon);
        for (const handler of playerDiedHandlers) handler(victim, attacker);
        for (const handler of playerEarnedKillHandlers) handler(attacker, victim, kind);
    });
    arcade.game.onUpdate(() => {
        if (!modStarting || modRunning) return;
        modRunning = true;
        for (const handler of gameModeStartedHandlers) handler();
        const initial = pendingDeployments;
        pendingDeployments = [];
        for (const player of initial) if (shooter.isAlive(player)) dispatchDeployed(player);
    });

    const slotsFor = variable => !variable.owner ? globalSlots
        : variable.owner === shooter.teamById(0) ? blueSlots : redSlots;

    return Object.freeze({
        // ---- Events ----
        OnGameModeStarted: handler => { if (handler) gameModeStartedHandlers.push(handler); },
        OnPlayerDeployed: handler => { if (handler) playerDeployedHandlers.push(handler); },
        /** eventPlayer died; eventOtherPlayer caused the death (the same player if self-inflicted). */
        OnPlayerDied: handler => { if (handler) playerDiedHandlers.push(handler); },
        /** eventPlayer caused the elimination; eventOtherPlayer died; eventWeapon is a weapon category or -1. */
        OnPlayerEarnedKill: handler => { if (handler) playerEarnedKillHandlers.push(handler); },

        // ---- Score and ending ----
        SetGameModeScore: (target, score) => { if (target) shooter.setScore(target, score); },
        GetGameModeScore: target => target ? shooter.getScore(target) : 0,
        SetGameModeTargetScore: score => shooter.setTargetScore(score),
        GetTargetScore: () => shooter.getTargetScore(),
        EndGameMode: winner => { if (winner) shooter.endMatch(winner); },

        // ---- Teams and players ----
        /** A player's team, or a team chosen by number: 1 is blue and 2 is red. */
        GetTeam: target => target instanceof Player ? shooter.getTeam(target) : shooter.teamById(target - 1),
        Equals: (left, right) => left === right,
        AllPlayers: () => shooter.allPlayers(),
        GetPlayerKills: player => player ? shooter.getEliminations(player) : 0,
        GetPlayerDeaths: player => player ? shooter.getDeaths(player) : 0,
        DealDamage: (player, damageAmount, damageGiver = null) => { if (player) shooter.dealDamage(player, damageAmount, damageGiver); },

        // ---- Variables ----
        ObjectVariable: (owner, index) => new Variable(owner, Math.round(index)),
        GlobalVariable: index => new Variable(null, Math.round(index)),
        SetVariable(variable, value) {
            if (!variable || variable.index < 0 || variable.index > 31) return;
            if (variable.owner instanceof Player) return shooter.setVariable(variable.owner, variable.index, value);
            const slots = slotsFor(variable);
            while (slots.length <= variable.index) slots.push(0);
            slots[variable.index] = value;
        },
        GetVariable(variable) {
            if (!variable || variable.index < 0 || variable.index > 31) return 0;
            if (variable.owner instanceof Player) return shooter.getVariable(variable.owner, variable.index);
            const slots = slotsFor(variable);
            return variable.index < slots.length ? slots[variable.index] : 0;
        },

        // ---- Messages ----
        Message: (text, a = null, b = null, c = null) => shooter.messages.text(text, a, b, c),
        DisplayNotificationMessage: (message, target = null) => shooter.messages.notify(message, target),
        DisplayGameModeMessage: (message, target = null) => shooter.messages.announce(message, target),

        // ---- Timing ----
        Wait() { throw new Error('mod.Wait is not supported yet: the Arcade original uses MakeCode fibers'); },

        // Weapon helpers live in the Arcade `weapons` namespace; exposed here for mode scripts.
        weapons: Object.freeze({
            give: (player, kind) => shooter.giveWeapon(player, weapons.create(kind)),
            current: player => weapons.kindOf(player.weapon),
            ...weapons,
        }),
        Team, Player,
    });
}
