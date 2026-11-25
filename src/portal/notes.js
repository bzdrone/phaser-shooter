// A plain summary of what a running script has touched that the simulator does not really do, for showing a creator. Counts are
// per distinct message, most frequent first.

const counted = items => {
    const counts = new Map();
    for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
    return [...counts].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
};

/**
 * @param {object} host a PortalHost: reads `unsupported`, `ignored`, `warnings` and `errors`
 * @returns {{unsupported: {text: string, count: number}[], ignored: {text: string, count: number}[], warnings: {text: string, count: number}[], errors: {text: string, count: number}[]}}
 */
export function scriptNotes(host) {
    const byCalls = map => [...map].map(([name, value]) => ({ text: `mod.${name}`, count: typeof value === 'number' ? value : value.calls }))
        .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
    return {
        unsupported: byCalls(host.unsupported),
        ignored: byCalls(host.ignored),
        warnings: counted(host.warnings),
        errors: counted(host.errors.map(error => error?.message ?? String(error))),
    };
}

/** True when there is anything to tell the creator. */
export const hasNotes = notes => Object.values(notes).some(list => list.length > 0);
