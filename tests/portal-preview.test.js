import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PortalPreview } from '../src/portal/preview.js';
import { preparePortal } from '../tools/prepare-portal.mjs';

const source = `import * as modlib from 'modlib';
namespace Rules { export let score = 0; }
export function OnGameModeStarted(): void {
    mod.AddUIText('score', mod.CreateVector(0, 85, 0), mod.CreateVector(680, 64, 0), mod.UIAnchor.TopCenter, mod.Message(mod.stringkeys.score, Rules.score));
}
export function OnPlayerEarnedKill(player: mod.Player, other: mod.Player): void {
    Rules.score++;
    mod.SetUITextLabel(mod.FindUIWidgetWithName('score'), mod.Message(mod.stringkeys.score, Rules.score));
    if (Rules.score >= 2) mod.EndGameMode(mod.GetTeam(player));
}`;

async function compile(source, strings) {
    const generated = preparePortal(source, strings);
    return import(`data:text/javascript;base64,${Buffer.from(generated).toString('base64')}`);
}

test('trusted TypeScript preparation and preview run actual exported events', async () => {
    const mod = await compile(source, { score: 'SCORE {}' });
    const preview = new PortalPreview(mod.strings);
    await preview.start(mod.createEvents);
    const red = preview.newPlayer(preview.teams[2], false, 'Red');
    await preview.eliminate(preview.human, red);
    assert.equal(preview.ui.messageText(preview.ui.widgets[0].message), 'SCORE 1');
    await preview.advance(6);
    await preview.eliminate(preview.human, red);
    assert.equal(preview.winner, preview.teams[1]);
    assert.equal(preview.ui.messageText(preview.ui.widgets[0].message), 'SCORE 2');
    assert.ok(preview.ui.widgets.some(w => w.name === 'preview-notice'));
    assert.equal(preview.modlib.ConvertArray([1, 2]).join(), '1,2');
    preview.dispose();
    assert.equal(preview.timers.length, 0);
});

test('unsupported APIs and missing strings fail explicitly', () => {
    const preview = new PortalPreview();
    assert.throws(() => preview.mod.UnknownAction, /Unsupported Portal API/);
    assert.throws(() => preview.mod.stringkeys.unknown, /Missing string key/);
    assert.throws(() => preparePortal("import x from 'unknown';\nexport function OnGameModeStarted() {}", {}), /Only the modlib import/);
});

test('notifications expire, targets are filtered, and restart state is isolated', async () => {
    const preview = new PortalPreview({ player: 'Hello {}' });
    preview.human = preview.newPlayer(preview.teams[1], false, 'Player');
    preview.mod.DisplayNotificationMessage(preview.mod.Message(preview.mod.stringkeys.player, preview.human));
    assert.equal(preview.notifications[0].text, 'Hello Player');
    preview.mod.DisplayNotificationMessage('hidden', preview.teams[2]);
    assert.equal(preview.notifications.length, 1);
    await preview.advance(4);
    assert.equal(preview.ui.widgets.length, 0);
    const fresh = new PortalPreview();
    assert.equal(fresh.clock, 0);
    assert.equal(fresh.ui.widgets.length, 0);
});

const preparedUrl = new URL('../local/portal-preview/mod.js', import.meta.url);
test('prepared local mod: bot filling, respawn, score panel and deathmatch win', { skip: !fs.existsSync(preparedUrl) }, async () => {
    const prepared = await import(preparedUrl);
    const preview = new PortalPreview(prepared.strings);
    await preview.start(prepared.createEvents);
    await preview.advance(6);
    assert.deepEqual(preview.players.map(p => p.team.id).sort(), [1, 1, 2, 2]);
    const panel = preview.ui.widgets.find(w => w.name === 'arcade-score');
    assert.ok(panel, 'actual mod creates its own score widget');
    assert.equal(preview.ui.messageText(panel.message), 'BLUE 0   RED 0   FIRST TO 10');
    for (let i = 0; i < 10; i++) {
        assert.equal(await preview.teamKill(1), true);
        if (i < 9) await preview.advance(7);
    }
    assert.equal(preview.winner.id, 1);
    assert.equal(preview.ui.messageText(panel.message), 'BLUE 10   RED 0   FIRST TO 10');
    assert.equal(preview.ui.widgets.filter(w => w.name === 'arcade-score').length, 1);
    preview.ui.render();
    assert.ok(preview.ui.surface.data.some(value => value));
    preview.dispose();
});
