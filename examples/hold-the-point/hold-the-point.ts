// Hold the Point: capture the middle point and keep it. Each second the holding team scores one point.
// The first team to reach the target score wins. Written for this repository as a small example.

const POINT_ID = 200;
const TARGET_SCORE = 30;

export async function OnGameModeStarted(): Promise<void> {
    mod.SetGameModeTargetScore(TARGET_SCORE);

    const point = mod.GetCapturePoint(POINT_ID);
    mod.SetCapturePointCapturingTime(point, 5);
    mod.SetCapturePointNeutralizationTime(point, 3);

    mod.AddUIText('banner', mod.CreateVector(0, 40, 0), mod.CreateVector(640, 50, 0), mod.UIAnchor.TopCenter,
        mod.Message(mod.stringkeys.banner, TARGET_SCORE));

    // Score once a second for whoever holds the point.
    while (true) {
        await mod.Wait(1);
        for (const id of [1, 2]) {
            const team = mod.GetTeam(id);
            if (mod.Equals(mod.GetCurrentOwnerTeam(point), team)) {
                const score = mod.GetGameModeScore(team) + 1;
                mod.SetGameModeScore(team, score);
                if (score >= TARGET_SCORE) {
                    mod.EndGameMode(team);
                    return;
                }
            }
        }
    }
}

export function OnCapturePointCaptured(eventCapturePoint: mod.CapturePoint): void {
    mod.DisplayNotificationMessage(mod.Message(mod.stringkeys.captured));
}

export function OnCapturePointLost(eventCapturePoint: mod.CapturePoint): void {
    mod.DisplayNotificationMessage(mod.Message(mod.stringkeys.lost));
}
