// Port of Arcade Shooter's messages.ts queues (MIT, same author). Entries are drawn by the
// Portal UI HUD (hud.js) instead of the 160x120 Arcade framebuffer.
class Entry {
    until = 0;
    constructor(text, duration) { this.text = text; this.duration = duration; }
}

export class Messages {
    constructor(shooter, clock) {
        this.shooter = shooter;
        this.clock = clock;
        this.notifications = [];
        this.announcements = [];
    }

    #valueText(value) {
        if (value == null) return '';
        if (value instanceof this.shooter.Player) return this.shooter.getDisplayName(value);
        return `${value}`;
    }

    /** Replace up to three {} placeholders; extra placeholders remain literal. */
    text(template, a = null, b = null, c = null) {
        const values = [a, b, c].map(v => this.#valueText(v));
        let result = '', slot = 0;
        for (let i = 0; i < template.length; i++) {
            if (template[i] === '{' && template[i + 1] === '}' && slot < 3) { result += values[slot++]; i++; }
            else result += template[i];
        }
        return result;
    }

    #visible(target) {
        if (!target) return true;
        if (target instanceof this.shooter.Player) return this.shooter.isHuman(target);
        const human = this.shooter.allPlayers().find(p => this.shooter.isHuman(p));
        return human ? this.shooter.getTeam(human) === target : target === this.shooter.teamById(0);
    }

    #enqueue(queue, text, duration, target) {
        if (!this.#visible(target) || !text.length) return;
        // Preserve the current entry; discard the oldest waiting entry on overflow.
        if (queue.length >= 8) queue.splice(1, 1);
        const entry = new Entry(text.slice(0, 180), duration);
        if (!queue.length) entry.until = this.clock() + duration;
        queue.push(entry);
    }

    notify(text, target = null) { this.#enqueue(this.notifications, text, 1800, target); }
    announce(text, target = null) { this.#enqueue(this.announcements, text, 2400, target); }

    #advance(queue, now) {
        if (!queue.length || now < queue[0].until) return;
        queue.shift();
        if (queue.length) queue[0].until = now + queue[0].duration;
    }
    update(now) { this.#advance(this.notifications, now); this.#advance(this.announcements, now); }
    get currentNotification() { return this.notifications[0]?.text ?? ''; }
    get currentAnnouncement() { return this.announcements[0]?.text ?? ''; }
}
