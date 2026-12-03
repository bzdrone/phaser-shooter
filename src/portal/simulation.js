import { createWorldApi } from './api.js';
import { CaptureSystem } from './capture.js';
import { CombatSystem } from './combat.js';
import { MCOMSystem } from './mcom.js';
import { PropIndex, isPropType, propFootprint, propFootprints } from './props.js';
import { PortalHost } from './host.js';
import { PortalUI } from './ui.js';
import { World, teamIdOf, vec } from './world.js';

/** Metres per second for `mod.MoveSpeed` values (estimates, not measurements). */
const MOVE_SPEED = { Walk: 2, Run: 4, Sprint: 6 };
const ARRIVED = 3; // metres
const DEFEND_RADIUS = 15; // metres: how close a simulated defender stands to an MCOM that is not armed
const SEPARATION = 0.8; // metres: soldiers closer than this are pushed apart rather than stacking on one spot
const HUMAN_SPEED = 6; // m/s: an estimate of a Portal sprint, matching PORTAL_HUMAN_SPEED in the shooter

/**
 * One simulated Portal match: a world built from a spatial file, a rules script running on a virtual clock, capture
 * points, scripted soldiers that follow the script's AI orders, and a simple stand-in for combat (see combat.js). There is
 * no navigation: soldiers walk in straight lines.
 */
export class PortalSimulation {
    constructor({ strings = {}, spatial, seed = 1, probe = false, propSizes = null } = {}) {
        this.world = new World();
        if (spatial) this.world.loadSpatial(spatial);
        // Props (walls, crates, barriers): footprints from the model sizes, solid for movement and, when tall, for shots.
        this.props = propFootprints(this.world.spatial, propSizes);
        this.propIndex = new PropIndex(this.props);
        this.propSizes = propSizes; // also sizes the props a script spawns at runtime (see spawnObject)
        this.unsizedSpawns = new Set();
        this.scores = new Map();
        this.targetScore = 0;
        this.timePaused = false;
        this.ended = false;
        this.winner = undefined;
        this.botRequests = [];
        this.time = 0;
        this.human = undefined; // the soldier the user controls
        this.input = { x: 0, z: 0 }; // desired direction, each component -1..1
        this.firing = false; // the controlled soldier shoots the nearest enemy in range while true
        this.respawnDelay = 5; // seconds before a dead soldier redeploys (assumption: Portal's default is a few seconds)
        this.deployEnabled = true; // `mod.EnableAllPlayerDeploy`: whether players can deploy at all (AI are not affected)

        // The UI shows the controlled soldier's view: a widget made for a player or a team is drawn only when that is the controlled
        // soldier or its team. (With nobody controlled, everything is drawn.)
        this.ui = new PortalUI({ messageText: message => this.host.core.messageText(message), lenient: true,
            receiver: target => !this.human || (target.type === 'Team' ? target === this.human.team : target === this.human),
            viewer: () => (this.human ? `${this.human.id}:${this.human.team?.id}` : ''),
            warn: text => this.host.warnings.push(text) });
        this.ui.onButtonEvent = (widget, event) => { if (this.human) this.fire('OnPlayerUIButtonEvent', this.human, widget, event); };
        this.capture = new CaptureSystem(this.world, (name, ...args) => this.fire(name, ...args));
        this.mcom = new MCOMSystem(this.world, (name, ...args) => this.fire(name, ...args));
        this.combat = new CombatSystem(this);
        this.host = new PortalHost({ strings, seed, probe, families: [this.ui.api, createWorldApi(this.world, this)] });
        this.host.track('Player', () => this.world.players);
        this.host.track('Team', () => this.world.teams.slice(1));
        for (const type of this.world.byType.keys()) this.host.track(type, () => this.world.all(type));
    }

    /** Fire-and-forget event dispatch; failures are recorded in host.errors. */
    fire(name, ...args) { return this.host.emit(name, ...args).catch(() => {}); }

    /**
     * Dispatches an event and waits for its handler to settle, except for what it is waiting on: scripts routinely `await mod.Wait(...)`
     * inside a handler, and time only moves in `step`, so waiting for the whole handler would never finish.
     */
    async dispatch(name, ...args) {
        const done = this.fire(name, ...args);
        await Promise.race([done, this.host.scheduler.advance(0)]);
    }

