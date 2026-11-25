import { createCoreApi, seededRandom } from './core-api.js';
import { createModlib } from './modlib.js';
import { Scheduler } from './scheduler.js';

/**
 * Runs a prepared Portal rules module: owns the virtual clock, `mod` and `modlib`, and calls the script's exported
 * events. Portal objects and game systems plug in as API families (plain objects of `mod` functions).
 *
 * Strict mode (default) throws on a `mod` function that is not implemented. Probe mode records the call and
 * returns undefined, so a script can be run to completion to list everything it needs.
 */
export class PortalHost {
    constructor({ strings = {}, seed = 1, probe = false, families = [] } = {}) {
        this.probe = probe;
        this.scheduler = new Scheduler();
        this.core = createCoreApi({ strings, random: seededRandom(seed) });
        this.modlib = createModlib(this.scheduler);
        this.events = {};
        this.errors = [];
        this.warnings = []; // calls the simulator tolerated, such as reading the position of a missing object
        this.logs = []; // mod.SendErrorReport output
        this.unsupported = new Map(); // name -> { calls, example }
        this.ignored = new Map(); // name -> calls of `mod` functions that are accepted but have no effect here
        this.objects = new Map(); // type -> objects that receive Ongoing<type> every tick
        this.timeLimit = Infinity;

        const timeApi = {
            Wait: seconds => this.scheduler.wait(seconds),
            GetMatchTimeElapsed: () => this.scheduler.now,
            GetMatchTimeRemaining: () => Math.max(0, this.timeLimit - this.scheduler.now),
            SetGameModeTimeLimit: seconds => { this.timeLimit = seconds; },
            SendErrorReport: message => { this.logs.push(this.core.messageText(message)); },
        };
        this.api = Object.assign({}, this.core.api, timeApi, ...families);

        const unsupported = name => {
            const host = this;
            return new Proxy(function unsupportedCall() {}, {
                apply(_target, _this, args) {
                    if (!host.probe) throw new Error(`Unsupported Portal API: mod.${name}`);
                    const entry = host.unsupported.get(name) ?? { calls: 0, example: args };
                    entry.calls++;
                    host.unsupported.set(name, entry);
                    return undefined;
                },
                // mod.Enum.Member evaluates to the member's name.
                get: (_target, key) => (typeof key === 'string' ? key : undefined),
            });
        };
        const stringkeys = new Proxy({}, { get: (_t, key) => ({ stringKey: key }) });
        this.mod = new Proxy(this.api, {
            get: (api, key) => {
                if (typeof key !== 'string') return undefined;
                if (key in api) return api[key];
                if (key === 'stringkeys') return stringkeys;
                return unsupported(key);
            },
        });
    }

    /** Registers objects that receive `Ongoing<type>(object)` every tick (Player, Team, CapturePoint, ...); a function returns the current list. */
    track(type, objects) { this.objects.set(type, objects); }

    /** Instantiates the script: `createEvents(mod, modlib)` comes from tools/prepare-portal.mjs. */
    load(createEvents) {
        this.events = createEvents(this.mod, this.modlib);
        return this;
    }

    /** Calls one exported event; a throw is recorded and rethrown to the caller. */
    async emit(name, ...args) {
        try { await this.events[name]?.(...args); }
        catch (error) { this.errors.push(error); throw error; }
    }

    /** One simulation tick: every Ongoing rule is evaluated (events inside them may start waiting rules). */
    tick() {
        const run = (rule, ...args) => {
            try { rule(...args); } catch (error) { this.errors.push(error); }
        };
        if (this.events.OngoingGlobal) run(this.events.OngoingGlobal);
        for (const [type, objects] of this.objects) {
            const ongoing = this.events[`Ongoing${type}`];
            if (!ongoing) continue;
            for (const object of (typeof objects === 'function' ? objects() : objects).slice()) run(ongoing, object);
        }
    }

    /** Advances simulated time in ticks, resuming waiting rules between them. */
    async advance(seconds, tickSeconds = 0.1) {
        let left = seconds;
        while (left > 1e-9 && !this.scheduler.disposed) {
            const step = Math.min(tickSeconds, left);
            left -= step;
            this.tick();
            await this.scheduler.advance(step);
        }
    }

    /** Rejections from rules started without await (async rules) end up here instead of crashing the process. */
    captureRejections() {
        const onRejection = reason => { this.errors.push(reason instanceof Error ? reason : new Error(String(reason))); };
        if (typeof process !== 'undefined' && typeof process.on === 'function') {
            process.on('unhandledRejection', onRejection);
            this.release = () => process.off('unhandledRejection', onRejection);
        } else if (typeof window !== 'undefined') {
            const handler = event => { event.preventDefault(); onRejection(event.reason); };
            window.addEventListener('unhandledrejection', handler);
            this.release = () => window.removeEventListener('unhandledrejection', handler);
        }
        return this;
    }

    dispose() {
        this.scheduler.dispose();
        // A rule that was mid-await can still fail a moment after the host is disposed; keep catching those for a short while
        // so they are recorded instead of ending the process.
        const release = this.release;
        if (release) setTimeout(release, 250).unref?.();
    }
}
