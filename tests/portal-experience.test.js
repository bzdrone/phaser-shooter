import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, overrideSettings, readExperienceMap, readExperienceMaps, readExperienceSettings } from '../src/portal/experience.js';
import { preparePortal } from '../tools/prepare-portal.mjs';
import { PortalSimulation } from '../src/portal/simulation.js';

test('team sizes, the name and the map are read from the export (pairs as exported, or an object)', () => {
    const exported = {
        name: 'My Rush', mapRotation: [{ id: 'MP_Example-ModBuilderCustom0' }],
        teamComposition: [[1, { humanCapacity: 12, aiCapacity: 0, aiType: 0 }], [2, { humanCapacity: 20 }]],
        mutators: { MaxPlayerCount_PerTeam: 16 },
    };
    assert.deepEqual(readExperienceSettings(exported), { name: 'My Rush', mapId: 'MP_Example-ModBuilderCustom0', humanCapacity: { 1: 12, 2: 20 }, teamsFromExport: true });
    assert.deepEqual(readExperienceSettings({ teamComposition: { 1: { humanCapacity: 8 }, 2: { humanCapacity: 9 } } }).humanCapacity, { 1: 8, 2: 9 });
});

test('anything missing or unusable falls back: the per-team maximum, then the defaults', () => {
    assert.deepEqual(readExperienceSettings({ mutators: { MaxPlayerCount_PerTeam: 32 } }).humanCapacity, { 1: 32, 2: 32 });
    assert.deepEqual(readExperienceSettings({ teamComposition: [[1, { humanCapacity: 6 }]] }).humanCapacity, { 1: 6, 2: DEFAULT_SETTINGS.humanCapacity[2] });
    for (const bad of [undefined, null, 'text', 42, [], {}, { teamComposition: 'x', mapRotation: 'y', name: 7 },
        { teamComposition: [[1, { humanCapacity: -3 }], ['x', {}], 5] }]) {
        assert.deepEqual(readExperienceSettings(bad), { ...DEFAULT_SETTINGS, humanCapacity: { ...DEFAULT_SETTINGS.humanCapacity } });
    }
    assert.equal(readExperienceSettings({ teamComposition: [[1, { humanCapacity: 5000 }]] }).humanCapacity[1], 64, 'capped');
});

test('the prepared module carries only the settings, never the export itself', () => {
    const settings = readExperienceSettings({ name: 'X', teamComposition: [[1, { humanCapacity: 4 }]], workspace: { secret: 'rules' }, attachments: ['map'] });
    const module = preparePortal('export function OnGameModeStarted() {}', {}, null, { settings });
    assert.match(module, /export const settings = /);
    assert.ok(!module.includes('secret') && !module.includes('attachments'));
    assert.match(preparePortal('export function OnGameModeStarted() {}', {}), /export const settings = null;/);
});

test('fillTeams accepts a number for both teams or a size per team', () => {
    const sim = new PortalSimulation({ spatial: { Portal_Dynamic: [], Static: [] } });
    sim.fillTeams({ 1: 3, 2: 1 });
    assert.deepEqual([1, 2].map(t => sim.world.players.filter(p => p.team.id === t).length), [3, 1]);
    sim.fillTeams(2);
    assert.deepEqual([1, 2].map(t => sim.world.players.filter(p => p.team.id === t).length), [3, 2]);
    sim.dispose();
});

const encode = object => Buffer.from(JSON.stringify(object), 'utf8').toString('base64');

test('the map is decoded from the export: the first of the rotation, else a spatial attachment, else nothing', () => {
    const map = { Portal_Dynamic: [{ type: 'HQ_PlayerSpawner', ObjId: 1 }], Static: [] };
    const attachment = (object, type = 1) => ({ attachmentType: type, attachmentData: { original: encode(object) } });
    assert.deepEqual(readExperienceMap({ mapRotation: [{ spatialAttachment: attachment(map) }] }), map);
    assert.deepEqual(readExperienceMap({ attachments: [attachment({ script: true }, 2), attachment(map)] }), map, 'other attachment types are skipped');
    for (const bad of [undefined, null, {}, { mapRotation: [{}] }, { attachments: [attachment({ nothing: 1 })] },
        { attachments: [{ attachmentType: 1, attachmentData: { original: '!!!not base64' } }] }]) {
        assert.equal(readExperienceMap(bad), null);
    }
    assert.deepEqual(readExperienceMap({ attachments: [{ attachmentType: 1, attachmentData: { original: 'bad' } }, attachment(map)] }), map, 'an unreadable one does not hide the next');
});

test('every map of the rotation is read, in order and named by its id; unreadable ones are skipped', () => {
    const one = { Portal_Dynamic: [{ type: 'MCOM', ObjId: 1 }], Static: [] }, two = { Portal_Dynamic: [], Static: [] };
    const entry = (id, object) => ({ id, spatialAttachment: { attachmentType: 1, attachmentData: { original: encode(object) } } });
    const maps = readExperienceMaps({ mapRotation: [entry('MP_A-ModBuilderCustom0', one), entry('broken', { nothing: 1 }), entry('MP_B-ModBuilderCustom1', two)] });
    assert.deepEqual(maps.map(m => m.id), ['MP_A-ModBuilderCustom0', 'MP_B-ModBuilderCustom1']);
    assert.deepEqual(maps[0].map, one);
    assert.deepEqual(readExperienceMaps({}), []);
    const attached = readExperienceMaps({ attachments: [{ attachmentType: 1, filename: 'MP_C.spatial.json', attachmentData: { original: encode(one) } }] });
    assert.deepEqual(attached.map(m => m.id), ['MP_C.spatial.json']);
});

test('a map is named by its file when the rotation names it, so maps that share a rotation id stay distinct', () => {
    const map = { Portal_Dynamic: [], Static: [] };
    const entry = (id, filename) => ({ id, spatialAttachment: { filename, attachmentType: 1, attachmentData: { original: encode(map) } } });
    const maps = readExperienceMaps({ mapRotation: [entry('MP_Capstone-ModBuilderCustom0', 'MP_Capstone_Conquest.spatial.json'),
        entry('MP_Capstone-ModBuilderCustom0', 'MP_Capstone_Conquest_Winter_Version.spatial.json')] });
    assert.deepEqual(maps.map(m => m.id), ['MP_Capstone_Conquest', 'MP_Capstone_Conquest_Winter_Version']);
});

test('the page address overrides settings under the export names', () => {
    const base = readExperienceSettings({ teamComposition: [[1, { humanCapacity: 12 }], [2, { humanCapacity: 20 }]] });
    const some = overrideSettings(base, new URLSearchParams('teamComposition.1.humanCapacity=4&teamComposition.2.humanCapacity=0'));
    assert.deepEqual(some.humanCapacity, { 1: 4, 2: 0 });
    assert.deepEqual(overrideSettings(DEFAULT_SETTINGS, new URLSearchParams('mutators.MaxPlayerCount_PerTeam=8')).humanCapacity, { 1: 8, 2: 8 });
    assert.equal(overrideSettings(DEFAULT_SETTINGS, new URLSearchParams('mutators.MaxPlayerCount_PerTeam=8')).teamsFromExport, true);
    const none = overrideSettings(DEFAULT_SETTINGS, new URLSearchParams('teamComposition.1.humanCapacity=x&teamComposition.2.humanCapacity='));
    assert.deepEqual(none, { ...DEFAULT_SETTINGS, humanCapacity: { ...DEFAULT_SETTINGS.humanCapacity } });
});
