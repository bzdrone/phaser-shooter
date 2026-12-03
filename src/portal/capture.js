import { insidePolygon, teamIdOf } from './world.js';

/**
 * Capture points. A point is owned by a team (team 0 is neutral). A single team standing in its capture area first
 * neutralizes the owner, then captures; a contested point does not change. Players capture faster in numbers, up to the
 * point's maximum multiplier.
 *
 * Assumptions (not measured): default capture and neutralization times are 10 s and the default maximum multiplier is 1.
 * The scripts normally set all three.
 */
export class CaptureSystem {
    constructor(world, emit) {
        this.world = world;
        this.emit = emit;
        for (const point of world.all('CapturePoint')) {
            // The map can start a point owned (its InitialOwner, such as Team2 for the defenders) or switched off (Enabled false).
            const owner = world.team(teamIdOf(point.InitialOwner) ?? 0);
            Object.assign(point, {
                owner, previousOwner: world.team(0), progressTeam: owner, progress: owner.id === 0 ? 0 : 1,
                captureTime: 10, neutralizeTime: 10, maxMultiplier: 1, enabled: point.Enabled !== false, present: [],
            });
        }
    }

    /** Players currently inside the point's capture area. */
    playersOn(point) {
        const area = point.CaptureArea;
        if (!area?.points) return [];
        return this.world.alivePlayers().filter(player => insidePolygon(player.position, area.points));
    }

    setOwner(point, team) {
        point.previousOwner = point.owner;
        point.owner = team;
        point.progressTeam = team;
        point.progress = team.id === 0 ? 0 : 1;
    }

    update(dt) {
        for (const point of this.world.all('CapturePoint')) {
            const present = this.playersOn(point);
            for (const player of present) if (!point.present.includes(player)) this.emit('OnPlayerEnterCapturePoint', player, point);
            for (const player of point.present) if (!present.includes(player)) this.emit('OnPlayerExitCapturePoint', player, point);
            point.present = present;
            if (!point.enabled) continue;

            const teams = [...new Set(present.map(player => player.team))];
            if (teams.length !== 1) continue; // empty or contested
            const team = teams[0];
            const rate = Math.min(present.length, point.maxMultiplier);

            if (point.owner === team) { // restore a partly neutralized point
                if (point.progress < 1) point.progress = Math.min(1, point.progress + (dt * rate) / point.captureTime);
                continue;
            }
            if (point.owner.id !== 0) { // neutralize the owner first
                point.progress -= (dt * rate) / point.neutralizeTime;
                if (point.progress > 0) continue;
                const lost = point.owner;
                point.previousOwner = lost;
                point.owner = this.world.team(0);
                point.progressTeam = team;
                point.progress = 0;
                this.emit('OnCapturePointLost', point);
                continue;
            }
            if (point.progressTeam !== team) { // a neutral point partly captured by the other team
                point.progress -= (dt * rate) / point.captureTime;
                if (point.progress <= 0) { point.progressTeam = team; point.progress = 0; }
                continue;
            }
            if (point.progress === 0) this.emit('OnCapturePointCapturing', point);
            point.progress += (dt * rate) / point.captureTime;
            if (point.progress >= 1) {
                this.setOwner(point, team);
                this.emit('OnCapturePointCaptured', point);
            }
        }
    }
}
