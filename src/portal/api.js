import { vec } from './world.js';

/**
 * `mod` functions that scripts call for sound, music, camera, scoreboard, vehicle and equipment setup. They are accepted
 * and ignored so that a script can run; nothing in the simulator reproduces them yet. Keep this list honest: remove a name
 * when it gains an implementation.
 */
export const ACCEPTED_AND_IGNORED = [
    'PlayVO', 'PlaySound', 'StopSound', 'PlayMusic', 'LoadMusic', 'SetMusicParam', 'EnableScreenEffect', 'EnableInputRestriction',
    'SetCameraTypeForAll', 'SetHUDTicker', 'SetAllObjectivesUIEnabled',
    'SetScoreboardType', 'SetScoreboardHeader', 'SetScoreboardColumnNames', 'SetScoreboardColumnWidths', 'SetScoreboardPlayerValues',
    'SetVehicleCategoryAllowedInSurroundingArea', 'SetVehicleSpawnerAutoSpawn', 'ForcePlayerToSeat', 'ForcePlayerExitVehicle',
    'EnableVFX', 'SkipManDown', 'AddEquipment', 'CreateNewWeaponPackage', 'AddAttachmentToWeaponPackage',
    'SetObjectiveUIEnabled', 'SpotTarget', 'SetScoreboardSorting',
    'RemoveEquipment', 'ForceSwitchInventory', 'AIEnableShooting', 'AIEnableTargeting', 'SetSoldierEffect', 'SetScreenEffectParameter', 'MoveVFX', 'SetVFXColor', 'SetVFXSpeed', 'SetVFXScale', 'GetSFX', 'SetPlayerBreathTime', 'SetPlayerIncomingDamageFactor', 'SetAIToHumanDamageModifier', 'AIForceFire', 'DisplayNotificationMessage',
];

/** `mod` functions whose first argument is the object they act on. */
const ACT_ON_OBJECT = ['EnableHQ', 'SetHQTeam', 'EnableInteractPoint', 'EnableGameModeObjective', 'SetCapturePointCapturingTime', 'SetCapturePointNeutralizationTime',
    'SetMaxCaptureMultiplier', 'SetCapturePointOwner', 'SetMCOMFuseTime'];

const isTeam = value => value?.type === 'Team';
const isMessage = value => value !== null && typeof value === 'object' && (value.stringKey !== undefined || 'text' in value);

/**
 * The object-aware part of `mod`: teams, players, spatial lookups, capture points, game mode, AI spawning and behaviour.
 * `sim` supplies game state and actions (scores, spawning, killing, ending the match).
 */
