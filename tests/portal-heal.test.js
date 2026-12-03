import test from 'node:test';
import assert from 'node:assert/strict';
import { PortalSimulation } from '../src/portal/simulation.js';

test('Heal restores health up to the maximum, and a raised maximum can then be filled', () => {
    const sim = new PortalSimulation({});
    const soldier = sim.addSoldier({ team: 1, ai: false });
    soldier.alive = true;
    const mod = sim.host.mod;
    soldier.health = 40;
    mod.Heal(soldier, 30);
    assert.equal(soldier.health, 70);
    mod.Heal(soldier, 500);
    assert.equal(soldier.health, 100, 'never above the maximum');
    mod.SetPlayerMaxHealth(soldier, 150);
    assert.equal(soldier.health, 100, 'raising the maximum does not heal');
    mod.Heal(soldier, 150);
    assert.equal(soldier.health, 150);
    soldier.alive = false;
    soldier.health = 0;
    mod.Heal(soldier, 50);
    assert.equal(soldier.health, 0, 'the dead are not healed');
});
