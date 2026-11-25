// Selective adaptation of Arcade score/countdown APIs; see THIRD_PARTY_NOTICES.md.
export class ArcadeInfo {
    #score = 0;
    #hasScore = false;
    #deadline;
    #onEnd;

    constructor(runtime) { this.runtime = runtime; }
    score() { return this.#score; }
    /** True once the score has been set or changed: MakeCode shows no score until then. */
    get hasScore() { return this.#hasScore; }
    setScore(value) { this.#score = Math.trunc(value); this.#hasScore = true; }
    changeScoreBy(value) { this.setScore(this.#score + value); }
    get countdownActive() { return this.#deadline !== undefined; }
    countdown() { return this.countdownActive ? Math.max(0, (this.#deadline - this.runtime.time) / 1000) : 0; }
    startCountdown(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Expected nonnegative countdown seconds');
        this.#deadline = this.runtime.time + seconds * 1000;
    }
    stopCountdown() { this.#deadline = undefined; }
    onCountdownEnd(handler) { this.#onEnd = handler; }

    update() {
        if (this.countdownActive && this.runtime.time >= this.#deadline) {
            this.#deadline = undefined;
            if (this.#onEnd) this.#onEnd();
            else this.runtime.game.over(false);
        }
    }
}
