// Virtual-time scheduler for Portal rules. `mod.Wait` suspends a rule until the simulated clock reaches its deadline;
// nothing here uses real time, so tests and the browser host advance the clock explicitly.

// Lets promise continuations of a resumed rule run before the clock moves on.
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

/**
 * The shortest wait: one frame. A rule that loops on `mod.Wait(0)` would otherwise never let the simulated clock move.
 * (Assumption: the game resumes a zero-second wait on the next frame, at about 30 a second.)
 */
export const MIN_WAIT_SECONDS = 1 / 30;

export class Scheduler {
    constructor() {
        this.now = 0; // seconds
        this.timers = [];
        this.sequence = 0;
        this.disposed = false;
    }

    /** Resolves when the simulated clock has advanced by `seconds`. After dispose() it never resolves. */
    wait(seconds) {
        return new Promise(resolve => {
            if (this.disposed) return;
            this.timers.push({ at: this.now + Math.max(MIN_WAIT_SECONDS, Number(seconds) || 0), order: this.sequence++, resolve });
        });
    }

    /** Advances the clock, resuming waiting rules in deadline order (ties in the order they began waiting). */
    async advance(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid elapsed time');
        const end = this.now + seconds;
        while (!this.disposed) {
            const due = this.timers.filter(t => t.at <= end + 1e-9).sort((a, b) => a.at - b.at || a.order - b.order)[0];
            if (!due) break;
            this.timers.splice(this.timers.indexOf(due), 1);
            this.now = Math.max(this.now, due.at);
            due.resolve();
            await settle();
        }
        if (!this.disposed) this.now = end;
    }

    dispose() {
        this.disposed = true;
        this.timers.length = 0;
    }
}
