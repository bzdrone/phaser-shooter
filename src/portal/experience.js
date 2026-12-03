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
    // The export asks the game itself to add AI (the Rush template does). Only its presence is kept: the simulator does not simulate it.
    if (Number.isInteger(experience.mutators?.AiSpawnType)) settings.aiSpawnType = experience.mutators.AiSpawnType;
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
        if (capacity !== undefined) { result.humanCapacity[team] = capacity; result.teamsFromExport = true; result.teamsFromAddress = true; }
    }
    return result;
}

/**
 * Whether the simulator fills the teams with simulated players, and why. The export's (or the address's) team sizes fill the teams;
 * with neither, an experience with no AI spawners is filled because it expects people (or the engine's backfill AI), and one with
 * AI spawners is left to its own script. (A capacity is a ceiling, not a lobby size: filling to it makes a full lobby.)
 * @param {ReturnType<typeof overrideSettings>} settings
 * @param {boolean} hasSpawners whether the map has AI spawners
 */
export function teamFillPlan(settings, hasSpawners) {
    const reason = settings.teamsFromAddress ? 'address' : settings.teamsFromExport ? 'export' : !hasSpawners ? 'no-ai-spawners' : 'none';
    return { fill: reason !== 'none', reason, capacity: settings.humanCapacity, ...(settings.aiSpawnType !== undefined && { aiSpawnType: settings.aiSpawnType }) };
}

const PARTLY_FULL = '?teamComposition.1.humanCapacity=4&teamComposition.2.humanCapacity=4';

/**
 * The sentence the simulator page shows about who is in the match, so a filled lobby is never a surprise.
 * @param {ReturnType<typeof teamFillPlan>} plan
 * @param {{hasSpawners: boolean, blue: number, red: number}} counts the people simulated on each team, you included
 */
export function lobbyNote(plan, { hasSpawners, blue, red }) {
    const who = `${blue} on Blue and ${red} on Red, you included`;
    const partly = `To try a partly filled lobby, add ${PARTLY_FULL} to the page address.`;
    const topUp = hasSpawners ? ' A script that tops its teams up with its own AI will find no room, so it spawns none.' : '';
    const engineAi = plan.aiSpawnType === undefined ? '' : ` The export sets the AiSpawnType mutator (${plan.aiSpawnType}), so the real game would also add AI of its own; the simulator does not simulate that, and the simulated people stand in for it.`;
    switch (plan.reason) {
        case 'export': return `Teams filled from your export's capacity: ${who}. A capacity is a ceiling, not a lobby size, so this is a full lobby.${topUp}${engineAi} ${partly}`;
        case 'address': return `Teams set from the page address: ${who}.${topUp}${engineAi}`;
        case 'no-ai-spawners': return `This experience spawns no AI of its own, so simulated players stand in for the people (and for any backfill AI the game would add): ${who}. The default is 16 a side when there is no export.${engineAi} ${partly}`;
        default: return `Only you are simulated. This experience has AI spawners, so its own script fills the teams with AI. To simulate people as well, add ${PARTLY_FULL} to the page address.`;
    }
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
