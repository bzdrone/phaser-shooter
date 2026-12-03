import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';
import { MCOM_RULES } from '../src/portal/mcom.js';
import { teamIdOf } from '../src/portal/world.js';
import { ObjectiveMarkers } from '../src/portal/objective-markers.js';

// What the map says about its objects, beyond where they are. A map file lists a property only when it differs from the editor's
// default, so an object with none of them uses the defaults: MCOMs and capture points enabled, an MCOM owned by Team2, a capture
// point owned by nobody, an HQ on Team1.
const hq = (id, name, x, extra = {}) => ({ type: 'HQ_PlayerSpawner', id: `hq${id}`, ObjId: id, name, position: { x, y: 0, z: 0 }, InfantrySpawns: [`s${id}`], linked: ['InfantrySpawns'], ...extra });
const spawn = (id, x) => ({ type: 'SpawnPoint', id: `s${id}`, position: { x, y: 0, z: 0 } });
const make = (objects, options = {}) => new PortalSimulation({ spatial: { Portal_Dynamic: objects, Static: [] }, ...options });
const at = (sim, team, x, z = 0) => { const s = sim.addSoldier({ team, ai: false }); s.alive = true; s.position = { x, y: 0, z }; s.behavior = undefined; return s; };

test('a map property names a team as Team<n> or TeamNeutral', () => {
    assert.equal(teamIdOf('Team2'), 2);
    assert.equal(teamIdOf('Team17'), 17);
    assert.equal(teamIdOf('TeamNeutral'), 0);
    for (const value of [undefined, '', 'Blue', 'team2', 3, null]) assert.equal(teamIdOf(value), undefined, String(value));
});

test('an MCOM is defended by its starting owner (Team2 unless the map says otherwise) and attacked by the other team', async () => {
    const sim = make([spawn(1, 0), hq(1, 'a', 0), { type: 'MCOM', id: 'm', ObjId: 201, position: { x: 50, y: 0, z: 0 } }]);
    await sim.start();
    const mcom = sim.world.all('MCOM')[0];
    assert.equal(mcom.defenders.id, 2, 'Team2 by default');
    at(sim, 1, 50);
    await sim.step(MCOM_RULES.armSeconds + 0.5);
    assert.equal(mcom.state, 'armed', 'team 1 attacks it');
    sim.dispose();
});

test('an MCOM whose starting owner is Team1 is defended by team 1 and armed by team 2', async () => {
    const sim = make([spawn(1, 0), hq(1, 'a', 0), { type: 'MCOM', id: 'm', ObjId: 201, position: { x: 50, y: 0, z: 0 }, StartingOwnerTeamID: 'Team1' }]);
    await sim.start();
    const mcom = sim.world.all('MCOM')[0];
    assert.equal(mcom.defenders.id, 1);
    at(sim, 1, 50);
    await sim.step(MCOM_RULES.armSeconds + 0.5);
    assert.equal(mcom.state, 'idle', 'its own team cannot arm it');
    at(sim, 2, 50.5);
    await sim.step(1);
    // a defender standing there stops the arming; send the defender away and the attacker side (team 2) arms it
    sim.world.alivePlayers().find(p => p.team.id === 1).alive = false;
    await sim.step(MCOM_RULES.armSeconds + 0.5);
    assert.equal(mcom.state, 'armed', 'team 2 arms it');
    sim.dispose();
});

test('the objective markers and simulated players follow the MCOM\'s defending team', async () => {
    const sim = make([spawn(1, 0), hq(1, 'a', 0), { type: 'MCOM', id: 'm', ObjId: 201, position: { x: 60, y: 0, z: 0 }, StartingOwnerTeamID: 'Team1' }]);
    sim.human = sim.addSoldier({ team: 1, ai: false, name: 'You' });
    await sim.start();
    assert.equal(new ObjectiveMarkers(sim).objectives()[0].verb, 'DEFEND', 'the human is on the defending team');
    const defender = at(sim, 1, 0);
    defender.simulated = true;
    await sim.step(60);
    const held = Math.hypot(defender.position.x - 60, defender.position.z);
    assert.ok(held > 10 && held <= 16, `team 1 holds a ring around it (${held.toFixed(1)} m)`);
    sim.dispose();
});

