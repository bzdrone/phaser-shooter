/**
 * A deliberately simple stand-in for combat in a simulated Portal match: hitscan shots at the nearest enemy in range, with a
 * cooldown and a hit chance that falls with distance. There is no line of sight, cover, recoil, projectile travel or
 * navigation.
 *
 * The shooter engine in `src/shooter/` has real projectile combat and bot pathing, but it is built for two teams of two on
 * small tile maps. The intended replacement for this module is that engine generalised to many soldiers and large maps;
 * keep this module's surface small (`update`, `tracers`, the soldier fields below) so the swap stays contained.
 *
 * Soldier fields used: `alive`, `position`, `team`, `ai`, `cooldown` (written), `engaging` (written, AI only).
 * Numbers are estimates, not Battlefield measurements.
 */
export const RIFLE = Object.freeze({
    range: 60, // metres
    damage: 25, // hit points per hit; soldiers have 100
    interval: 0.35, // seconds between shots
    accuracy: 0.6, // hit chance at point blank, falling linearly to 30% of that at maximum range
});

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class CombatSystem {
    /** @param {object} simulation provides `world`, `human`, `firing`, `damage(victim, amount, attacker)` and `random()` */
    constructor(simulation, { weapon = RIFLE, engageRange = 45, tracerSeconds = 0.18 } = {}) {
        this.simulation = simulation;
        this.weapon = weapon;
        this.engageRange = engageRange;
        this.tracerSeconds = tracerSeconds;
        this.tracers = []; // { from, to, team, hit, age } for rendering
    }

    nearestEnemy(soldier, range) {
        let best;
        let bestDistance = range;
        for (const other of this.simulation.world.alivePlayers()) {
            if (other.team === soldier.team) continue;
            const d = distance(soldier.position, other.position);
            if (d <= bestDistance) { best = other; bestDistance = d; }
        }
        return best;
    }

    hitChance(d) {
        return this.weapon.accuracy * (1 - 0.7 * Math.min(1, d / this.weapon.range));
    }

    update(dt) {
        for (const tracer of this.tracers) tracer.age += dt;
        this.tracers = this.tracers.filter(tracer => tracer.age < this.tracerSeconds);

        const { world, human, firing } = this.simulation;
        for (const soldier of world.alivePlayers()) {
            soldier.cooldown = Math.max(0, (soldier.cooldown ?? 0) - dt);
            soldier.engaging = undefined;
            const isHuman = soldier === human;
            if (!isHuman && !soldier.ai) continue; // scripted humans with no input stay passive
            if (isHuman && !firing) continue;
            const target = this.nearestEnemy(soldier, isHuman ? this.weapon.range : this.engageRange);
            if (!target) continue;
            if (!isHuman) soldier.engaging = target; // AI stops to fight
            if (soldier.cooldown > 0) continue;
            soldier.cooldown = this.weapon.interval;
            const hit = this.simulation.host.core.random() < this.hitChance(distance(soldier.position, target.position));
            this.tracers.push({ from: { ...soldier.position }, to: { ...target.position }, team: soldier.team.id, hit, age: 0 });
            if (hit) this.simulation.damage(target, this.weapon.damage, soldier);
        }
    }
}
