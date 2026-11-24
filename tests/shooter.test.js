import test from 'node:test';
import assert from 'node:assert/strict';
import { createShooterGame } from '../src/shooter/index.js';
import { ShooterHud } from '../src/shooter/hud.js';
import { weapons } from '../src/shooter/weapons.js';

const run = (arcade, ms) => { for (let t = 0; t < ms && !arcade.ended; t += 16) arcade.step(16); };
const freezeBots = shooter => {
    for (const p of shooter.players.slice(1)) if (p.soldier) { p.soldier.navigation.speed = 0; p.soldier.nextShotAt = 1e9; }
};
// A clear shooting lane in the training yard is row 1 (y = 24).
const place = (player, x, y) => player.soldier.sprite.setPosition(x, y);

function duel(configure) {
    const game = createShooterGame({ map: 'trainingYard', configure });
    const { arcade, shooter } = game;
    arcade.step(16); // the mod layer delivers start and first deployments on the first frame
    freezeBots(shooter);
    const [human, mate, red1, red2] = shooter.players;
    place(human, 24, 24);
    place(red1, 100, 24);
    place(mate, 24, 88);
    place(red2, 136, 88);
    return { ...game, human, mate, red1, red2 };
}

test('a match starts with two soldiers per team and Arcade deployment events on the first frame', () => {
    const { arcade, shooter, mod } = createShooterGame({ map: 'combatCompound' });
    assert.equal(shooter.error, null);
    assert.deepEqual(shooter.players.map(p => [p.name, p.team, p.human]), [
        ['YOU', 0, true], ['BLUE BOT', 0, false], ['RED 1', 1, false], ['RED 2', 1, false]]);
    assert.ok(shooter.players.every(p => p.soldier && p.soldier.health === 100));
    assert.equal(shooter.getTargetScore(), 0, 'rules run on the first frame, not before');
    const deployed = [];
    mod.OnPlayerDeployed(p => deployed.push(p.name));
    arcade.step(16);
    assert.equal(shooter.getTargetScore(), 10);
    assert.deepEqual(deployed, ['YOU', 'BLUE BOT', 'RED 1', 'RED 2']);
    assert.deepEqual([arcade.camera.offsetX, arcade.camera.offsetY], [0, 0]);
});

test('human fire hits along the facing direction; three 34-damage shots eliminate a soldier', () => {
    const { arcade, shooter, mod, human, red1 } = duel();
    const earned = [];
    mod.OnPlayerEarnedKill((killer, victim, kind) => earned.push([killer.name, victim.name, kind]));
    arcade.controller.setButtons({ a: true });
    run(arcade, 1800);
    assert.equal(red1.soldier.health, 66, 'the first shot (fired after the 750 ms reload) landed');
    run(arcade, 1800);
    arcade.controller.setButtons({});
    assert.equal(red1.soldier, null, 'eliminated');
    assert.equal(red1.deaths, 1);
    assert.equal(human.eliminations, 1);
    // Like the Arcade original, the match-wide default weapon is a custom one (-1) until a category is given.
    assert.deepEqual(earned, [['YOU', 'RED 1', -1]]);
    assert.equal(shooter.teams[0].score, 1, 'deathmatch awards the human team a point');
    assert.equal(shooter.players[0].soldier.health, 100);
});

test('walls block shots, and projectiles are removed on impact', () => {
    const { arcade, shooter, human, red1 } = duel();
    place(human, 40, 40); // row 2, east of it a cover tile at column 3
    place(red1, 100, 40);
    arcade.controller.setButtons({ a: true });
    run(arcade, 1000);
    arcade.controller.setButtons({});
    assert.equal(red1.soldier.health, 100);
    run(arcade, 2600);
    assert.equal(shooter.shots.length, 0, 'every shot has expired or hit the wall');
});

