// Reads how big a prop is from the creator's own Portal SDK model files (`.glb`), so the simulator can draw its footprint. Only the
// size is read and carried into the prepared preview module under `local/`: no model, mesh or texture is copied or shipped.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; // column-major 4×4, as glTF stores matrices

function multiply(a, b) {
    const out = new Array(16).fill(0);
    for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) out[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
    return out;
}

function nodeMatrix(node) {
    if (node.matrix) return node.matrix;
    const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
    const [sx, sy, sz] = node.scale ?? [1, 1, 1];
    const [tx, ty, tz] = node.translation ?? [0, 0, 0];
    return [
        (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
        2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
        2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
        tx, ty, tz, 1,
    ];
}

/**
 * The box in metres around every mesh position of a binary glTF (`.glb`), after the nodes' transforms.
 * @param {Buffer} buffer
 * @returns {{min: number[], max: number[]} | null} null when the file is not a readable GLB with positions
 */
export function glbBox(buffer) {
    if (buffer.length < 20 || buffer.readUInt32LE(0) !== 0x46546c67) return null; // "glTF"
    const jsonLength = buffer.readUInt32LE(12);
    if (buffer.readUInt32LE(16) !== 0x4e4f534a) return null; // "JSON" chunk
    let gltf;
    try { gltf = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength)); } catch { return null; }
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const visit = (index, parent) => {
        const node = gltf.nodes?.[index];
        if (!node) return;
        const matrix = multiply(parent, nodeMatrix(node));
        for (const primitive of node.mesh === undefined ? [] : gltf.meshes[node.mesh].primitives ?? []) {
            const box = gltf.accessors?.[primitive.attributes?.POSITION];
            if (!box?.min || !box?.max) continue;
            for (let corner = 0; corner < 8; corner++) {
                const p = [corner & 1 ? box.max[0] : box.min[0], corner & 2 ? box.max[1] : box.min[1], corner & 4 ? box.max[2] : box.min[2]];
                for (let axis = 0; axis < 3; axis++) {
                    const value = matrix[axis] * p[0] + matrix[4 + axis] * p[1] + matrix[8 + axis] * p[2] + matrix[12 + axis];
                    min[axis] = Math.min(min[axis], value);
                    max[axis] = Math.max(max[axis], value);
                }
            }
        }
        for (const child of node.children ?? []) visit(child, matrix);
    };
    const scene = gltf.scenes?.[gltf.scene ?? 0];
    for (const root of scene?.nodes ?? []) visit(root, identity());
    if (!Number.isFinite(min[0])) return null;
    return { min, max };
}

/**
 * The size in metres of a binary glTF (`.glb`): the box around every mesh position, after the nodes' transforms.
 * @param {Buffer} buffer
 * @returns {{x: number, y: number, z: number} | null} null when the file is not a readable GLB with positions
 */
export function glbSize(buffer) {
    const box = glbBox(buffer);
    return box && { x: box.max[0] - box.min[0], y: box.max[1] - box.min[1], z: box.max[2] - box.min[2] };
}

/** Where the SDK keeps its models. */
export const modelsFolder = sdk => path.join(sdk, 'FbExportData', 'PortalSDKModels', 'models');

/**
 * Sizes (metres, rounded to 2 places) for the object types that have a model in the SDK; types with no model are left out.
 * A model whose origin is not at the middle of its box (a floor tile with its origin at one corner, say) also gets `cx` and `cz`:
 * how far the middle of the box lies from the origin along x and z, so the footprint can be drawn where the model really is.
 * @param {{sdk: string, types: Iterable<string>, read?: (file: string) => Buffer | null}} options
 * @returns {Record<string, {x: number, y: number, z: number, cx?: number, cz?: number}>}
 */
export function readPropSizes({ sdk, types, read = file => (existsSync(file) ? readFileSync(file) : null) }) {
    const round = value => Math.round(value * 100) / 100;
    const sizes = {};
    for (const type of types) {
        if (!/^[A-Za-z0-9_]+$/.test(type)) continue;
        const buffer = read(path.join(modelsFolder(sdk), `${type}.glb`));
        const box = buffer && glbBox(buffer);
        if (!box) continue;
        const entry = { x: round(box.max[0] - box.min[0]), y: round(box.max[1] - box.min[1]), z: round(box.max[2] - box.min[2]) };
        const cx = round((box.min[0] + box.max[0]) / 2), cz = round((box.min[2] + box.max[2]) / 2);
        if (cx !== 0) entry.cx = cx;
        if (cz !== 0) entry.cz = cz;
        sizes[type] = entry;
    }
    return sizes;
}