    load(createEvents) { this.host.load(createEvents); return this; }

    /**
     * The team an HQ belongs to: the one a script gave it (`mod.SetHQTeam`), else the map's `Team` property, else a `TEAM_<n>` name,
     * else its ObjId when that is a team id, else 3xx for team 1 and 4xx for team 2.
     */
    hqTeam(hq) {
        if (hq.assignedTeam !== undefined) return hq.assignedTeam;
        const property = teamIdOf(hq.Team);
        if (property !== undefined) return property;
        const named = /TEAM_?(\d)/i.exec(hq.name ?? '');
        if (named) return Number(named[1]);
        if (hq.id === 1 || hq.id === 2) return hq.id;
        return { 3: 1, 4: 2 }[Math.floor(hq.id / 100)];
    }

    /**
     * Where a soldier of `team` stands at the start: a spawn of the team's first enabled HQ (scripts turn HQs on and off, for
     * example one per sector), else any HQ spawn. (Assumption: the real choice is the player's on the deploy screen.)
     */
    spawnPosition(team) {
        const hqs = this.world.all('HQ');
        const hq = hqs.find(h => h.enabled !== false && this.hqTeam(h) === team.id) ?? hqs.find(h => h.id === team.id) ?? hqs[0];
        const spawn = hq?.InfantrySpawns?.[0];
        return (spawn?.position ?? hq?.position ?? vec());
    }

    /**
     * Where a soldier of `team` deploys: one of the infantry spawn points of a capture point the team owns, else the HQ.
     * (Assumption: Portal's deploy screen offers owned objectives; the real choice is the player's.)
     */
    deployPosition(team) {
        const spawns = this.world.all('CapturePoint')
            .filter(point => point.owner === team)
            .flatMap(point => point[`InfantrySpawnPoints_Team${team.id}`] ?? [])
            .filter(spawn => spawn?.position);
        if (!spawns.length) return this.spawnPosition(team);
        return spawns[Math.floor(this.host.core.random() * spawns.length)].position;
    }

    addSoldier({ team, ai = true, name } = {}) {
        return this.world.addPlayer({ team, ai, name, position: this.spawnPosition(this.world.team(team)) });
    }

    /**
     * The enabled interact point nearest to a living player within reach, else undefined. (Assumptions: a point is enabled until
     * the script turns it off with `mod.EnableInteractPoint`, and a player reaches it from 3 metres.)
     */
    nearbyInteractPoint(player, reach = 3) {
        if (!player?.alive) return undefined;
        let best, bestDistance = reach;
        for (const point of this.world.all('InteractPoint')) {
            if (point.enabled === false || !point.position) continue;
            const d = Math.hypot(point.position.x - player.position.x, point.position.z - player.position.z);
            if (d <= bestDistance) { best = point; bestDistance = d; }
        }
        return best;
    }

    /** The controlled soldier presses the interact key: `OnPlayerInteract` for the point it stands at. Returns whether there was one. */
    interact() {
        if (this.ui.inputMode) return false;
        const point = this.nearbyInteractPoint(this.human);
        if (!point) return false;
        this.fire('OnPlayerInteract', this.human, point);
        return true;
    }

    /** Whether a player may deploy now:`mod.EnablePlayerDeploy` for that player, else `mod.EnableAllPlayerDeploy`. AI are not held back. */
    canDeploy(player) { return player.ai || (player.deployAllowed ?? this.deployEnabled); }

    /** Seconds before a dead or undeployed player redeploys: `mod.SetRedeployTime` for that player, else the default. */
    redeployDelay(player) { return player.redeployTime ?? this.respawnDelay; }

    /** `mod.DeployPlayer`: deploys a player that is waiting, whether or not deploying is enabled. */
    deployNow(player) {
        if (player.alive) return;
        player.diedAt = undefined;
        player.undeployed = false;
        this.deploy(player);
    }

