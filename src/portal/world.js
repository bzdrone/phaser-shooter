// The Portal object model for the simulator: teams, players and the spatial objects of an experience.
// Spatial objects come from the map's `.spatial.json` (`Portal_Dynamic` entries); their `ObjId` is the Portal object id.

/** Spatial editor type -> Portal object type used by `mod.IsType` and the `mod.Get*` lookups. */
const PORTAL_TYPE = {
    CapturePoint: 'CapturePoint',
    HQ_PlayerSpawner: 'HQ',
    AI_Spawner: 'Spawner',
    VehicleSpawner: 'VehicleSpawner',
    Sector: 'Sector',
    InteractPoint: 'InteractPoint',
    AreaTrigger: 'AreaTrigger',
    MCOM: 'MCOM',
    SpawnPoint: 'SpawnPoint',
    WorldIcon: 'WorldIcon',
};

export const vec = (x = 0, y = 0, z = 0) => ({ x, y, z });

/** The team id a map property names ("Team2" is 2, "TeamNeutral" is 0), or undefined when it names none. */
export function teamIdOf(value) {
    if (value === 'TeamNeutral') return 0;
    const match = /^Team(\d+)$/.exec(typeof value === 'string' ? value : '');
    return match ? Number(match[1]) : undefined;
}

/** Even-odd point-in-polygon on the ground plane (x, z). */
export function insidePolygon(point, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i], b = polygon[j];
        if ((a.z > point.z) !== (b.z > point.z) && point.x < ((b.x - a.x) * (point.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
    }
    return inside;
}

export class World {
    constructor() {
        this.teams = [0, 1, 2].map(id => ({ type: 'Team', id, faction: id === 1 ? 'NATO' : id === 2 ? 'PAX' : undefined }));
        this.players = [];
        this.spatial = []; // every spatial object, in file order
        this.bySpatialId = new Map();
        this.byType = new Map(); // portal type -> objects
        this.volumes = new Map(); // spatial id -> polygon volume
        this.nextPlayerId = 0;
        this.nextRuntimeId = 100000; // ObjIds of objects spawned by the script, clear of the ids a map uses
    }

    /** The team with this id. Experiences can use more teams than two, so a team is created the first time it is asked for. */
    team(id) {
        if (!Number.isInteger(id) || id < 0 || id > 31) return undefined;
        while (this.teams.length <= id) this.teams.push({ type: 'Team', id: this.teams.length, faction: undefined });
        return this.teams[id];
    }

    /** Adds the objects of a spatial file. Links (`linked` property names) are resolved to objects. */
    loadSpatial(spatial) {
        for (const entry of spatial.Portal_Dynamic ?? []) {
            if (entry.type === 'PolygonVolume') {
                this.volumes.set(entry.id, { points: entry.points, y: entry.position?.y, height: entry.height });
                continue;
            }
            const type = PORTAL_TYPE[entry.type];
            const object = { ...entry, spatialType: entry.type, type: type ?? entry.type, id: entry.ObjId ?? -1,
                position: entry.position, rotation: vec() };
            if (entry.type === 'HQ_PlayerSpawner' && entry.HQEnabled === false) object.enabled = false; // the map switches it off
            this.spatial.push(object);
            this.bySpatialId.set(entry.id, object);
            if (!this.byType.has(object.type)) this.byType.set(object.type, []);
            this.byType.get(object.type).push(object);
        }
        for (const object of this.spatial) {
            for (const property of object.linked ?? []) {
                const value = object[property];
                if (Array.isArray(value)) object[property] = value.map(id => this.bySpatialId.get(id) ?? this.volumes.get(id) ?? id);
                else object[property] = this.bySpatialId.get(value) ?? this.volumes.get(value) ?? value;
            }
        }
        return this;
    }

    /**
     * Adds an object the script spawned at runtime (`mod.SpawnObject`) of a type the `mod.Get*` lookups know: an interact point, an
     * AI spawner, a world icon. It gets a fresh ObjId and is found like a placed object until `removeObject`.
     */
    addRuntimeObject(entry) {
        const id = this.nextRuntimeId++;
        const object = { ...entry, spatialType: entry.type, type: PORTAL_TYPE[entry.type] ?? entry.type, id, ObjId: id, runtime: true,
            rotation: entry.rotation ?? vec() };
        this.spatial.push(object);
        if (!this.byType.has(object.type)) this.byType.set(object.type, []);
        this.byType.get(object.type).push(object);
        return object;
    }

    /** Removes an object added with `addRuntimeObject`. */
    removeObject(object) {
        this.spatial = this.spatial.filter(o => o !== object);
        const list = this.byType.get(object.type);
        if (list) this.byType.set(object.type, list.filter(o => o !== object));
    }

    /** Whether the script can spawn this editor type and have the `mod.Get*` lookups find it. */
    isRuntimeType(type) { return type in PORTAL_TYPE && type !== 'HQ_PlayerSpawner' && type !== 'CapturePoint'; }

    /** The spatial object of a Portal type with the given ObjId (undefined when absent). */
    find(type, objId) { return this.byType.get(type)?.find(object => object.id === objId); }
    all(type) { return (this.byType.get(type) ?? []).slice(); }
    spatialObject(objId) { return this.spatial.find(object => object.id === objId && object.id >= 0); }

    addPlayer({ team, ai = false, name = ai ? 'Bot' : 'Player', position = vec() } = {}) {
        const player = { type: 'Player', id: this.nextPlayerId++, name, ai, team: this.team(team) ?? team, alive: false,
            health: 100, maxHealth: 100, position, rotation: vec(), inVehicle: false, equipment: new Map() };
        this.players.push(player);
        return player;
    }
    removePlayer(player) { this.players = this.players.filter(p => p !== player); }
    alivePlayers() { return this.players.filter(p => p.alive); }
}
