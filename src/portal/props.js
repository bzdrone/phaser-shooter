// Props: the map's placed objects that have a size (walls, crates, barriers). The simulator draws them as footprints seen from
// above. Most are solid: soldiers cannot walk through them and a tall one stops shots, so there is cover. Flat things such as
// floors and roads can be walked over.

/** Editor objects that have a model in the SDK but are markers or rules objects, not things you can stand behind. */
const NOT_PROPS = new Set(['AI_Spawner', 'HQ_PlayerSpawner', 'PlayerSpawner', 'SpawnPoint', 'InteractPoint', 'WorldIcon', 'CombatArea',
    'PolygonVolume', 'DeployCam', 'CapturePoint', 'Sector', 'AreaTrigger', 'MCOM', 'VehicleSpawner']);

/** Whether an object type can be a prop (not a marker, a rules object or an effect). */
export const isPropType = type => !NOT_PROPS.has(type) && !/^(FX|SFX|VFX)_/.test(type);

/** Props lower than this (metres) are flat enough to walk over. (Assumption: a floor, road or rug; a kerb or step is solid.) */
export const WALKABLE_HEIGHT = 0.3;
/** A prop at least this tall (metres) stops shots, and a soldier cannot see over it. (Assumption: waist-high cover or more.) */
export const COVER_HEIGHT = 1;
/** Soldiers are blocked by a prop from this far (metres) of its edge. */
export const SOLDIER_RADIUS = 0.4;
const WALKABLE_NAME = /floor|road|street|pavement|sidewalk|carpet|rug|path|tile|ground|plane|deck/i;

/**
 * The footprint of each placed prop whose type has a size.
 * `sizes` maps a type to its model's size in metres (`{ x, y, z }`, from the creator's own SDK, see tools/model-sizes.mjs).
 * The footprint is the box's x by z, turned by the object's own right and front directions. It is centred on the object's position
 * unless the size says the model's origin is off-centre (`cx`, `cz`: how far the middle of the box is from the origin).
 * (Assumption: the object's `right` is the model's x axis and `front` its z axis; a mirrored model is drawn a little out of place.)
 * Each prop says whether it `blocks` movement (everything except flat things and floor or road names) and has `height`.
 * @param {object[]} objects spatial objects (position, right, front, type)
 * @param {Record<string, {x: number, y: number, z: number, cx?: number, cz?: number}>} sizes
 */
export function propFootprints(objects, sizes) {
    const props = [];
    for (const object of objects) {
        const type = object.spatialType ?? object.type;
        const size = isPropType(type) ? sizes?.[type] : undefined;
        if (!size || !object.position) continue;
        props.push(propFootprint(object, size, type));
    }
    return props;
}

/**
 * The footprint of one object: `size` is its model's size, `scale` a uniform scale (an object spawned at runtime has one;
 * a placed object's own right and front are used unscaled).
 */
export function propFootprint(object, size, type = object.spatialType ?? object.type, scale = 1) {
    const unit = vector => { const length = Math.hypot(vector.x, vector.z) || 1; return { x: vector.x / length, z: vector.z / length }; };
    const u = unit(object.right ?? { x: 1, z: 0 }), v = unit(object.front ?? { x: 0, z: 1 });
    const hx = size.x * scale / 2, hz = size.z * scale / 2;
    const offsetX = (size.cx ?? 0) * scale, offsetZ = (size.cz ?? 0) * scale;
    const center = { x: object.position.x + u.x * offsetX + v.x * offsetZ, z: object.position.z + u.z * offsetX + v.z * offsetZ };
    const corners = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([a, b]) => ({
        x: center.x + u.x * a + v.x * b, z: center.z + u.z * a + v.z * b }));
    const height = size.y * scale;
    return { type, name: object.name, center, u, v, hx, hz, corners, height, blocks: height >= WALKABLE_HEIGHT && !WALKABLE_NAME.test(type) };
}

const CELL = 8; // metres: props are found through a grid of cells

/** Finds props near a point or along a line, for movement and line of sight. */
export class PropIndex {
    constructor(props) {
        this.props = props;
        this.cells = new Map();
        for (const prop of props) this.#index(prop);
    }

