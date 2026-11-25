/**
 * A deliberately simple stand-in for combat in a simulated Portal match: hitscan shots at the nearest enemy in range (the controlled soldier with none in range fires along its facing), with a
 * cooldown and a hit chance that falls with distance. There is no line of sight, cover, recoil, projectile travel or
 * navigation.
 *
 * The shooter engine in `src/shooter/` has real projectile combat and bot pathing, but it is built for two teams of two on
 * small tile maps. The intended replacement for this module is that engine generalised to many soldiers and large maps;
 * keep this module's surface small (`update`, `tracers`, the soldier fields below) so the swap stays contained.
 *
 * Soldier fields used: `alive`, `position`, `rotation` (read, human only), `team`, `ai`, `cooldown` (written), `engaging` (written, AI only).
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
    constructor(simulation, { weapon = RIFLE, engageRange = 30, tracerSeconds = 0.18 } = {}) {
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
            if (d <= bestDistance && this.clearLine(soldier, other)) { best = other; bestDistance = d; }
        }
        return best;
    }

    /** Whether no cover (a tall prop) is between two soldiers. */
    clearLine(a, b) { return this.simulation.propIndex?.clear(a.position, b.position) ?? true; }

    /** A shot along the soldier's facing (`rotation.y`, 0 = +z). Only enemies within a metre of the line are in danger. */
    fireAlongFacing(soldier) {
        const yaw = soldier.rotation?.y ?? 0;
        const dir = { x: Math.sin(yaw), z: Math.cos(yaw) };
        let target;
        // A tall prop stops the shot where it stands.
        let along = this.simulation.propIndex?.firstCover(soldier.position, { x: soldier.position.x + dir.x * this.weapon.range, z: soldier.position.z + dir.z * this.weapon.range }) ?? this.weapon.range;
        for (const other of this.simulation.world.alivePlayers()) {
            if (other.team === soldier.team) continue;
            const dx = other.position.x - soldier.position.x, dz = other.position.z - soldier.position.z;
            const ahead = dx * dir.x + dz * dir.z;
            if (ahead <= 0 || ahead > along || Math.abs(dx * dir.z - dz * dir.x) > 1) continue;
            target = other; along = ahead;
        }
        const to = { x: soldier.position.x + dir.x * along, y: soldier.position.y, z: soldier.position.z + dir.z * along };
        const hit = Boolean(target) && this.simulation.host.core.random() < this.hitChance(along);
        this.tracers.push({ from: { ...soldier.position }, to, team: soldier.team.id, hit, age: 0 });
        if (hit) this.simulation.damage(target, this.weapon.damage, soldier);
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
            if (!isHuman && !soldier.ai && !soldier.simulated) continue; // scripted humans with no input stay passive
            if (isHuman && !firing) continue;
            let target = this.nearestEnemy(soldier, isHuman ? this.weapon.range : this.engageRange);
            if (!target && !isHuman) continue;
            if (!isHuman) soldier.engaging = target; // AI stops to fight
            if (soldier.cooldown > 0) continue;
            soldier.cooldown = this.weapon.interval;
            if (!target) { // the controlled soldier fires along its facing: a shot that hits nobody still draws a tracer
                this.fireAlongFacing(soldier);
                continue;
            }
            const hit = this.simulation.host.core.random() < this.hitChance(distance(soldier.position, target.position));
            this.tracers.push({ from: { ...soldier.position }, to: { ...target.position }, team: soldier.team.id, hit, age: 0 });
            if (hit) this.simulation.damage(target, this.weapon.damage, soldier);
        }
    }
}
