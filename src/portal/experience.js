// What the simulator wants to know about an experience, read from the creator's own experience export (the `.json` that holds
// the rules, the attached maps and the settings). Only a few small settings are taken; the rules and maps in the export are
// never copied. Every setting has a default, so the simulator also runs with no export at all.

/** Used for anything the export does not say, or when there is no export. */
export const DEFAULT_SETTINGS = Object.freeze({
    name: '',
    mapId: '',
    humanCapacity: Object.freeze({ 1: 16, 2: 16 }), // players per team (assumption: a mid-sized match)
    teamsFromExport: false, // true when the export itself set the team sizes (then the simulator fills the teams)
});

const MAX_PLAYERS_PER_TEAM = 64;

const whole = value => (Number.isInteger(value) && value >= 0 ? Math.min(value, MAX_PLAYERS_PER_TEAM) : undefined);

/** `teamComposition` as `[teamId, settings]` pairs (as exported) or as an object keyed by team id. */
function compositionOf(raw) {
    const entries = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.entries(raw) : [];
    const byTeam = new Map();
    for (const entry of entries) {
        if (!Array.isArray(entry) || entry.length < 2) continue;
        const team = Number(entry[0]);
        if (Number.isInteger(team) && entry[1] && typeof entry[1] === 'object') byTeam.set(team, entry[1]);
    }
    return byTeam;
}

/**
 * @param {unknown} experience the parsed export (any object; anything unusable is ignored)
 * @returns {{name: string, mapId: string, humanCapacity: {1: number, 2: number}, teamsFromExport: boolean}}
 */
export function readExperienceSettings(experience) {
    const settings = { name: DEFAULT_SETTINGS.name, mapId: DEFAULT_SETTINGS.mapId, humanCapacity: { ...DEFAULT_SETTINGS.humanCapacity }, teamsFromExport: false };
    if (!experience || typeof experience !== 'object') return settings;
    if (typeof experience.name === 'string') settings.name = experience.name;
    const map = Array.isArray(experience.mapRotation) ? experience.mapRotation[0] : undefined;
    if (typeof map?.id === 'string') settings.mapId = map.id;
    const composition = compositionOf(experience.teamComposition);
    const fallback = whole(experience.mutators?.MaxPlayerCount_PerTeam);
    for (const team of [1, 2]) {
        const capacity = whole(composition.get(team)?.humanCapacity) ?? fallback;
        if (capacity !== undefined) { settings.humanCapacity[team] = capacity; settings.teamsFromExport = true; }
    }
    return settings;
}

/**
 * Settings with any the page address overrides, under the export's own names: `teamComposition.<team>.humanCapacity`
 * (team 1 or 2) and `mutators.MaxPlayerCount_PerTeam` (the teams with no `teamComposition` value). Unusable values are ignored.
 * @param {ReturnType<typeof readExperienceSettings>} settings
 * @param {URLSearchParams} params
 */
export function overrideSettings(settings, params) {
    const result = { ...settings, humanCapacity: { ...settings.humanCapacity } };
    const read = name => (params.has(name) && params.get(name).trim() !== '' ? whole(Number(params.get(name))) : undefined);
    const perTeam = read('mutators.MaxPlayerCount_PerTeam');
    for (const team of [1, 2]) {
        const capacity = read(`teamComposition.${team}.humanCapacity`) ?? perTeam;
        if (capacity !== undefined) { result.humanCapacity[team] = capacity; result.teamsFromExport = true; }
    }
    return result;
}

/** Decodes one attachment's base64 payload as a spatial map; null when it is not one. */
function decodeMap(attachment) {
    const encoded = attachment?.attachmentData?.original;
    if (typeof encoded !== 'string' || !encoded) return null;
    try {
        const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
        const map = JSON.parse(new TextDecoder('utf-8').decode(bytes));
        return Array.isArray(map?.Portal_Dynamic) ? map : null;
    } catch { return null; }
}

/**
 * Every map of the experience, in rotation order, as `{ id, map }` (the export stores each base64 encoded). When the rotation
 * names no readable map, the spatial attachments (`attachmentType` 1) are used, named by file. Unreadable ones are skipped.
 */
export function readExperienceMaps(experience) {
    const found = [];
    for (const entry of Array.isArray(experience?.mapRotation) ? experience.mapRotation : []) {
        const map = decodeMap(entry?.spatialAttachment);
        // Name a map by its file (unique: a Winter version shares its rotation id with the normal map), else by its rotation id.
        const file = entry?.spatialAttachment?.filename;
        const id = typeof file === 'string' && file ? file.replace(/\.spatial\.json$/i, '') : typeof entry.id === 'string' ? entry.id : `map ${found.length + 1}`;
        if (map) found.push({ id, map });
    }
    if (found.length) return found;
    for (const attachment of Array.isArray(experience?.attachments) ? experience.attachments : []) {
        const map = attachment?.attachmentType === 1 ? decodeMap(attachment) : null;
        if (map) found.push({ id: typeof attachment.filename === 'string' ? attachment.filename : `map ${found.length + 1}`, map });
    }
    return found;
}

/** The first map of the experience, or null. */
export function readExperienceMap(experience) {
    return readExperienceMaps(experience)[0]?.map ?? null;
}
