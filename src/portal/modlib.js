// The subset of the Portal `modlib` helper library that rules scripts use, implemented for the simulator.
// Arrays are plain JavaScript arrays here.

/** Edge triggered: fires when its condition goes from false to true (an Ongoing rule). */
export class ConditionState {
    constructor() { this.lastState = false; }
    update(state) {
        if (!state) { this.lastState = false; return false; }
        if (this.lastState) return false;
        this.lastState = true;
        return true;
    }
}

/** Not edge triggered: fires whenever its condition holds (an event rule). */
export class SimpleConditionState {
    update(state) { return Boolean(state); }
}

export function createModlib(scheduler) {
    const global = [];
    const simple = new SimpleConditionState();
    const perObject = new WeakMap(); // object -> ConditionState[]
    const stateFor = (list, n) => {
        while (list.length <= n) list.push(new ConditionState());
        return list[n];
    };
    const forObject = (object, n) => {
        if (!perObject.has(object)) perObject.set(object, []);
        return stateFor(perObject.get(object), n);
    };

    const modlib = {
        ConditionState,
        SimpleConditionState,
        getSimpleCondition: () => simple,
        getGlobalCondition: n => stateFor(global, n),

        And: (...conditions) => conditions.every(Boolean),
        ConvertArray: array => array.slice(),
        FilteredArray: (array, condition) => array.filter(element => condition(element)),
        IsTrueForAll: (array, condition) => array.every(element => condition(element)),
        IsTrueForAny: (array, condition) => array.some(element => condition(element)),
        IndexOfFirstTrue: (array, condition) => array.findIndex(element => condition(element)),
        SortedArray: (array, compare) => array.slice().sort(compare),

        /** Waits up to `delay` seconds, returning early once `condition()` holds (polled every 0.1 s). */
        async WaitUntil(delay, condition) {
            const step = 0.1;
            let waited = 0;
            while (!condition() && waited < delay - 1e-9) {
                const slice = Math.min(step, delay - waited);
                await scheduler.wait(slice);
                waited += slice;
            }
        },
    };
    // getPlayerCondition, getTeamCondition, getCapturePointCondition, ... : one state list per object per rule number.
    for (const type of ['Player', 'Team', 'CapturePoint', 'MCOM', 'Vehicle', 'HQ', 'Sector', 'VehicleSpawner']) {
        modlib[`get${type}Condition`] = (object, n) => forObject(object, n);
    }
    return modlib;
}