    /**
     * `mod.SpawnPlayerFromSpawnPoint`: deploys a waiting player at a given spot now, whether or not deploying is enabled (a script
     * calls it from `OnPlayerUndeploy` to send a player somewhere other than the usual deploy points, such as a jail).
     */
    spawnFrom(player, position) {
        if (player.alive) return;
        player.spawnAt = position;
        this.deployNow(player);
    }

    async deploy(player) {
        player.alive = true;
        player.health = player.maxHealth;
        player.position = { ...(player.spawnAt ?? this.deployPosition(player.team)) };
        player.spawnAt = undefined;
        player.cooldown = 0;
        await this.dispatch('OnPlayerDeployed', player);
    }

    /**
     * Joins existing players, starts the game mode, then deploys them. Ongoing rules tick once before the game mode
     * starts: the Conquest, Breakthrough and Rush templates set the variables that `OnGameModeStarted` reads in an
     * Ongoing rule, so that ordering is part of Portal's behaviour.
     */
    async start() {
        this.host.tick();
        await this.host.scheduler.advance(0);
        for (const player of this.world.players) await this.dispatch('OnPlayerJoinGame', player);
        await this.dispatch('OnGameModeStarted');
        await this.spawnRequestedBots();
        for (const player of this.world.players.filter(p => !p.alive && this.canDeploy(p))) await this.deploy(player);
    }

    // actions used by the mod API
    requestBot(spawner, options) { this.botRequests.push({ spawner, ...options }); }

    /**
     * `mod.SpawnObject`: creates an object at runtime and returns it, as the SDK's examples use the result (they pass it to
     * `mod.UnspawnObject` and to calls that act on it). Interact points, AI spawners and world icons join the world, so the
     * `mod.Get*` lookups and the interact key find them. Anything else with a model size is a prop: drawn as a footprint, solid
     * when tall enough, and a cover when tall. Only a uniform scale is used. (Assumption: the position is the model's origin and
     * the rotation is not applied, so a turned prop is drawn unturned.)
     */
    spawnObject(asset, position, rotation, scale) {
        const type = String(asset);
        const at = { x: position?.x ?? 0, y: position?.y ?? 0, z: position?.z ?? 0 };
        const factor = scale?.x ?? 1;
        const entry = { type, asset: type, position: at, rotation: rotation ?? vec(), scale: { x: factor, y: factor, z: factor }, name: type };
        const size = isPropType(type) ? this.propSizes?.[type] : undefined;
        if (this.world.isRuntimeType(type)) return this.world.addRuntimeObject(entry);
        const object = { ...entry, runtime: true, id: this.world.nextRuntimeId++, spatialType: type };
        if (size) {
            object.size = size;
            object.prop = propFootprint(object, size, type, factor);
            this.propIndex.add(object.prop);
        } else if (isPropType(type) && !this.unsizedSpawns.has(type)) {
            this.unsizedSpawns.add(type);
            this.host?.warnings.push(`mod.SpawnObject: no model size for ${type}, so it is not drawn and has no collision`);
        }
        return object;
    }

    /** `mod.UnspawnObject`: removes an object spawned at runtime. */
    unspawnObject(object) {
        if (!object?.runtime || object.removed) return this.host?.warnings.push('mod.UnspawnObject: not an object spawned at runtime, ignored');
        object.removed = true;
        if (object.prop) this.propIndex.remove(object.prop);
        if (this.world.isRuntimeType(object.spatialType)) this.world.removeObject(object);
    }

    /** `mod.SetObjectTransform`: moves a spawned or placed object (or a player); a prop's footprint follows it. */
    setObjectTransform(object, transform) {
        const position = transform?.position;
        if (!object || !position) return this.host?.warnings.push('mod.SetObjectTransform: no such object or position, ignored');
        object.position = { x: position.x, y: position.y, z: position.z };
        if (transform.rotation) object.rotation = transform.rotation;
        if (object.prop) {
            this.propIndex.remove(object.prop);
            object.prop = propFootprint(object, object.size, object.type, object.scale?.x ?? 1);
            this.propIndex.add(object.prop);
        }
    }

