/**
 * MCOM objectives (Rush). An enabled MCOM is armed by an attacker who stays near it, then a fuse burns down; a defender who
 * stays near an armed MCOM defuses it; when the fuse runs out it is destroyed. The events are `OnMCOMArmed`,
 * `OnMCOMDefused` and `OnMCOMDestroyed`, each with the MCOM.
 *
 * Assumptions (see ASSUMPTIONS.md): team 1 attacks and team 2 defends (the Rush template ends the match for team 1 when all
 * sectors are done), arming and defusing take a few seconds within a few metres on the ground plane, the default fuse is
 * 30 s (scripts set it), and MCOMs start enabled (the template disables them itself).
 */
export const MCOM_RULES = Object.freeze({
    radius: 4, // metres from the MCOM on the ground plane (a soldier ordered to the MCOM stops within 3)
    armSeconds: 4,
    defuseSeconds: 4,
    fuseSeconds: 30,
});

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class MCOMSystem {
    constructor(world, emit, rules = MCOM_RULES) {
        this.world = world;
        this.emit = emit;
        this.rules = rules;
        for (const mcom of world.all('MCOM')) {
            Object.assign(mcom, { enabled: true, state: 'idle', fuseTime: rules.fuseSeconds, fuse: 0, progress: 0 });
        }
    }

    near(mcom, team) {
        return this.world.alivePlayers().some(p => p.team === team && distance(p.position, mcom.position) <= this.rules.radius);
    }

    update(dt) {
        const attackers = this.world.team(1), defenders = this.world.team(2);
        for (const mcom of this.world.all('MCOM')) {
            if (!mcom.enabled || mcom.state === 'destroyed') continue;
            if (mcom.state === 'idle') {
                // Defenders nearby stop the arming from progressing.
                const arming = this.near(mcom, attackers) && !this.near(mcom, defenders);
                mcom.progress = arming ? mcom.progress + dt : 0;
                if (mcom.progress >= this.rules.armSeconds) {
                    Object.assign(mcom, { state: 'armed', fuse: mcom.fuseTime, progress: 0 });
                    this.emit('OnMCOMArmed', mcom);
                }
                continue;
            }
            // armed
            const defusing = this.near(mcom, defenders);
            mcom.progress = defusing ? mcom.progress + dt : 0;
            if (mcom.progress >= this.rules.defuseSeconds) {
                Object.assign(mcom, { state: 'idle', fuse: 0, progress: 0 });
                this.emit('OnMCOMDefused', mcom);
                continue;
            }
            mcom.fuse -= dt;
            if (mcom.fuse <= 0) {
                Object.assign(mcom, { state: 'destroyed', fuse: 0, progress: 0 });
                this.emit('OnMCOMDestroyed', mcom);
            }
        }
    }
}
