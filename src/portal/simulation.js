import { createWorldApi } from './api.js';
import { CaptureSystem } from './capture.js';
import { PortalHost } from './host.js';
import { PortalUI } from './ui.js';
import { World, vec } from './world.js';

/** Metres per second for `mod.MoveSpeed` values (estimates, not measurements). */
const MOVE_SPEED = { Walk: 2.5, Run: 5, Sprint: 7 };
const ARRIVED = 3; // metres

/**
 * One simulated Portal match: a world built from a spatial file, a rules script running on a virtual clock, capture
 * points, and scripted soldiers that follow the script's AI orders. There is no combat or navigation: soldiers walk in
 * straight lines and deaths only happen through `mod.DealDamage` or explicit calls.
 */
export class PortalSimulation {
    constructor({ strings = {}, spatial, seed = 1, probe = false } = {}) {
        this.world = new World();
        if (spatial) this.world.loadSpatial(spatial);
        this.scores = new Map();
        this.targetScore = 0;
        this.timePaused = false;
        this.ended = false;
        this.winner = undefined;
        this.botRequests = [];
        this.time = 0;

        this.ui = new PortalUI({ messageText: message => this.host.core.messageText(message), receiver: () => true });
        this.capture = new CaptureSystem(this.world, (name, ...args) => this.fire(name, ...args));
        this.host = new PortalHost({ strings, seed, probe, families: [this.ui.api, createWorldApi(this.world, this)] });
        this.host.track('Player', () => this.world.players);
        this.host.track('Team', () => this.world.teams.slice(1));
        for (const type of this.world.byType.keys()) this.host.track(type, () => this.world.all(type));
    }

    /** Fire-and-forget event dispatch; failures are recorded in host.errors. */
    fire(name, ...args) { return this.host.emit(name, ...args).catch(() => {}); }

    load(createEvents) { this.host.load(createEvents); return this; }

    /** A soldier standing at the team's HQ spawn (HQ ObjId equals the team id, as in the SDK's Conquest maps). */
    spawnPosition(team) {
        const hq = this.world.find('HQ', team.id) ?? this.world.all('HQ')[0];
        const spawn = hq?.InfantrySpawns?.[0];
        return (spawn?.position ?? hq?.position ?? vec());
    }

    addSoldier({ team, ai = true, name } = {}) {
        return this.world.addPlayer({ team, ai, name, position: this.spawnPosition(this.world.team(team)) });
    }

    async deploy(player) {
        player.alive = true;
        player.health = player.maxHealth;
        player.position = { ...this.spawnPosition(player.team) };
        await this.fire('OnPlayerDeployed', player);
    }

    /**
     * Joins existing players, starts the game mode, then deploys them. Ongoing rules tick once before the game mode
     * starts: the Conquest, Breakthrough and Rush templates set the variables that `OnGameModeStarted` reads in an
     * Ongoing rule, so that ordering is part of Portal's behaviour.
     */
    async start() {
        this.host.tick();
        await this.host.scheduler.advance(0);
        for (const player of this.world.players) await this.fire('OnPlayerJoinGame', player);
        await this.fire('OnGameModeStarted');
        await this.spawnRequestedBots();
        for (const player of this.world.players.filter(p => !p.alive)) await this.deploy(player);
    }

    // actions used by the mod API
    requestBot(spawner, options) { this.botRequests.push({ spawner, ...options }); }
    undeploy(player) {
        if (!player.alive) return;
        player.alive = false;
        this.fire('OnPlayerUndeploy', player);
    }
    damage(player, amount, giver = player) {
        if (!player.alive) return;
        player.health -= amount;
        if (player.health > 0) return;
        player.health = 0;
        player.alive = false;
        this.fire('OnPlayerDied', player, giver, 'Default', 0);
        this.fire('OnPlayerEarnedKill', giver, player, 'Default', 0);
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
            await this.fire('OnPlayerJoinGame', bot);
            await this.fire('OnSpawnerSpawned', bot, request.spawner);
            await this.fire('OnPlayerDeployed', bot);
        }
    }

    /** Scripted soldiers walk straight toward the position of their current order. */
    moveSoldiers(dt) {
        for (const player of this.world.alivePlayers()) {
            const order = player.behavior;
            if (!order?.position) continue;
            const speed = MOVE_SPEED[player.moveSpeed] ?? MOVE_SPEED.Run;
            const dx = order.position.x - player.position.x, dz = order.position.z - player.position.z;
            const distance = Math.hypot(dx, dz);
            const radius = order.kind === 'defend' ? Math.max(order.maxDistance ?? 0, ARRIVED) : ARRIVED;
            if (distance <= radius) {
                if (order.kind === 'moveTo') {
                    player.behavior = undefined;
                    this.fire('OnAIMoveToSucceeded', player);
                }
                continue;
            }
            const step = Math.min(distance, speed * dt);
            player.position = { x: player.position.x + (dx / distance) * step, y: player.position.y, z: player.position.z + (dz / distance) * step };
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
            await this.spawnRequestedBots();
            await this.host.advance(dt, dt);
        } while (left > 1e-9);
    }

    dispose() { this.host.dispose(); }
}
