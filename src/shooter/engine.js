// Port of Arcade Shooter's shooter.ts engine (MIT, same author; see THIRD_PARTY_NOTICES.md)
// onto the Arcade-derived core. Two teams, two players each. The engine owns match
// state; modes own rules. Differences from the MakeCode original:
//   - The HUD is drawn by the Portal UI layer (hud.js), not the 160x120 framebuffer.
//   - No `pause`: endMatch ends the game immediately.
//   - Configuration problems stop the game and set `error` instead of showing a splash.
import { ArcadeImage } from '../core/image.js';
import { SpriteFlag } from '../core/runtime.js';
import { TILE } from './maps.js';
import { Pathing, Field, Bot } from './pathing.js';
import { createWeapon } from './weapons.js';
import { Modifiers } from './modifiers.js';
import { Messages } from './messages.js';

export const Mode = Object.freeze({ Deathmatch: 0, GunGame: 1, None: 2 });

const SOLDIER = `
    ..8888..
    .888888.
    88188188
    88f88f88
    88888888
    .888888.
    .8.88.8.
    .8....8.
`;

/** The soldier sprite: blue by default, red when `red`; a white helmet stripe marks the controlled soldier. */
export function createSoldierImage({ red = false, human = false } = {}) {
    const picture = ArcadeImage.fromText(SOLDIER);
    if (red) picture.replace(8, 2);
    if (human) for (let px = 2; px <= 5; px++) picture.setPixel(px, 0, 1);
    return picture;
}

export class Soldier {
    constructor(sprite, health, pathing) {
        this.sprite = sprite;
        this.health = health;
        this.nextShotAt = 0;
        this.navigation = null;
        this.field = new Field(pathing); // one body, discarded on death
    }
}

export class Team {
    score = 0;
    constructor(id) { this.id = id; }
}

export class Player {
    soldier = null;
    respawnAt = 0;
    score = 0;
    eliminations = 0;
    deaths = 0;
    variables = [];
    constructor(team, human, spawnIndex, weapon) {
        this.team = team;
        this.human = human;
        this.spawnIndex = spawnIndex;
        this.weapon = weapon;
        this.name = human ? 'YOU' : team === 0 ? 'BLUE BOT' : `RED ${spawnIndex + 1}`;
    }
}

export class Shooter {
    Player = Player;
    Team = Team;
    Mode = Mode;

    constructor(arcade, { botSpeed = 10, humanSpeed = 70 } = {}) {
        this.arcade = arcade;
        this.modifiers = new Modifiers();
        this.messages = new Messages(this, () => arcade.time);
        this.weaponDamage = 34;
        this.fireInterval = 750;
        this.projectileSpeed = 80;
        this.soldierHealth = 100;
        this.botSpeed = botSpeed;
        this.humanSpeed = humanSpeed; // pixels per second; Arcade Shooter uses 70
        this.respawnDelay = 5000;
        this.started = false;
        this.finished = false;
        this.error = null;
        this.winner = null;
        this.player = null;
        this.facingX = 1;
        this.facingY = 0;
        this.selectedMode = Mode.None;
        this.targetScore = 0;
        this.modeIds = [];
        this.modeInitializers = [];
        this.startedHandlers = [];
        this.deployedHandlers = [];
        this.eliminationHandlers = [];
        this.soldierKind = arcade.SpriteKind.create();
        this.blueShotKind = arcade.SpriteKind.create();
        this.redShotKind = arcade.SpriteKind.create();
        this.spentShotKind = arcade.SpriteKind.create();
        this.blueSpawns = [];
        this.redSpawns = [];
        this.players = [];
        this.shots = [];
        this.teams = [new Team(0), new Team(1)];
        this.pathing = null;
    }

    // ---- Registration (before the match starts) ----
    onElimination(handler) { if (!this.started && handler) this.eliminationHandlers.push(handler); }
    onDeployed(handler) { if (!this.started && handler) this.deployedHandlers.push(handler); }
    /** Called once after map validation and initial spawns, before initial deployment events. */
    onMatchStarted(handler) { if (!this.started && handler) this.startedHandlers.push(handler); }
    /** Mode files register their rules; startGame runs only the selected mode's initializer. */
    registerMode(mode, initialize) {
        if (!this.started && initialize) { this.modeIds.push(mode); this.modeInitializers.push(initialize); }
    }
    setMode(mode) { if (!this.started) this.selectedMode = mode; }
    createWeapon(...args) { return createWeapon(...args); }
    giveWeapon(player, weapon) { if (player && weapon) player.weapon = weapon; }