test('friendly fire is off by default, self damage scores nothing, and eliminations carry weapon kinds', () => {
    const { arcade, shooter, mod, human, mate, red1 } = duel();
    const earned = [];
    mod.OnPlayerEarnedKill((killer, victim, kind) => earned.push([killer.name, victim.name, kind]));
    shooter.giveWeapon(human, weapons.create(weapons.Kind.SMG));
    assert.equal(weapons.kindOf(human.weapon), weapons.Kind.SMG);
    mod.DealDamage(mate, 34, human);
    assert.equal(mate.soldier.health, 100 - 34, 'scripted damage can hurt teammates');
    mod.DealDamage(mate, 500);          // self-inflicted: no attacker
    assert.equal(mate.soldier, null);
    assert.deepEqual(shooter.teams.map(t => t.score), [0, 0], 'self-inflicted death scores nothing');
    mod.DealDamage(red1, 500, mate);   // mate's eliminations count even after respawn waits
    assert.deepEqual(earned.at(-1), ['BLUE BOT', 'RED 1', -1], 'scripted damage has no weapon category');
    assert.equal(shooter.teams[0].score, 1);

    const { arcade: a2, human: h2, mate: m2, red1: r2 } = duel();
    place(h2, 24, 24); place(m2, 100, 24); place(r2, 136, 88);
    a2.controller.setButtons({ a: true });
    run(a2, 2200);
    assert.equal(m2.soldier.health, 100, 'teammate shots pass through without friendly fire');
    const ff = duel(m => m.setFriendlyFire(true));
    place(ff.human, 24, 24); place(ff.mate, 100, 24); place(ff.red1, 136, 88);
    ff.arcade.controller.setButtons({ a: true });
    run(ff.arcade, 3600);
    assert.equal(ff.mate.soldier, null, 'friendly fire kills the teammate');
    assert.deepEqual(ff.shooter.teams.map(t => t.score), [0, 0], 'deathmatch never scores friendly eliminations');
    assert.equal(ff.human.eliminations, 0);

    const kind = duel();
    kind.shooter.giveWeapon(kind.human, weapons.create(weapons.Kind.Pistol));
    const kinds = [];
    kind.mod.OnPlayerEarnedKill((killer, victim, weaponKind) => kinds.push(weaponKind));
    kind.arcade.controller.setButtons({ a: true });
    run(kind.arcade, 3600);
    assert.deepEqual(kinds, [weapons.Kind.Pistol], 'a pistol category shot reports its weapon');
});

test('first team to ten eliminations wins and the game freezes', () => {
    const { arcade, shooter, mod, human, red1, red2 } = duel();
    let ended;
    for (let i = 0; i < 10; i++) {
        const victim = i % 2 ? red2 : red1;
        if (!victim.soldier) run(arcade, 5200);
        assert.equal(shooter.winner, null);
        mod.DealDamage(victim, 100, human);
    }
    assert.equal(shooter.teams[0].score, 10);
    assert.equal(shooter.winner, shooter.teams[0]);
    assert.equal(arcade.ended, true);
    assert.equal(arcade.won, true);
    const time = arcade.time;
    arcade.step(16);
    assert.equal(arcade.time, time, 'frozen after the match ends');
    mod.SetGameModeScore(shooter.teams[1], 99);
    assert.equal(shooter.teams[1].score, 0, 'scores lock once finished');
});

test('modifiers apply to everyone before the match: health, incoming damage, respawn delay', () => {
    const { arcade, shooter, human, red1 } = duel(m => {
        m.setMaxHealth(50); m.setIncomingDamagePercent(50); m.setRespawnSeconds(1);
    });
    assert.equal(red1.soldier.health, 50);
    shooter.dealDamage(red1, 34, human);
    assert.equal(red1.soldier.health, 50 - 17);
    shooter.dealDamage(red1, 200, human);
    assert.equal(red1.soldier, null);
    run(arcade, 900);
    assert.equal(red1.soldier, null, 'still waiting');
    run(arcade, 200);
    assert.ok(red1.soldier, 'respawned after about one second');
    assert.equal(red1.soldier.health, 50);
    shooter.modifiers.setMaxHealth(500);
    assert.equal(shooter.modifiers.maxHealth, 50, 'locked after the match starts');
});