test('a map can switch an MCOM, a capture point or an HQ off, and a script can switch them on', async () => {
    const sim = make([spawn(1, 0), hq(1, 'a', 0, { HQEnabled: false }),
        { type: 'MCOM', id: 'm', ObjId: 201, position: { x: 50, y: 0, z: 0 }, Enabled: false },
        { type: 'PolygonVolume', id: 'v', points: [{ x: 90, y: 0, z: -5 }, { x: 110, y: 0, z: -5 }, { x: 110, y: 0, z: 5 }, { x: 90, y: 0, z: 5 }], height: 20 },
        { type: 'CapturePoint', id: 'cp', ObjId: 100, position: { x: 100, y: 0, z: 0 }, CaptureArea: 'v', linked: ['CaptureArea'], Enabled: false }]);
    await sim.start();
    assert.equal(sim.world.all('MCOM')[0].enabled, false);
    assert.equal(sim.world.all('CapturePoint')[0].enabled, false);
    assert.equal(sim.world.all('HQ')[0].enabled, false);
    const m = sim.host.mod;
    m.EnableGameModeObjective(m.GetMCOM(201), true);
    m.EnableGameModeObjective(m.GetCapturePoint(100), true);
    m.EnableHQ(m.GetHQ(1), true);
    assert.deepEqual([sim.world.all('MCOM')[0].enabled, sim.world.all('CapturePoint')[0].enabled, sim.world.all('HQ')[0].enabled], [true, true, true]);
    sim.dispose();
});

test('a capture point starts owned by its InitialOwner, or by nobody', async () => {
    const volume = (id, x) => ({ type: 'PolygonVolume', id, points: [{ x: x - 5, y: 0, z: -5 }, { x: x + 5, y: 0, z: -5 }, { x: x + 5, y: 0, z: 5 }, { x: x - 5, y: 0, z: 5 }], height: 20 });
    const point = (id, objId, x, extra = {}) => ({ type: 'CapturePoint', id, ObjId: objId, position: { x, y: 0, z: 0 }, CaptureArea: `v${objId}`, linked: ['CaptureArea'], ...extra });
    const sim = make([spawn(1, 0), hq(1, 'a', 0), volume('v1', 50), volume('v2', 100), volume('v3', 150),
        point('p1', 1, 50), point('p2', 2, 100, { InitialOwner: 'Team2' }), point('p3', 3, 150, { InitialOwner: 'TeamNeutral' })]);
    await sim.start();
    const [a, b, c] = sim.world.all('CapturePoint').sort((x, y) => x.id - y.id);
    assert.deepEqual([a.owner.id, b.owner.id, c.owner.id], [0, 2, 0]);
    assert.deepEqual([a.progress, b.progress, c.progress], [0, 1, 0], 'an owned point starts fully owned');
    sim.dispose();
});

test('an HQ belongs to the team its map property names, whatever it is called, and mod.SetHQTeam gives it to another team', async () => {
    const sim = make([spawn(7, 700), spawn(8, 800), hq(7, 'Left', 700, { Team: 'Team2' }), hq(8, 'Right', 800)]);
    await sim.start();
    const [left, right] = sim.world.all('HQ').sort((a, b) => a.id - b.id);
    assert.equal(sim.hqTeam(left), 2, 'the property says Team2');
    assert.equal(sim.spawnPosition(sim.world.team(2)).x, 700);
    const m = sim.host.mod;
    m.SetHQTeam(m.GetHQ(8), m.GetTeam(2));
    assert.equal(sim.hqTeam(right), 2);
    m.EnableHQ(m.GetHQ(7), false);
    assert.equal(sim.spawnPosition(sim.world.team(2)).x, 800, 'team 2 now deploys from the HQ it was given when the other is off');
    m.SetHQTeam(undefined, m.GetTeam(1)); // a missing HQ is ignored and recorded, not an error
    assert.ok(sim.host.warnings.some(w => w.includes('SetHQTeam')));
    sim.dispose();
});

test('an HQ is also found by a TEAM_<n> name when the map does not say', async () => {
    const sim = make([spawn(5, 500), spawn(6, 600), hq(5, 'TEAM_2_HQ1', 500), hq(6, 'TEAM_1_HQ1', 600)]);
    await sim.start();
    const byId = Object.fromEntries(sim.world.all('HQ').map(h => [h.id, sim.hqTeam(h)]));
    assert.deepEqual(byId, { 5: 2, 6: 1 });
    sim.dispose();
});