export function createWorldApi(world, sim) {
    const lookup = type => objId => world.find(type, objId);
    const api = {
        // teams and players
        GetTeam: value => (typeof value === 'number' ? world.team(value) : value?.team),
        AllPlayers: () => world.players.slice(),
        GetAllPlayers: () => world.players.slice(), // the SDK's current name for AllPlayers
        IsPlayerValid: player => Boolean(player) && world.players.includes(player),
        IsFaction: (team, faction) => team.faction === faction,
        // A value that is not a team is ignored, as the game would not move a player to a team that does not exist.
        SetTeam: (player, team) => {
            if (team?.type === 'Team') player.team = team;
            else sim.host?.warnings.push('mod.SetTeam: not a team, ignored');
        },
        IsSoldierClass: (player, soldierClass) => player.soldierClass === soldierClass,
        GetSoldierState: (player, state) => {
            if (state === 'IsAlive') return player.alive;
            if (state === 'IsAISoldier') return player.ai;
            if (state === 'IsInVehicle') return player.inVehicle;
            if (state === 'GetPosition' || state === 'EyePosition') return player.position;
            if (state === 'GetLinearVelocity') return player.velocity ?? vec();
            return false;
        },
        ClosestPlayerTo: (position, team) => {
            let best, bestDistance = Infinity;
            for (const player of world.alivePlayers()) {
                if (team && player.team !== team) continue;
                const d = Math.hypot(player.position.x - position.x, player.position.y - position.y, player.position.z - position.z);
                if (d < bestDistance) { best = player; bestDistance = d; }
            }
            return best;
        },
        Teleport: (player, position) => { player.position = position; },
        // The most health the soldier can have; health above it is cut back. (Assumption: the current health is not raised.)
        SetPlayerMaxHealth: (player, value) => { player.maxHealth = value; player.health = Math.min(player.health, value); },
        UndeployPlayer: player => sim.undeploy(player),
        // Deploying. (Assumption: a player deploys on its own once it is allowed to, after the redeploy time.)
        DeployPlayer: player => sim.deployNow(player),
        // Deploys a waiting player at a spawner (by ObjId or object): at one of its spawn points, else at the object itself.
        SpawnPlayerFromSpawnPoint: (player, target) => {
            const object = typeof target === 'number' ? world.spatialObject(target) : target;
            const points = (object?.SpawnPoints ?? []).filter(point => point?.position);
            const spot = points.length ? points[Math.floor(sim.host.core.random() * points.length)] : object;
            if (!spot?.position) return sim.host?.warnings.push('mod.SpawnPlayerFromSpawnPoint: no such spawn point, ignored');
            sim.spawnFrom(player, spot.position);
        },
        EnablePlayerDeploy: (player, allowed) => { player.deployAllowed = Boolean(allowed); },
        EnableAllPlayerDeploy: enabled => {
            sim.deployEnabled = Boolean(enabled);
            for (const player of world.players) player.deployAllowed = undefined; // applies to everyone, replacing per-player settings
        },
        SetRedeployTime: (player, seconds) => { player.redeployTime = Math.max(0, Math.min(60, Number(seconds) || 0)); },
        DealDamage: (player, amount, giver) => sim.damage(player, amount, giver),
        // Restores health, up to the soldier's maximum. (Vehicles are not simulated.)
        Heal: (target, amount) => { if (target?.type === 'Player' && target.alive) target.health = Math.min(target.maxHealth, target.health + Number(amount)); },
        EventDeathTypeCompare: (a, b) => a === b,

        // positions
        // An invalid object (for example `mod.ClosestPlayerTo` when that team has nobody alive) reads as the origin and is
        // recorded in `host.warnings` instead of throwing. (Assumption: what the real game does is not known.)
        GetObjectPosition: object => {
            if (object?.position) return object.position;
            sim.host?.warnings.push('mod.GetObjectPosition: no such object, using the origin');
            return vec();
        },
        GetObjectRotation: object => {
            if (object) return object.rotation ?? vec();
            sim.host?.warnings.push('mod.GetObjectRotation: no such object, using no rotation');
            return vec();
        },

        // spatial objects
        GetCapturePoint: lookup('CapturePoint'),
        GetHQ: lookup('HQ'),
        GetSpawner: lookup('Spawner'),
        GetVehicleSpawner: lookup('VehicleSpawner'),
        GetSector: lookup('Sector'),
        GetInteractPoint: lookup('InteractPoint'),
        GetMCOM: lookup('MCOM'),
        GetAreaTrigger: lookup('AreaTrigger'),
        GetSpatialObject: objId => world.spatialObject(objId),
        AllCapturePoints: () => world.all('CapturePoint'),
        AllVehicles: () => [],
        GetAllPlayersInVehicle: () => [],
        GetVehicleFromPlayer: () => undefined,
        GetVehicleState: () => false,
        GetVFX: objId => ({ type: 'VFX', id: objId, enabled: false }),
        GetWorldIcon: lookup('WorldIcon'),
        // A world icon keeps what the script sets; the gameplay view draws an icon whose image is switched on (and its text if on).
        SetWorldIconText: (icon, text) => { if (icon) icon.text = sim.host.core.messageText(text); },
        EnableWorldIconText: (icon, enabled) => { if (icon) icon.textVisible = Boolean(enabled); },
        SetWorldIconColor: (icon, color) => { if (icon) icon.color = color; },
        SetWorldIconImage: (icon, image) => { if (icon) icon.image = image; },
        EnableWorldIconImage: (icon, enabled) => { if (icon) icon.imageVisible = Boolean(enabled); },
        SetWorldIconOwner: (icon, owner) => { if (icon) icon.owner = owner; },
        // Objects the script creates and moves at runtime (see PortalSimulation.spawnObject).
        SpawnObject: (asset, position, rotation, scale) => sim.spawnObject(asset, position, rotation, scale),
        UnspawnObject: object => sim.unspawnObject(object),
        CreateTransform: (position, rotation) => ({ position, rotation }),
        SetObjectTransform: (object, transform) => sim.setObjectTransform(object, transform),
        SetWorldIconPosition: (icon, position) => sim.setObjectTransform(icon, { position }), // deprecated in the SDK, still used by its examples
        UnspawnAllAIsFromAISpawner: spawner => sim.unspawnAllAIs(spawner),

        // capture points and objectives
        GetCurrentOwnerTeam: point => point.owner,
        GetPreviousOwnerTeam: point => point.previousOwner,
        GetOwnerProgressTeam: point => point.progressTeam,
        GetCaptureProgress: point => point.progress,
        GetPlayersOnPoint: point => sim.capture.playersOn(point),
        SetCapturePointCapturingTime: (point, seconds) => { point.captureTime = seconds; },
        SetCapturePointNeutralizationTime: (point, seconds) => { point.neutralizeTime = seconds; },
        SetMaxCaptureMultiplier: (point, multiplier) => { point.maxMultiplier = multiplier; },
        SetCapturePointOwner: (point, team) => sim.capture.setOwner(point, team),
        EnableGameModeObjective: (objective, enabled) => { objective.enabled = Boolean(enabled); },
        SetMCOMFuseTime: (mcom, seconds) => { mcom.fuseTime = seconds; },
        EnableHQ: (hq, enabled) => { hq.enabled = Boolean(enabled); },
        // The HQ now belongs to that team: its soldiers deploy there (see PortalSimulation.hqTeam).
        SetHQTeam: (hq, team) => { if (isTeam(team)) hq.assignedTeam = team.id; },
        EnableInteractPoint: (point, enabled) => { point.enabled = Boolean(enabled); },

        // game mode
        SetGameModeCriteria: criteria => { sim.criteria = criteria; },
        SetGameModeTargetScore: score => { sim.targetScore = score; },
        GetTargetScore: () => sim.targetScore,
        SetGameModeInitialScore: (team, score) => { sim.scores.set(team, score); },
        SetGameModeScore: (target, score) => { sim.scores.set(target, score); },
        GetGameModeScore: target => sim.scores.get(target) ?? 0,
        PauseGameModeTime: paused => { sim.timePaused = Boolean(paused); },
        EndGameMode: winner => sim.end(winner),

        // AI: spawning and (simulated) behaviour
        SpawnAIFromAISpawner: (spawner, ...rest) => sim.requestBot(spawner, {
            team: rest.find(isTeam), name: rest.find(isMessage), soldierClass: rest.find(value => typeof value === 'string'),
        }),
        AIMoveToBehavior: (player, position) => { player.behavior = { kind: 'moveTo', position }; },
        AIValidatedMoveToBehavior: (player, position) => { player.behavior = { kind: 'moveTo', position, validated: true }; },
        AIDefendPositionBehavior: (player, position, minDistance, maxDistance) => {
            player.behavior = { kind: 'defend', position, minDistance, maxDistance };
        },
        AIBattlefieldBehavior: player => { player.behavior = { kind: 'battlefield' }; },
        AISetMoveSpeed: (player, speed) => { player.moveSpeed = speed; },
        AISetTarget: (player, target) => { player.target = target; },
        AISetUnspawnOnDead: (spawner, enabled) => { spawner.unspawnOnDead = Boolean(enabled); },
        SetUnspawnDelayInSeconds: (spawner, seconds) => { spawner.unspawnDelay = seconds; },
    };
    // Calls that act on an object do nothing when the object does not exist (for example `mod.GetHQ` of a sector the map
    // does not have), and are recorded in `host.warnings`. (Inferred from the Rush template, which toggles HQs of a final
    // sector that is not there; not observed.)
    for (const name of ACT_ON_OBJECT) {
        const act = api[name];
        api[name] = (object, ...rest) => {
            if (object !== undefined && object !== null) return act(object, ...rest);
            sim.host?.warnings.push(`mod.${name}: no such object, ignored`);
            return undefined;
        };
    }
    // Accepted and ignored: nothing happens, but the call is counted in `host.ignored` so a creator can see what has no effect.
    for (const name of ACCEPTED_AND_IGNORED) {
        if (name in api) continue;
        api[name] = () => {
            const ignored = sim.host?.ignored;
            if (ignored) ignored.set(name, (ignored.get(name) ?? 0) + 1);
            return undefined;
        };
    }
    return api;
}