    /** `mod.UnspawnAllAIsFromAISpawner`: every bot this spawner made leaves the game, and its pending requests are dropped. */
    unspawnAllAIs(spawner) {
        this.botRequests = this.botRequests.filter(request => request.spawner !== spawner);
        for (const player of this.world.players.filter(p => p.ai && p.spawner === spawner)) {
            player.alive = false;
            this.world.removePlayer(player);
            this.fire('OnPlayerUndeploy', player).then(() => this.fire('OnPlayerLeaveGame', player.id));
        }
    }
    /**
     * `mod.UndeployPlayer`. A human goes back to the deploy screen. An AI soldier has none, so it leaves the game, whether it is
     * alive or lying dead, and the script's own AI top-up spawns a replacement: Breakthrough undeploys AI that spawned out of place and counts `AllPlayers`
     * to decide when to spawn more. (Inferred from that script; not observed.)
     */
    undeploy(player) {
        if (!this.world.players.includes(player)) return; // already gone
        if (!player.alive && !player.ai) return; // a dead person is already waiting at the deploy screen
        player.alive = false;
        if (player.ai) {
            this.world.removePlayer(player);
            this.fire('OnPlayerUndeploy', player).then(() => this.fire('OnPlayerLeaveGame', player.id));
            return;
        }
        // Back to the deploy screen: the player deploys again after the redeploy time, if deploying is allowed.
        player.diedAt = this.time;
        player.undeployed = true;
        this.fire('OnPlayerUndeploy', player);
    }
    damage(player, amount, giver = player) {
        if (!player.alive) return;
        player.health -= amount;
        this.fire('OnPlayerDamaged', player, giver, 'Default', 0);
        if (player.health > 0) return;
        player.health = 0;
        player.alive = false;
        player.diedAt = this.time;
        this.fire('OnPlayerDied', player, giver, 'Default', 0);
        this.fire('OnPlayerEarnedKill', giver, player, 'Default', 0);
    }

    /**
     * Dead soldiers redeploy after the respawn delay. AI soldiers whose spawner was told `mod.AISetUnspawnOnDead(spawner, true)`
     * instead leave the game after the spawner's unspawn delay (`mod.SetUnspawnDelayInSeconds`, default 3 s here). Without that
     * call, AI stay in the game and redeploy like players: the option's documentation suggests it controls whether
     * AI leave the game when killed.
     */
    async cleanUpDead() {
        // A person who has not deployed yet (deploying was off when the match started) deploys once deploying is allowed.
        for (const player of this.world.players.filter(p => !p.ai && !p.alive && p.diedAt === undefined && this.canDeploy(p))) await this.deploy(player);
        for (const player of this.world.players.filter(p => !p.alive && p.diedAt !== undefined)) {
            const waited = this.time - player.diedAt;
            const spawner = player.spawner;
            if (player.ai && spawner?.unspawnOnDead) {
                if (waited < (spawner.unspawnDelay ?? 3)) continue;
                this.world.removePlayer(player);
                await this.dispatch('OnPlayerUndeploy', player);
                await this.dispatch('OnPlayerLeaveGame', player.id);
            } else if (waited >= this.redeployDelay(player) && this.canDeploy(player)) {
                const undeployed = player.undeployed; // already announced when it was undeployed
                player.diedAt = undefined;
                player.undeployed = false;
                if (!undeployed) await this.dispatch('OnPlayerUndeploy', player);
                if (!player.alive) await this.deploy(player); // the script may have deployed it itself (mod.SpawnPlayerFromSpawnPoint)

            }
        }
    }
    end(winner) {
        if (this.ended) return;
        this.ended = true;
        this.winner = winner;
        this.fire('OnGameModeEnding');
    }

    async spawnRequestedBots() {
        for (const request of this.botRequests.splice(0)) {
            const team = request.team ?? this.world.team(1);
            const bot = this.world.addPlayer({ team: team.id, ai: true, name: request.name ? this.host.core.messageText(request.name) : 'Bot',
                position: { ...(request.spawner?.position ?? vec()) } });
            bot.alive = true;
            bot.spawner = request.spawner;
            await this.dispatch('OnPlayerJoinGame', bot);
            await this.dispatch('OnSpawnerSpawned', bot, request.spawner);
            await this.dispatch('OnPlayerDeployed', bot);
        }
    }

