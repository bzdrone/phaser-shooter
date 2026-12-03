/**
 * A stand-in for the game's native Conquest HUD (team tickets) and the controlled soldier's health, built from the same
 * Portal UI widgets a script would use, at the 1920×1080 UI reference. Scripts set tickets with `mod.SetGameModeScore` and
 * `mod.SetGameModeInitialScore` and do not draw them themselves, so a host that wants them visible installs this. The ticket
 * panel stays hidden until the script has set a score, so a mode that keeps its own count (Breakthrough draws its own) does not
 * show two zeros.
 */
const TICKET_WIDGETS = ['hud-blue', 'hud-red'];

export class ConquestHud {
    constructor(simulation) {
        this.simulation = simulation;
        const ui = simulation.ui.api;
        const v = ui.CreateVector;
        const add = (name, position, size, anchor, color) => ui.AddUIText(name, position, size, anchor, ui.GetUIRoot(), true, 8,
            v(0, 0, 0), 0.45, ui.UIBgFill.Solid, '', 30, color, 1, ui.UIAnchor.Center);
        add('hud-blue', v(24, 24, 0), v(280, 44, 0), ui.UIAnchor.TopLeft, v(0.25, 0.63, 1));
        add('hud-red', v(24, 76, 0), v(280, 44, 0), ui.UIAnchor.TopLeft, v(1, 0.33, 0.28));
        add('hud-you', v(0, 24, 0), v(420, 44, 0), ui.UIAnchor.BottomCenter, v(1, 1, 1));
        // Shown while the controlled soldier stands at an interact point (the key is E in the simulator page).
        add('hud-interact', v(0, 90, 0), v(420, 44, 0), ui.UIAnchor.BottomCenter, v(1, 0.9, 0.5));
        for (const name of ['hud-interact', ...TICKET_WIDGETS]) ui.SetUIWidgetVisible(simulation.ui.widgets.find(w => w.name === name), false);
        this.last = new Map();
    }

    text() {
        const { scores, world, human } = this.simulation;
        const tickets = team => Math.round(scores.get(world.team(team)) ?? 0);
        const you = !human ? '' : human.alive ? `HP ${Math.max(0, Math.round(human.health))}`
            : `DOWN · redeploying in ${Math.max(0, Math.ceil(this.simulation.respawnDelay - (this.simulation.time - (human.diedAt ?? this.simulation.time))))}`;
        return { 'hud-blue': `BLUE ${tickets(1)}`, 'hud-red': `RED ${tickets(2)}`, 'hud-you': you };
    }

    /** Refreshes the labels (only changed ones, so the UI is not redrawn needlessly). */
    update() {
        const { ui, host } = this.simulation;
        const prompt = ui.widgets.find(w => w.name === 'hud-interact');
        const near = !ui.inputMode && Boolean(this.simulation.nearbyInteractPoint(this.simulation.human));
        if (prompt && prompt.visible !== near) {
            ui.api.SetUIWidgetVisible(prompt, near);
            if (near) ui.api.SetUITextLabel(prompt, host.api.Message('[E] Interact'));
        }
        const ticketsUsed = this.simulation.scores.size > 0;
        for (const name of TICKET_WIDGETS) {
            const widget = ui.widgets.find(w => w.name === name);
            if (widget && widget.visible !== ticketsUsed) ui.api.SetUIWidgetVisible(widget, ticketsUsed);
        }
        for (const [name, text] of Object.entries(this.text())) {
            if (this.last.get(name) === text) continue;
            this.last.set(name, text);
            const widget = ui.widgets.find(w => w.name === name);
            if (widget) ui.api.SetUITextLabel(widget, host.api.Message(text));
        }
    }
}
