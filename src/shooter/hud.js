// The shooter HUD as Portal UI widgets on the 1920x1080 reference surface. It reproduces the
// information Arcade Shooter draws on its 160x120 screen (team scores, goal, health or
// respawn status, notification and announcement queues) using the Arcade-derived software
// drawing path, not Phaser text or HTML.
import { PortalUI } from '../portal/ui.js';

const TEAM_BLUE = [0.55, 0.78, 1];
const TEAM_RED = [1, 0.55, 0.5];

export class ShooterHud {
    constructor(shooter, { width = 1920, height = 1080 } = {}) {
        this.shooter = shooter;
        this.ui = new PortalUI({ width, height });
        const api = this.ui.api, v = api.CreateVector, A = api.UIAnchor;
        const color = ([r, g, b]) => v(r, g, b);
        const panel = (widget, alpha) => {
            api.SetUIWidgetBgFill(widget, api.UIBgFill.Solid);
            api.SetUIWidgetBgColor(widget, v(0.04, 0.06, 0.08));
            api.SetUIWidgetBgAlpha(widget, alpha);
        };
        const text = (name, position, size, anchor, textSize, rgb = [1, 1, 1], textAnchor = A.Center) => {
            // Like Portal, Add* returns nothing; widgets are found by unique name.
            api.AddUIText(name, position, size, anchor, '');
            const widget = api.FindUIWidgetWithName(name);
            api.SetUITextSize(widget, textSize);
            api.SetUITextColor(widget, color(rgb));
            api.SetUITextAnchor(widget, textAnchor);
            return widget;
        };
        api.AddUIContainer('scorebar', v(0, 20), v(640, 72), A.TopCenter);
        this.scorebar = api.FindUIWidgetWithName('scorebar');
        panel(this.scorebar, 0.7);
        this.blue = text('blue', v(0, 0), v(270, 72), A.CenterLeft, 40, TEAM_BLUE);
        this.red = text('red', v(0, 0), v(270, 72), A.CenterRight, 40, TEAM_RED);
        this.goal = text('goal', v(0, 0), v(100, 72), A.Center, 20);
        for (const child of [this.blue, this.red, this.goal]) api.SetUIWidgetParent(child, this.scorebar);
        this.status = text('status', v(0, 16), v(1000, 56), A.BottomCenter, 28);
        panel(this.status, 0.7);
        this.notification = text('notification', v(0, 108), v(1100, 56), A.TopCenter, 28);
        panel(this.notification, 0.7);
        this.announcement = text('announcement', v(0, 0), v(1200, 140), A.Center, 64, [1, 0.96, 0.04]);
        panel(this.announcement, 0.8);
        this.result = text('result', v(0, 0), v(1200, 220), A.Center, 72, [1, 1, 1]);
        panel(this.result, 0.85);
        this.last = new Map();
        this.update();
    }

    #set(widget, label, visible) {
        const api = this.ui.api;
        const key = `${visible}|${label}`;
        if (this.last.get(widget) === key) return;
        this.last.set(widget, key);
        api.SetUITextLabel(widget, label);
        api.SetUIWidgetVisible(widget, visible);
    }

    /** Refresh from game state; returns true when the surface needs another render. */
    update() {
        const { shooter } = this;
        const [blue, red] = shooter.teams;
        this.#set(this.blue, `BLUE ${blue.score}`, true);
        this.#set(this.red, `RED ${red.score}`, true);
        this.#set(this.goal, shooter.targetScore > 0 ? `FIRST\nTO ${shooter.targetScore}` : '', true);
        const human = shooter.players[0];
        let status = '';
        if (human) {
            const hp = human.soldier ? Math.ceil(human.soldier.health) : 0;
            status = `YOU HP ${hp}${shooter.targetScore > 0 ? `  FIRST TO ${shooter.targetScore}` : ''}`;
            if (human.score > 0) status = `YOU HP ${hp} SCORE ${human.score}/${shooter.targetScore}`;
            if (!human.soldier) {
                const seconds = Math.max(0, Math.ceil((human.respawnAt - shooter.arcade.time) / 1000));
                status = seconds > 0 ? `RESPAWN IN ${seconds}s` : 'WAITING FOR BLUE SPAWN';
            }
        }
        this.#set(this.status, status, !!human);
        const note = shooter.messages.currentNotification;
        this.#set(this.notification, note, note.length > 0);
        const big = shooter.messages.currentAnnouncement;
        this.#set(this.announcement, big, big.length > 0 && !shooter.winner);
        const finalText = shooter.error ? shooter.error
            : shooter.winner ? `${shooter.winner.id === 0 ? 'BLUE' : 'RED'} TEAM WINS\n\nPress R to restart` : '';
        this.#set(this.result, finalText, finalText.length > 0);
        return this.ui.render();
    }
}