    /**
     * Where a `battlefield` soldier heads: the nearest enabled capture point its team does not hold fully (not owned, or
     * owned but partly neutralized), else the nearest enemy-owned or neutral one, else nowhere. (Assumption: Portal's
     * battlefield AI plays the objectives; its real target choice is not known.)
     */
    battlefieldTarget(player) {
        let best, bestDistance = Infinity;
        for (const point of this.world.all('CapturePoint')) {
            if (!point.enabled || (point.owner === player.team && point.progress >= 1)) continue;
            const d = Math.hypot(point.position.x - player.position.x, point.position.z - player.position.z);
            if (d < bestDistance) { best = point; bestDistance = d; }
        }
        return best;
    }

    /**
     * What a simulated player does when no script orders it: with MCOMs enabled, attackers go to the nearest one they attack and
     * defenders to an armed one they defend (else the nearest); otherwise the battlefield target. (Assumption: a stand-in for human players.)
     */
    objectiveGoal(player) {
        const mcoms = this.world.all('MCOM').filter(m => m.enabled && m.state !== 'destroyed');
        if (!mcoms.length) return this.battlefieldTarget(player);
        return this.mcomAssignments(player.team, mcoms).get(player);
    }

    /**
     * Which enabled MCOM each simulated player of a team heads for, so the team spreads over the active MCOMs instead of all going
     * to one. A team defends the MCOMs it defends, else attacks the others. The shares follow a weight per MCOM: an armed MCOM
     * draws most of its defenders (to defuse it, weight 3, against 1 for one not armed) and some of its attackers (to protect it,
     * weight 0.5, against 1 for one still to arm). The plan is made when the MCOMs or the team's players change, and each player
     * goes to the MCOM that has the smallest share so far for its weight, the nearest one on a tie. (Assumption: a stand-in for
     * people choosing where to go; the real game's behaviour is not known.)
     */
    mcomAssignments(team, mcoms) {
        const defended = mcoms.filter(m => m.defenders === team);
        const targets = (defended.length ? defended : mcoms).map(mcom => ({ mcom,
            weight: defended.length ? (mcom.state === 'armed' ? 3 : 1) : (mcom.state === 'armed' ? 0.5 : 1) }));
        const bots = this.world.players.filter(p => p.team === team && p.simulated && p !== this.human && !p.behavior).sort((a, b) => a.id - b.id);
        const key = targets.map(t => `${t.mcom.id}:${t.mcom.state}`).join(',') + '|' + bots.map(p => p.id).join(',');
        this.mcomPlans ??= new Map();
        const cached = this.mcomPlans.get(team.id);
        if (cached?.key === key) return cached.plan;
        const plan = new Map(), counts = new Map(targets.map(t => [t, 0]));
        for (const bot of bots) {
            let best, bestScore = Infinity, bestDistance = Infinity;
            for (const target of targets) {
                const score = (counts.get(target) + 1) / target.weight;
                const d = Math.hypot(target.mcom.position.x - bot.position.x, target.mcom.position.z - bot.position.z);
                if (score < bestScore - 1e-9 || (Math.abs(score - bestScore) <= 1e-9 && d < bestDistance)) { best = target; bestScore = score; bestDistance = d; }
            }
            counts.set(best, counts.get(best) + 1);
            plan.set(bot, best.mcom);
        }
        this.mcomPlans.set(team.id, { key, plan });
        return plan;
    }

    /**
     * Adds simulated players (they look like human players to the script, and play the objectives and fight on their own) until
     * each team has `perTeam` soldiers (one number for both teams, or `{ 1: n, 2: n }`). For experiences with no AI spawners,
     * which expect people to fill the teams.
     */
    fillTeams(perTeam) {
        for (const team of [1, 2]) {
            const target = typeof perTeam === 'number' ? perTeam : perTeam[team] ?? 0;
            let count = this.world.players.filter(p => p.team.id === team).length;
            for (; count < target; count++) {
                const soldier = this.world.addPlayer({ team, ai: false, name: `Player ${team}-${count + 1}`, position: this.spawnPosition(this.world.team(team)) });
                soldier.simulated = true;
            }
        }
    }

