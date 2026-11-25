// The object-independent part of the Portal `mod` API: variables, arrays, math, logic, vectors and messages.
// Portal objects (players, teams, capture points, ...) are plain JavaScript objects with a numeric `id` and a string `type`.

const vector = (x = 0, y = 0, z = 0) => ({ x, y, z });
const isVector = value => value !== null && typeof value === 'object' && 'x' in value && 'y' in value && 'z' in value;
const same = (a, b) => (isVector(a) && isVector(b) ? a.x === b.x && a.y === b.y && a.z === b.z : a === b);

/** Seeded generator (mulberry32) so simulated matches are repeatable. */
export function seededRandom(seed = 1) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function createCoreApi({ strings = {}, random = seededRandom() } = {}) {
    const globals = new Map();
    const objectVariables = new WeakMap(); // object -> Map(index -> value)
    // Assumption: a variable that was never set reads as 0.
    const unset = 0;

    const read = handle => {
        if (handle?.scope === 'global') return globals.has(handle.index) ? globals.get(handle.index) : unset;
        if (handle?.scope === 'object') return objectVariables.get(handle.object)?.get(handle.index) ?? unset;
        throw new TypeError('Not a variable');
    };
    const write = (handle, value) => {
        if (handle?.scope === 'global') { globals.set(handle.index, value); return; }
        if (handle?.scope === 'object') {
            if (!handle.object || typeof handle.object !== 'object') throw new TypeError('Object variable needs an object');
            if (!objectVariables.has(handle.object)) objectVariables.set(handle.object, new Map());
            objectVariables.get(handle.object).set(handle.index, value);
            return;
        }
        throw new TypeError('Not a variable');
    };

    // Add, Subtract, Multiply and Divide work on numbers and on vectors (vector * number, vector + vector, ...).
    const arithmetic = (number, component) => (a, b) => {
        if (isVector(a) && isVector(b)) return vector(component(a.x, b.x), component(a.y, b.y), component(a.z, b.z));
        if (isVector(a)) return vector(component(a.x, b), component(a.y, b), component(a.z, b));
        return number(a, b);
    };
    const messageText = message => {
        if (message === null || message === undefined) return '';
        if (typeof message === 'string' || typeof message === 'number') return String(message);
        if (message.stringKey !== undefined) {
            if (!(message.stringKey in strings)) throw new Error(`Missing string key: ${message.stringKey}`);
            return strings[message.stringKey];
        }
        if ('text' in message) {
            let index = 0;
            return messageText(message.text).replace(/\{\}/g, () => messageText(message.args[index++]));
        }
        if (message.name !== undefined) return message.name;
        return String(message);
    };
    const degrees = Math.PI / 180;

    const api = {
        // variables
        GlobalVariable: index => ({ scope: 'global', index }),
        ObjectVariable: (object, index) => ({ scope: 'object', object, index }),
        GetVariable: read,
        SetVariable: write,
        SetVariableAtIndex: (handle, index, value) => {
            const array = read(handle);
            const next = Array.isArray(array) ? array.slice() : [];
            next[index] = value;
            write(handle, next);
        },

        // arrays
        EmptyArray: () => [],
        AppendToArray: (array, value) => [...array, value],
        CountOf: array => (Array.isArray(array) ? array.length : 0),
        ValueInArray: (array, index) => (Array.isArray(array) ? array[index] : undefined),
        RandomValueInArray: array => array[Math.floor(random() * array.length)],
        RandomizedArray: array => {
            const out = array.slice();
            for (let i = out.length - 1; i > 0; i--) {
                const j = Math.floor(random() * (i + 1));
                [out[i], out[j]] = [out[j], out[i]];
            }
            return out;
        },

        // logic and comparison
        And: (...values) => values.every(Boolean),
        Or: (...values) => values.some(Boolean),
        Not: value => !value,
        Xor: (a, b) => Boolean(a) !== Boolean(b),
        Equals: same,
        NotEqualTo: (a, b) => !same(a, b),
        LessThan: (a, b) => a < b,
        LessThanEqualTo: (a, b) => a <= b,
        GreaterThan: (a, b) => a > b,
        GreaterThanEqualTo: (a, b) => a >= b,

        // math
        Add: arithmetic((a, b) => a + b, (a, b) => a + b),
        Subtract: arithmetic((a, b) => a - b, (a, b) => a - b),
        Multiply: arithmetic((a, b) => a * b, (a, b) => a * b),
        Divide: arithmetic((a, b) => a / b, (a, b) => a / b),
        Modulo: (a, b) => a % b,
        AbsoluteValue: Math.abs,
        Floor: Math.floor,
        Ceiling: Math.ceil,
        RoundToInteger: Math.round,
        SquareRoot: Math.sqrt,
        Max: Math.max,
        Min: Math.min,
        SineFromDegrees: value => Math.sin(value * degrees),
        CosineFromDegrees: value => Math.cos(value * degrees),
        TangentFromDegrees: value => Math.tan(value * degrees),
        SineFromRadians: Math.sin,
        CosineFromRadians: Math.cos,
        TangentFromRadians: Math.tan,
        DegreesToRadians: value => value * degrees,
        RadiansToDegrees: value => value / degrees,
        RandomReal: (low, high) => low + random() * (high - low),

        // vectors
        CreateVector: vector,
        XComponentOf: v => v.x,
        YComponentOf: v => v.y,
        ZComponentOf: v => v.z,
        DistanceBetween: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
        VectorTowards: (from, to) => vector(to.x - from.x, to.y - from.y, to.z - from.z),
        DotProduct: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
        CrossProduct: (a, b) => vector(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x),
        Normalize: v => {
            const length = Math.hypot(v.x, v.y, v.z);
            return length === 0 ? vector() : vector(v.x / length, v.y / length, v.z / length);
        },
        DirectionTowards: (from, to) => api.Normalize(api.VectorTowards(from, to)),

        // strings, messages, objects
        Concat: (a, b) => `${messageText(a)}${messageText(b)}`,
        Message: (text, ...args) => ({ text, args }),
        GetObjId: object => object.id,
        IsType: (object, type) => object?.type === type,
    };
    return { api, messageText, strings, random };
}
