import { PortalUI } from './ui.js';

const enumOf = names => Object.freeze(Object.fromEntries(names.map(name => [name, name])));

// A deterministic event harness, not a Battlefield combat/AI simulation.
export class PortalPreview {
    constructor(strings = {}) {
        this.strings = strings;
        this.clock = 0; this.players = []; this.timers = []; this.requests = [];
        this.teams = [0, 1, 2].map(id => ({ type: 'Team', id }));
        this.scores = new Map(); this.logs = []; this.notifications = [];
        this.ended = false; this.disposed = false;
        this.ui = new PortalUI({ messageText: message => this.messageText(message),
            receiver: target => target.type === 'Player' ? target === this.human : target === this.human?.team });
        const api = {
            ...this.ui.api,
            MoveSpeed: enumOf(['Walk', 'Run', 'Sprint']),
            SoldierStateBool: enumOf(['IsAISoldier', 'IsAlive']), Types: enumOf(['Player', 'Team']),
            InventorySlots: enumOf(['PrimaryWeapon', 'SecondaryWeapon', 'GadgetOne', 'GadgetTwo', 'Throwable', 'ClassGadget', 'MeleeWeapon']),
            Weapons: enumOf(['Sidearm_M45A1', 'SMG_PW5A3', 'Shotgun_M1014']), Gadgets: enumOf(['Melee_Combat_Knife']),
            stringkeys: new Proxy({}, { get: (_, key) => {
                if (!(key in strings)) throw new Error(`Missing string key: ${String(key)}`);
                return { stringKey: key };
            } }),
            Message: (key, ...args) => ({ key, args }),
            Equals: (a, b) => a === b,
            IsType: (object, type) => object?.type === type,
            GetObjId: object => object.id,
            GetTeam: value => typeof value === 'number' ? this.teams[value] : value.team,
            AllPlayers: () => this.players.slice(), GetAllPlayers: () => this.players.slice(),
            CountOf: array => array.length, ValueInArray: (array, index) => array[index],
            IsPlayerValid: player => this.players.includes(player),
            GetSoldierState: (player, state) => state === 'IsAlive' ? player.alive : player.ai,
            GetMatchTimeElapsed: () => this.clock,
            Wait: seconds => new Promise(resolve => {
                if (!this.disposed && !this.ended) this.timers.push({ at: this.clock + Math.max(0, seconds), resolve });
            }),
            GetSpawner: id => ({ type: 'Spawner', id }),
            AISetUnspawnOnDead: (spawner, enabled) => { this.unspawnBots = enabled; },
            SpawnAIFromAISpawner: (spawner, ...args) => this.requests.push({ spawner, team: args.at(-1), name: args.length > 1 ? this.messageText(args[0]) : 'Bot' }),
            SetFriendlyFire: enabled => { this.friendlyFire = enabled; },
            SetPlayerMaxHealth: (player, value) => { player.maxHealth = value; },
            SetPlayerIncomingDamageFactor: (player, value) => { player.damagePercent = value; },
            SetRedeployTime: (player, value) => { player.respawnSeconds = value; },
            Heal: (player, value) => { player.health = Math.min(player.maxHealth, (player.health || 0) + value); },
            AISetMoveSpeed: (player, value) => { player.moveSpeed = value; },
            AIBattlefieldBehavior: player => { player.behavior = 'not simulated'; },
            RemoveEquipment: (player, slot) => {
                if (!player.equipment.delete(slot)) throw new Error('NoWeaponOnSlot');
            },
            AddEquipment: (player, weapon, slot) => player.equipment.set(slot, weapon),
            ForceSwitchInventory: (player, slot) => { player.selectedSlot = slot; },
            SetGameModeScore: (target, score) => this.scores.set(target, score),
            GetGameModeScore: target => this.scores.get(target) || 0,
            SetGameModeTargetScore: score => { this.target = score; }, GetTargetScore: () => this.target || 0,
            EndGameMode: winner => {
                this.winner = winner; this.ended = true; this.timers.length = 0;
                this.notice(`TEAM ${winner.id} WINS`, 0);
            },
            DealDamage: (player, amount, giver = player) => {
                player.health -= amount;
                if (player.health <= 0) this.eliminate(giver, player).catch(error => this.fail(error));
            },
            DisplayNotificationMessage: (message, target) => this.notice(message, 3, target),
            CustomNotificationSlots: enumOf(['HeaderText', 'MessageText1', 'MessageText2', 'MessageText3', 'MessageText4']),
            DisplayCustomNotificationMessage: (message, slot, duration, target) => this.notice(message, duration, target, slot),
        };
        this.mod = new Proxy(api, { get: (object, key) => {
            if (!(key in object)) throw new Error(`Unsupported Portal API: mod.${String(key)}`);
            return object[key];
        } });
        this.modlib = { ConvertArray: array => array.slice(), ShowEventGameModeMessage: (message, target) => this.notice(message, 6, target) };
    }
    messageText(message) {
        if (message?.stringKey) return this.strings[message.stringKey];
        if (message?.key !== undefined) {
            let index = 0;
            return this.messageText(message.key).replace(/\{\}/g, () => this.messageText(message.args[index++] ?? ''));
        }
        if (message?.type === 'Player') return message.name;
        return String(message ?? '');
    }
    notice(message, seconds = 3, target, slot = 'notice') {
        if (target && !(target === this.human || target === this.human?.team)) return;
        this.notifications.push({ text: this.messageText(message), until: seconds > 0 ? this.clock + seconds : Infinity });
        const name = `preview-${slot}`;
        const old = this.ui.widgets.find(widget => widget.name === name);
        if (old) this.ui.api.DeleteUIWidget(old);
        const v = this.mod.CreateVector;
        this.mod.AddUIText(name, v(0, 175, 0), v(1100, 72, 0), this.mod.UIAnchor.TopCenter,
            this.mod.GetUIRoot(), true, 12, v(0, 0, 0), 0.8, this.mod.UIBgFill.Solid,
            message, 28, v(1, 1, 1), 1, this.mod.UIAnchor.Center);
        this.expiries ||= new Map();
        this.expiries.set(name, seconds > 0 ? this.clock + seconds : Infinity);
    }
    fail(error) { this.error = error.message; this.logs.push(error.message); }
    async emit(name, ...args) {
        if (this.disposed) return;
        try { await this.events?.[name]?.(...args); }
        catch (error) { this.fail(error); throw error; }
    }
    newPlayer(team, ai, name) {
        let id = 0;
        while (this.players.some(player => player.id === id)) id++;
        const player = { type: 'Player', id, team, ai, name, alive: true, health: 100, maxHealth: 100,
            equipment: new Map(), respawnSeconds: 5 };
        this.players.push(player);
        return player;
    }
    async start(createEvents) {
        this.events = createEvents(this.mod, this.modlib);
        this.human = this.newPlayer(this.teams[1], false, 'Player');
        await this.emit('OnPlayerJoinGame', this.human);
        await this.emit('OnGameModeStarted');
        await this.emit('OnPlayerDeployed', this.human);
    }
    async advance(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid elapsed time');
        let left = seconds;
        while (left > 1e-9 && !this.disposed && !this.ended) {
            const delta = Math.min(left, 0.25); left -= delta; this.clock += delta;
            const due = this.timers.filter(timer => timer.at <= this.clock + 1e-9);
            this.timers = this.timers.filter(timer => !due.includes(timer));
            due.forEach(timer => timer.resolve());
            await Promise.resolve(); await Promise.resolve();
            for (const request of this.requests.splice(0)) {
                const player = this.newPlayer(request.team, true, request.name);
                await this.emit('OnPlayerJoinGame', player);
                await this.emit('OnSpawnerSpawned', player, request.spawner);
                await this.emit('OnPlayerDeployed', player);
            }
            for (const player of this.players.filter(p => !p.ai && !p.alive && p.respawnAt <= this.clock)) {
                player.alive = true;
                await this.emit('OnPlayerDeployed', player);
            }
            for (const [name, until] of this.expiries || []) if (until <= this.clock) {
                const widget = this.ui.widgets.find(w => w.name === name);
                if (widget) this.ui.api.DeleteUIWidget(widget);
                this.expiries.delete(name);
            }
        }
    }
    async eliminate(attacker, victim) {
        if (this.ended || !attacker?.alive || !victim?.alive) return false;
        victim.alive = false; victim.health = 0;
        await this.emit('OnPlayerDied', victim, attacker, 0, 0);
        await this.emit('OnPlayerEarnedKill', attacker, victim, 0, 0);
        if (victim.ai && this.unspawnBots) {
            this.players = this.players.filter(player => player !== victim);
            await this.emit('OnPlayerLeaveGame', victim.id);
        } else victim.respawnAt = this.clock + victim.respawnSeconds;
        return true;
    }
    async teamKill(team) {
        const attacker = this.players.find(p => p.team.id === team && p.alive);
        const victim = this.players.find(p => p.team.id !== team && p.alive);
        return this.eliminate(attacker, victim);
    }
    dispose() { this.disposed = true; this.timers.length = 0; this.requests.length = 0; }
}