    /** Set the starting weapon for both teams. Ignored once the match has started. */
    setWeapon(damage, interval, speed) {
        if (this.started) return;
        const weapon = createWeapon(damage, interval, speed);
        this.weaponDamage = weapon.damage;
        this.fireInterval = weapon.interval;
        this.projectileSpeed = weapon.speed;
    }
    /** Health and respawn for everyone, movement speed for the three computer players. */
    setSoldiers(hitPoints, speed, interval) {
        if (this.started) return;
        this.modifiers.setMaxHealth(hitPoints);
        this.botSpeed = Math.max(1, Math.round(speed));
        this.modifiers.setRespawnSeconds(Math.max(1000, Math.round(interval)) / 1000);
    }

    // ---- Queries ----
    allPlayers() { return this.players.slice(); }
    teamById(id) { return id === 0 || id === 1 ? this.teams[id] : null; }
    getTeam(player) { return this.teams[player.team]; }
    isHuman(player) { return player.human; }
    getDisplayName(player) { return player.name; }
    isAlive(player) { return player.soldier != null; }
    getEliminations(player) { return player.eliminations; }
    getDeaths(player) { return player.deaths; }
    getScore(target) { return target.score; }
    setScore(target, score) { if (!this.finished) target.score = Math.max(0, Math.round(score)); }
    setTargetScore(score) { if (!this.finished) this.targetScore = Math.max(0, Math.round(score)); }
    getTargetScore() { return this.targetScore; }

    /** Numeric slots start at zero and survive every soldier body. */
    getVariable(player, index) {
        index = Math.round(index);
        return index < 0 || index >= player.variables.length ? 0 : player.variables[index];
    }
    setVariable(player, index, value) {
        index = Math.round(index);
        if (index < 0 || index > 31 || this.finished) return;
        while (player.variables.length <= index) player.variables.push(0);
        player.variables[index] = value;
    }

    /** A player winner wins for their team in this 2v2 engine. */
    endMatch(winner) {
        if (!this.started || this.finished) return;
        this.finished = true;
        const team = winner instanceof Team ? winner : this.getTeam(winner);
        this.winner = team;
        this.arcade.game.over(team.id === 0);
    }