test('the human respawns after the default five seconds and the camera rebinds', () => {
    const { arcade, shooter, human, red1 } = duel();
    shooter.dealDamage(human, 500, red1);
    assert.equal(human.soldier, null);
    run(arcade, 4800);
    assert.equal(human.soldier, null);
    run(arcade, 400);
    assert.ok(human.soldier);
    assert.equal(arcade.camera.sprite, human.soldier.sprite);
    assert.equal(shooter.teams[1].score, 1);
});

test('mod API: variables, teams, messages and explicit failure for unsupported waits', () => {
    const { shooter, mod, human, red1 } = duel();
    assert.equal(mod.GetTeam(1), shooter.teams[0]);
    assert.equal(mod.GetTeam(2), shooter.teams[1]);
    assert.equal(mod.GetTeam(3), null);
    mod.SetVariable(mod.ObjectVariable(human, 3), 7);
    mod.SetVariable(mod.GlobalVariable(0), 2);
    mod.SetVariable(mod.ObjectVariable(shooter.teams[1], 1), 5);
    assert.deepEqual([mod.GetVariable(mod.ObjectVariable(human, 3)), mod.GetVariable(mod.GlobalVariable(0)),
        mod.GetVariable(mod.ObjectVariable(shooter.teams[1], 1)), mod.GetVariable(mod.ObjectVariable(human, 40))], [7, 2, 5, 0]);
    assert.equal(mod.Message('{} beat {} {}', human, red1, 3), 'YOU beat RED 1 3');
    mod.DisplayNotificationMessage('for red only', shooter.teams[1]);
    assert.equal(shooter.messages.currentNotification, '', 'messages for the opposing team are hidden');
    mod.DisplayNotificationMessage('hello', human);
    assert.equal(shooter.messages.currentNotification, 'hello');
    assert.throws(() => mod.Wait(1), /not supported/);
});

test('bots navigate and fight: a hands-off match reaches a winner with consistent counts', () => {
    for (const map of ['trainingYard', 'combatCompound']) {
        const { arcade, shooter } = createShooterGame({ map });
        run(arcade, 15 * 60 * 1000);
        assert.equal(arcade.ended, true, `${map} should finish`);
        const [blue, red] = shooter.teams;
        assert.ok(blue.score === 10 || red.score === 10);
        const byTeam = team => shooter.players.filter(p => p.team === team).reduce((n, p) => n + p.eliminations, 0);
        assert.equal(byTeam(0), blue.score, 'every blue point came from a blue elimination');
        assert.equal(byTeam(1), red.score);
        assert.equal(shooter.players.reduce((n, p) => n + p.eliminations, 0) <= shooter.players.reduce((n, p) => n + p.deaths, 0), true);
    }
});

test('the Portal UI HUD mirrors scores, goal, health, respawn status and the final result', () => {
    const { arcade, shooter, human, red1 } = duel();
    const hud = new ShooterHud(shooter);
    const label = name => hud.ui.api.FindUIWidgetWithName(name).message;
    const visible = name => hud.ui.api.FindUIWidgetWithName(name).visible;
    assert.deepEqual([hud.ui.surface.width, hud.ui.surface.height], [1920, 1080]);
    hud.update();
    assert.equal(label('blue'), 'BLUE 0');
    assert.equal(label('goal'), 'FIRST\nTO 10');
    assert.equal(label('status'), 'YOU HP 100  FIRST TO 10');
    shooter.dealDamage(human, 34, red1);
    hud.update();
    assert.equal(label('status'), 'YOU HP 66  FIRST TO 10');
    shooter.dealDamage(human, 500, red1);
    hud.update();
    assert.match(label('status'), /RESPAWN IN 5s/);
    assert.equal(label('red'), 'RED 1');
    shooter.messages.announce('Round start');
    hud.update();
    assert.equal(visible('announcement'), true);
    assert.equal(visible('result'), false);
    shooter.endMatch(shooter.teams[1]);
    assert.equal(hud.update(), true, 'surface re-rendered');
    assert.match(label('result'), /RED TEAM WINS/);
    assert.equal(visible('announcement'), false);
    assert.equal(hud.update(), false, 'no redundant redraw when nothing changed');
    assert.ok(hud.ui.surface.data.some(byte => byte !== 0), 'drew pixels');
    assert.equal(arcade.ended, true);
});
