// Debug actions for the controlled soldier in a simulated match: where it can teleport to, and a few quick fixes.
// These are developer conveniences, not Portal behaviour.

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Capture point letters, as drawn by the views: A, B, C... in ObjId order. */
const letter = index => String.fromCharCode(65 + index);

/**
 * Things the controlled soldier can teleport to, each with its distance in metres from the soldier, nearest first.
 * @returns {{points: object[], hqs: object[], players: object[], interacts: object[]}}
 */
export function teleportTargets(simulation) {
    const { world, human } = simulation;
    const from = human?.position ?? { x: 0, z: 0 };
    const byDistance = (a, b) => a.distance - b.distance;
    const points = world.all('CapturePoint').sort((a, b) => a.id - b.id).map((point, index) => ({
        kind: 'point', label: `Point ${letter(index)}`, object: point, position: point.position,
        team: point.owner.id, progress: point.progress, progressTeam: point.progressTeam.id,
        distance: distance(from, point.position),
    })).sort(byDistance);
    const hqs = world.all('HQ').map(hq => ({
        kind: 'hq', label: `HQ ${hq.id}`, object: hq, position: hq.position, team: hq.id === 1 || hq.id === 2 ? hq.id : 0,
        distance: distance(from, hq.position),
    })).sort(byDistance);
    const players = world.alivePlayers().filter(player => player !== human).map(player => ({
        kind: 'player', label: player.name, object: player, position: player.position, team: player.team.id, ai: player.ai,
        health: Math.max(0, Math.round(player.health)), distance: distance(from, player.position),
    })).sort(byDistance);
    // Interact points (a shop, say), named by the map's own name for them (the part after the last slash), else by ObjId.
    const interacts = world.all('InteractPoint').filter(point => point.position).map(point => ({
        kind: 'interact', label: String(point.name ?? '').split('/').pop() || `Interact ${point.id}`, object: point, position: point.position,
        team: 0, enabled: point.enabled !== false, distance: distance(from, point.position),
    })).sort(byDistance);
    return { points, hqs, players, interacts };
}

/** How far from a player the soldier lands (a few metres south-west, so it does not stand on top of them). */
export const NEAR_PLAYER_OFFSET = Object.freeze({ x: -6, z: 4 });

/** Moves the controlled soldier onto a capture point or HQ, or next to a player. Returns false when it cannot move. */
export function teleportTo(simulation, target) {
    const human = simulation.human;
    if (!human?.alive || !target?.position) return false;
    const offset = target.kind === 'player' ? NEAR_PLAYER_OFFSET : { x: 0, z: 0 };
    human.position = { x: target.position.x + offset.x, y: target.position.y, z: target.position.z + offset.z };
    return true;
}

/** Moves the controlled soldier to a ground position (for example one picked on the overview). Returns false when it cannot move. */
export function teleportToPosition(simulation, position) {
    const human = simulation.human;
    if (!human?.alive || !Number.isFinite(position?.x) || !Number.isFinite(position?.z)) return false;
    human.position = { x: position.x, y: human.position.y, z: position.z };
    return true;
}

/** Redeploys the controlled soldier immediately (as after the respawn delay). */
export async function respawnHuman(simulation) {
    const human = simulation.human;
    if (!human) return false;
    human.diedAt = undefined;
    if (human.alive) await simulation.fire('OnPlayerUndeploy', human);
    await simulation.deploy(human);
    return true;
}

export function healHuman(simulation) {
    const human = simulation.human;
    if (!human?.alive) return false;
    human.health = human.maxHealth;
    return true;
}