    // ---- Internals ----
    #playerFor(sprite) {
        return this.players.find(p => p.soldier && p.soldier.sprite === sprite) ?? null;
    }

    #retire(owner) {
        const sprite = owner.soldier.sprite;
        owner.soldier = null;
        owner.respawnAt = this.arcade.time + this.respawnDelay;
        if (owner.human) {
            this.arcade.controller.moveSprite(sprite, 0, 0);
            // Hold the last view while waiting; respawn binds the new body.
            this.arcade.camera.sprite = null;
            this.player = null;
        }
        sprite.destroy();
    }

    #deployed(owner) { for (const handler of this.deployedHandlers) handler(owner); }

    #spawn(owner, now, notify = true) {
        const entries = owner.team === 0 ? this.blueSpawns : this.redSpawns;
        for (let offset = 0; offset < entries.length; offset++) {
            const index = (owner.spawnIndex + offset) % entries.length;
            const location = entries[index];
            if (!this.pathing.walkable(location.column, location.row)) continue;
            const x = (location.column + 0.5) * this.pathing.size();
            const y = (location.row + 0.5) * this.pathing.size();
            const occupied = this.players.some(p => {
                const other = p.soldier?.sprite;
                return other && Math.abs(other.x - x) < 12 && Math.abs(other.y - y) < 12;
            });
            if (occupied) continue;
            // The white helmet stripe distinguishes the human from the blue bot.
            const picture = createSoldierImage({ red: owner.team === 1, human: owner.human });
            const sprite = this.arcade.sprites.create(picture, this.soldierKind);
            sprite.setPosition(location.x, location.y);
            const soldier = new Soldier(sprite, this.soldierHealth, this.pathing);
            owner.soldier = soldier;
            soldier.nextShotAt = now + owner.weapon.interval;
            owner.spawnIndex = (index + 1) % entries.length;
            soldier.field.refresh(sprite, now, true);
            if (owner.human) {
                this.player = sprite;
                this.facingX = 1;
                this.facingY = 0;
                this.arcade.controller.moveSprite(sprite, this.humanSpeed, this.humanSpeed);
                this.arcade.camera.follow(sprite);
            } else {
                soldier.navigation = new Bot(this.pathing, sprite, this.botSpeed);
            }
            if (notify) this.#deployed(owner);
            return;
        }
        // Occupied/blocked points delay this player; never create another slot.
    }

    #fire(owner, dx, dy, now) {
        const soldier = owner.soldier;
        const weapon = owner.weapon;
        if (now < soldier.nextShotAt) return;
        const picture = ArcadeImage.fromText('55\n55');
        picture.replace(5, weapon.color > 0 ? weapon.color : owner.team === 0 ? 5 : 3);
        const shot = this.arcade.sprites.createProjectileFromSprite(picture, soldier.sprite, dx * weapon.speed, dy * weapon.speed);
        this.shots.push({ sprite: shot, attacker: owner, damage: weapon.damage, weapon });
        shot.setKind(owner.team === 0 ? this.blueShotKind : this.redShotKind);
        // Combat belongs to the map, not the human's current viewport.
        shot.setFlag(SpriteFlag.AutoDestroy, false);
        shot.setFlag(SpriteFlag.DestroyOnWall, true);
        shot.lifespan = Math.min(2500, Math.max(1, Math.floor(weapon.range * 1000 / weapon.speed)));
        soldier.nextShotAt = now + weapon.interval;
    }

    #forgetShot(sprite) {
        this.shots = this.shots.filter(s => s.sprite !== sprite);
    }

    #hit(shot, sprite, team, kind) {
        if (this.finished || shot.kind !== kind) return;
        const victim = this.#playerFor(sprite);
        if (!victim || (victim.team === team && !this.modifiers.friendlyFire)) return;
        const fired = this.shots.find(s => s.sprite === shot);
        if (!fired || fired.attacker === victim) return;
        shot.setKind(this.spentShotKind);
        this.shots = this.shots.filter(s => s !== fired);
        shot.destroy();
        this.dealDamage(victim, fired.damage, fired.attacker, fired.weapon);
    }

    /** Generic scripted damage. Omitting the attacker is self-inflicted damage. */
    dealDamage(victim, damage, attacker = null, weapon = null) {
        if (this.finished || !victim || !victim.soldier || !(damage > 0)) return;
        const scaled = damage * this.modifiers.incomingDamagePercent / 100;
        if (scaled <= 0) return;
        victim.soldier.health -= scaled;
        if (victim.soldier.health > 0) return;
        if (!attacker) attacker = victim;
        victim.deaths++;
        if (attacker !== victim && attacker.team !== victim.team) attacker.eliminations++;
        this.#retire(victim); // Untrack before destruction or event callbacks run.
        for (const handler of this.eliminationHandlers) handler(attacker, victim, weapon);
    }

    #targetFor(owner, now) {
        const soldier = owner.soldier;
        let target = null, best = 1000000;
        const column = Math.floor(soldier.sprite.x / this.pathing.size());
        const row = Math.floor(soldier.sprite.y / this.pathing.size());
        for (const candidate of this.players) {
            const other = candidate.soldier;
            if (!other || candidate.team === owner.team) continue;
            other.field.refresh(other.sprite, now);
            if (!other.field.reachable(column, row)) continue;
            const dx = other.sprite.x - soldier.sprite.x;
            const dy = other.sprite.y - soldier.sprite.y;
            const distance = other.field.distances[row * this.pathing.width() + column] * this.pathing.size()
                + Math.sqrt(dx * dx + dy * dy) / 1000;
            if (distance < best) { best = distance; target = other; }
        }
        return target;
    }

    #updateBot(owner, now) {
        const soldier = owner.soldier;
        const target = this.#targetFor(owner, now);
        soldier.sprite.vx = 0;
        soldier.sprite.vy = 0;
        if (!target) return;
        const dx = target.sprite.x - soldier.sprite.x;
        const dy = target.sprite.y - soldier.sprite.y;
        const { x, y } = soldier.sprite;
        if (Math.abs(dx) <= owner.weapon.range && Math.abs(dy) <= 3 && this.pathing.clearLine(x, y, target.sprite.x, y)) {
            this.#fire(owner, dx < 0 ? -1 : 1, 0, now);
        } else if (Math.abs(dy) <= owner.weapon.range && Math.abs(dx) <= 3 && this.pathing.clearLine(x, y, x, target.sprite.y)) {
            this.#fire(owner, 0, dy < 0 ? -1 : 1, now);
        } else {
            soldier.navigation.update(target.sprite, target.field);
        }
    }

    #fail(message) {
        this.finished = true;
        this.error = message;
        this.arcade.game.over(false);
    }

    /** Start the match: you and a blue computer teammate against two red computer players. */
    startGame() {
        if (this.started) return;
        const arcade = this.arcade;
        for (let i = 0; i < this.modeIds.length; i++) if (this.modeIds[i] === this.selectedMode) this.modeInitializers[i]();
        this.soldierHealth = this.modifiers.maxHealth;
        this.respawnDelay = this.modifiers.respawnSeconds * 1000;
        this.modifiers.lock();
        this.started = true;
        arcade.backgroundColor = 15;
        this.pathing = new Pathing(arcade.tileMap);
        this.blueSpawns = arcade.tileMap.getTilesByType(TILE.BlueSpawn);
        this.redSpawns = arcade.tileMap.getTilesByType(TILE.RedSpawn);
        const validBlue = this.blueSpawns.filter(l => this.pathing.walkable(l.column, l.row)).length;
        const validRed = this.redSpawns.filter(l => this.pathing.walkable(l.column, l.row)).length;
        if (validBlue < 2 || validRed < 2) return this.#fail('Add two walkable blue and two red spawn tiles.');
        const weapon = createWeapon(this.weaponDamage, this.fireInterval, this.projectileSpeed);
        this.players = [new Player(0, true, 0, weapon), new Player(0, false, 1, weapon),
            new Player(1, false, 0, weapon), new Player(1, false, 1, weapon)];
        arcade.sprites.onDestroyed(this.soldierKind, sprite => {
            const owner = this.#playerFor(sprite);
            if (owner) this.#retire(owner); // External removal is not an elimination.
        });
        for (const kind of [this.blueShotKind, this.redShotKind, this.spentShotKind])
            arcade.sprites.onDestroyed(kind, sprite => this.#forgetShot(sprite));
        arcade.sprites.onOverlap(this.blueShotKind, this.soldierKind, (shot, sprite) => this.#hit(shot, sprite, 0, this.blueShotKind));
        arcade.sprites.onOverlap(this.redShotKind, this.soldierKind, (shot, sprite) => this.#hit(shot, sprite, 1, this.redShotKind));
        const now = arcade.time;
        for (const owner of this.players) this.#spawn(owner, now, false);
        for (const location of [...this.blueSpawns, ...this.redSpawns]) {
            if (!this.players[0].soldier.field.reachable(location.column, location.row))
                return this.#fail('Connect every spawn tile with walkable floor.');
        }
        for (const handler of this.startedHandlers) handler();
        for (const owner of this.players) this.#deployed(owner);
        // Health bars are world-space; the HUD is screen-fixed and lives in the Portal UI layer.
        arcade.createRenderable(100, (target, camera) => {
            for (const owner of this.players) {
                const soldier = owner.soldier;
                if (!soldier) continue;
                const width = Math.max(1, Math.round(6 * soldier.health / this.soldierHealth));
                const x = Math.floor(soldier.sprite.x - camera.drawOffsetX - 3);
                const y = Math.floor(soldier.sprite.y - camera.drawOffsetY - 6);
                target.fillRect(x, y, 6, 1, 15);
                target.fillRect(x, y, width, 1, owner.team === 0 ? 9 : 2);
            }
        });
        arcade.game.onUpdate(() => {
            if (this.finished) return;
            const clock = arcade.time;
            this.messages.update(clock);
            for (const owner of this.players) {
                if (!owner.soldier && clock >= owner.respawnAt) this.#spawn(owner, clock);
                if (!owner.soldier) continue;
                if (owner.human) {
                    const body = this.player;
                    if (body.vx !== 0 || body.vy !== 0) {
                        if (Math.abs(body.vx) >= Math.abs(body.vy)) { this.facingX = body.vx > 0 ? 1 : -1; this.facingY = 0; }
                        else { this.facingX = 0; this.facingY = body.vy > 0 ? 1 : -1; }
                    }
                    if (arcade.controller.isPressed('a')) this.#fire(owner, this.facingX, this.facingY, clock);
                } else this.#updateBot(owner, clock);
            }
        });
    }
}