    /**
     * The controlled soldier moves with `input`; scripted soldiers walk straight toward the position of their current order
     * (a `battlefield` order walks to an objective, see `battlefieldTarget`). Each soldier gets a velocity and faces its
     * movement, or the enemy it is fighting. Overlapping soldiers are then pushed apart.
     */
    moveSoldiers(dt) {
        const alive = this.world.alivePlayers();
        for (const player of alive) {
            const from = player.position;
            this.moveSoldier(player, dt);
            player.velocity = dt > 0 ? { x: (player.position.x - from.x) / dt, y: 0, z: (player.position.z - from.z) / dt } : { x: 0, y: 0, z: 0 };
            const look = player.engaging?.alive ? { x: player.engaging.position.x - from.x, z: player.engaging.position.z - from.z } : player.velocity;
            if (Math.hypot(look.x, look.z) > 1e-6) player.rotation = { x: 0, y: Math.atan2(look.x, look.z), z: 0 };
        }
        this.separate(alive);
    }

    moveSoldier(player, dt) {
        if (player.engaging?.alive) return; // fighting: AI soldiers stop to shoot
        if (player === this.human) {
            const length = Math.hypot(this.input.x, this.input.z);
            if (length > 0) {
                const step = (HUMAN_SPEED * dt) / Math.max(1, length);
                const to = this.propIndex.move(player.position, { x: player.position.x + this.input.x * step, z: player.position.z + this.input.z * step });
                player.position = { x: to.x, y: player.position.y, z: to.z };
            }
            return;
        }
        const order = player.behavior;
        const goal = order?.kind === 'battlefield' ? this.battlefieldTarget(player)
            : order ?? (player.simulated ? this.objectiveGoal(player) : undefined);
        if (!goal?.position) return;
        const speed = MOVE_SPEED[player.moveSpeed] ?? MOVE_SPEED.Run;
        const dx = goal.position.x - player.position.x, dz = goal.position.z - player.position.z;
        const distance = Math.hypot(dx, dz);
        // A simulated defender holds a ring around an MCOM that is not armed instead of standing on it, and closes in to defuse once it is.
        const holding = !order && goal.type === 'MCOM' && goal.defenders === player.team && goal.state !== 'armed';
        const radius = order?.kind === 'defend' ? Math.max(order.maxDistance ?? 0, ARRIVED) : holding ? DEFEND_RADIUS : ARRIVED;
        if (distance <= radius) {
            if (order?.kind === 'moveTo') {
                player.behavior = undefined;
                this.fire('OnAIMoveToSucceeded', player);
            }
            return;
        }
        const step = Math.min(distance, speed * dt);
        const to = this.propIndex.move(player.position, { x: player.position.x + (dx / distance) * step, z: player.position.z + (dz / distance) * step });
        player.position = { x: to.x, y: player.position.y, z: to.z };
    }

    /** Pushes soldiers that are closer than SEPARATION apart, half the overlap each (a coincident pair splits along x). */
    separate(soldiers) {
        for (let i = 0; i < soldiers.length; i++) {
            for (let j = i + 1; j < soldiers.length; j++) {
                const a = soldiers[i].position, b = soldiers[j].position;
                const dx = b.x - a.x, dz = b.z - a.z;
                const d = Math.hypot(dx, dz);
                if (d >= SEPARATION) continue;
                const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0;
                const push = (SEPARATION - d) / 2;
                soldiers[i].position = { ...a, x: a.x - ux * push, z: a.z - uz * push };
                soldiers[j].position = { ...b, x: b.x + ux * push, z: b.z + uz * push };
            }
        }
    }

    /** Advances the match by `seconds` of simulated time, in sub-steps of at most `maxStep` seconds. */
    async step(seconds, maxStep = 0.1) {
        let left = seconds;
        do {
            if (this.ended) return;
            const dt = Math.min(maxStep, left);
            left -= dt;
            this.time += dt;
            this.moveSoldiers(dt);
            this.capture.update(dt);
            this.mcom.update(dt);
            this.combat.update(dt);
            await this.cleanUpDead();
            await this.spawnRequestedBots();
            await this.host.advance(dt, dt);
        } while (left > 1e-9);
    }

    dispose() { this.host.dispose(); }
}