    /** The keys of the grid cells a solid prop reaches into. */
    #keys(prop) {
        const keys = [];
        const reach = Math.hypot(prop.hx, prop.hz) + SOLDIER_RADIUS;
        for (let cx = Math.floor((prop.center.x - reach) / CELL); cx <= Math.floor((prop.center.x + reach) / CELL); cx++) {
            for (let cz = Math.floor((prop.center.z - reach) / CELL); cz <= Math.floor((prop.center.z + reach) / CELL); cz++) keys.push(`${cx},${cz}`);
        }
        return keys;
    }

    #index(prop) {
        if (!prop.blocks) return;
        for (const key of this.#keys(prop)) {
            if (!this.cells.has(key)) this.cells.set(key, []);
            this.cells.get(key).push(prop);
        }
    }

    /** Adds a prop, such as one spawned at runtime. It goes into the same list the simulator draws. */
    add(prop) {
        this.props.push(prop);
        this.#index(prop);
    }

    /** Removes a prop added earlier. */
    remove(prop) {
        const at = this.props.indexOf(prop);
        if (at >= 0) this.props.splice(at, 1);
        if (!prop.blocks) return;
        for (const key of this.#keys(prop)) {
            const cell = this.cells.get(key);
            if (!cell) continue;
            const index = cell.indexOf(prop);
            if (index >= 0) cell.splice(index, 1);
            if (!cell.length) this.cells.delete(key);
        }
    }

    /** Whether a soldier standing here would be inside a solid prop (counting the soldier's radius). */
    blocked(x, z) {
        for (const prop of this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
            const dx = x - prop.center.x, dz = z - prop.center.z;
            if (Math.abs(dx * prop.u.x + dz * prop.u.z) <= prop.hx + SOLDIER_RADIUS && Math.abs(dx * prop.v.x + dz * prop.v.z) <= prop.hz + SOLDIER_RADIUS) return true;
        }
        return false;
    }

    /**
     * Where a soldier ends up moving from `from` to `to`: there, or sliding along a prop (one axis at a time), or where it was.
     * A soldier that already stands inside a prop (a spawn point placed in one) may move freely so that it is never trapped.
     */
    move(from, to) {
        if (!this.cells.size || !this.blocked(to.x, to.z) || this.blocked(from.x, from.z)) return { x: to.x, z: to.z };
        if (!this.blocked(to.x, from.z)) return { x: to.x, z: from.z };
        if (!this.blocked(from.x, to.z)) return { x: from.x, z: to.z };
        return { x: from.x, z: from.z };
    }

    /**
     * The distance (metres) along the line from `a` to `b` at which the first prop at least COVER_HEIGHT tall stops it, else
     * undefined when the line is clear. A start point inside a prop is not stopped by that prop.
     */
    firstCover(a, b) {
        const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
        if (!length || !this.cells.size) return undefined;
        let best;
        const seen = new Set();
        const steps = Math.ceil(length / (CELL / 2)) + 1;
        for (let i = 0; i <= steps; i++) {
            const x = a.x + (dx * i) / steps, z = a.z + (dz * i) / steps;
            for (const prop of this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
                if (seen.has(prop) || prop.height < COVER_HEIGHT) continue;
                seen.add(prop);
                const t = segmentBox(a, dx, dz, prop);
                if (t !== undefined && (best === undefined || t < best)) best = t;
            }
        }
        return best === undefined ? undefined : best * length;
    }

    /** Whether the line from `a` to `b` is clear of cover. */
    clear(a, b) { return this.firstCover(a, b) === undefined; }
}

/** Fraction (0..1) along the segment where it first enters the prop's box, else undefined (also when it starts inside it). */
function segmentBox(a, dx, dz, prop) {
    // Into the box's own axes, then a slab test.
    const px = a.x - prop.center.x, pz = a.z - prop.center.z;
    const o = [px * prop.u.x + pz * prop.u.z, px * prop.v.x + pz * prop.v.z];
    const d = [dx * prop.u.x + dz * prop.u.z, dx * prop.v.x + dz * prop.v.z];
    const half = [prop.hx, prop.hz];
    let near = 0, far = 1;
    for (let axis = 0; axis < 2; axis++) {
        if (Math.abs(d[axis]) < 1e-9) {
            if (Math.abs(o[axis]) > half[axis]) return undefined;
            continue;
        }
        let t0 = (-half[axis] - o[axis]) / d[axis], t1 = (half[axis] - o[axis]) / d[axis];
        if (t0 > t1) [t0, t1] = [t1, t0];
        near = Math.max(near, t0);
        far = Math.min(far, t1);
        if (near > far) return undefined;
    }
    return near > 0 ? near : undefined;
}
