// MakeCode Arcade's game over screen for a single-player game, adapted from libs/game/game.ts (`_gameOverImpl`: the final frame
// becomes the background, the lose effect runs on it, the dialog appears after 400 ms, the cursor 500 ms later, and any button
// then restarts), libs/game/textDialogs.ts (`BaseDialog`, `GameOverDialog`), libs/game/effects.ts (`melt` and
// `startScreenEffect`) and libs/game/mathUtil.ts (`FastRandom`). Microsoft MIT notice: see THIRD_PARTY_NOTICES.md.
//
// Not ported: the win effect (confetti) and all sound; multiplayer scores, trophies beside scores and winner overrides;
// saving the high score (the host passes the best score in, if it keeps one); custom messages, effects and dialog frames.
import { ArcadeImage } from './image.js';
import { font5 } from './font5.js';
import { font8 } from './font8.js';
import { CURSOR, SLEEPY_SIM, TROPHY_LARGE, TROPHY_SMALL } from './game-over-art.js';

const art = {
    cursor: ArcadeImage.fromText(CURSOR.trim()),
    trophySmall: ArcadeImage.fromText(TROPHY_SMALL.trim()),
    trophyLarge: ArcadeImage.fromText(TROPHY_LARGE.trim()),
    sleepySim: ArcadeImage.fromText(SLEEPY_SIM.trim()),
};

/** Timings from `_gameOverImpl` and `startScreenEffect`, in milliseconds. */
export const GAME_OVER_TIMING = Object.freeze({
    dialogAt: 400, // pause(400) before the dialog is created
    cursorAt: 900, // then pause(500) "to wait for users to stop pressing keys" before the cursor shows and a button is accepted
    effectRepeats: 15, // startScreenEffect() default times
    meltDelay: 125, // the melt effect's preferred delay
    frameMs: 1000 / 30, // the cursor blinks by frame count; MakeCode Arcade draws at about 30 frames a second
});

/** The galois LFSR that MakeCode's effects use (`Math.FastRandom`). */
export class FastRandom {
    constructor(seed = 1 + Math.floor(Math.random() * 0xffff)) { this.lfsr = seed; }
    next() { return (this.lfsr = (this.lfsr >> 1) ^ ((-(this.lfsr & 1)) & 0xb400)); }
    randomRange(min, max) { return min + (max > min ? this.next() % (max - min + 1) : 0); }
}

/** `effects.melt`: pixels drip down two rows, repeatedly, so the picture appears to melt. */
export function melt(image, random) {
    const rounds = (image.width * image.height) >> 5;
    for (let round = 0; round < rounds; round++) {
        const x = random.randomRange(0, image.width - 1);
        const y = random.randomRange(0, image.height - 3);
        const color = image.getPixel(x, y);
        image.setPixel(x, y + 1, color);
        image.setPixel(x, y + 2, color);
    }
}

const printCenter = (image, text, y, color, font) => image.print(text, Math.trunc((image.width - text.length * font.charWidth) / 2), y, color, 1, font);

/** The dialog image (`GameOverDialog`) with the splash frame: a black band with a white line at its top and bottom edges. */
class GameOverDialog {
    constructor({ width, win, message, score, bestScore }) {
        this.win = win;
        this.message = message;
        this.score = Number.isFinite(score) ? Math.trunc(score) : undefined;
        this.hasScore = this.score !== undefined;
        // A win with a score is judged against the best so far (higher is better): a first or better score is a new best.
        this.bestScore = bestScore ?? undefined;
        this.newBest = false;
        if (win && this.hasScore && (this.bestScore === undefined || this.score > this.bestScore)) {
            this.bestScore = this.score;
            this.newBest = true;
        }
        this.hasBest = win && this.hasScore && this.bestScore !== undefined;
        this.height = 47; // 47 + rows of extra scores * font5 height; single player has none
        this.image = new ArcadeImage(width, this.height);
        this.cursorCount = 0;
    }

    /** The splash frame is 3×3, so its unit is one pixel: edges are drawn as lines. */
    #drawBorder() {
        const { image } = this, line = 1, fill = 15; // frame pixels: 1 1 1 / f f f / 1 1 1
        image.fillRect(0, 0, image.width, this.height, fill);
        image.fillRect(0, 0, image.width, 1, line);
        image.fillRect(0, this.height - 1, image.width, 1, line);
    }

    draw(cursorOn) {
        const { image } = this;
        this.#drawBorder(); // clearInterior in MakeCode redraws only the interior; the border is already there, so this is the same
        printCenter(image, this.message, 5, 5, font8);
        if (this.hasScore) {
            printCenter(image, `Score:${this.score}`, font5.charHeight + 16 - 1, 1, font8);
        } else if (this.win) {
            image.drawTransparentImage(art.trophyLarge, (image.width >> 1) - (art.trophyLarge.width >> 1), font5.charHeight + 14);
        } else {
            image.drawTransparentImage(art.sleepySim, (image.width >> 1) - (art.sleepySim.width >> 1), font5.charHeight + 14);
        }
        if (this.hasBest) {
            const y = this.height - font8.charHeight - 5;
            if (this.newBest) {
                const label = 'New Best Score!';
                printCenter(image, label, y, 9, font8);
                const half = (label.length * font8.charWidth) >> 1;
                image.drawTransparentImage(art.trophySmall, (image.width >> 1) - half - art.trophySmall.width - 2, y);
                image.drawTransparentImage(art.trophySmall, (image.width >> 1) + half, y);
            } else {
                printCenter(image, `Best:${this.bestScore}`, y, 9, font8);
            }
        }
        if (cursorOn) {
            // MakeCode counts frames to blink the cursor: shifted right by one pixel for about half of every 40 frames.
            const offset = this.cursorCount > 20 ? 1 : 0;
            image.drawTransparentImage(art.cursor, 0 + (image.width - 2 - 2) + 1 + offset - art.cursor.width,
                1 + (this.height - 2 - 1) + 1 - (art.cursor.height + 1));
        }
    }
}

/**
 * The game over screen for a single-player game. Create it when the game ends with a snapshot of the final frame, call
 * `update(deltaMs)` each frame and `draw(screen)` to put it on the screen image, and restart the game when `waitingForButton`
 * is true and the player presses a button.
 */
export class GameOverScreen {
    /**
     * @param {ArcadeImage} background the final frame (copied; the effect changes the copy)
     * @param {boolean} win
     * @param {number} [score] the player's score, if the game has one
     * @param {number} [bestScore] the best score so far, if the host keeps one (used only for a win)
     * @param {string} [message] overrides "YOU WIN!" / "GAME OVER"
     * @param {FastRandom} [random]
     */
    constructor({ background, win = false, score, bestScore, message, random = new FastRandom() }) {
        this.background = background.clone();
        this.win = win;
        this.random = random;
        this.elapsed = 0;
        this.effectsDone = 0;
        // The lose effect is melt. The win effect (confetti) is not ported, so a win only shows the dialog.
        this.effect = win ? undefined : melt;
        this.dialog = new GameOverDialog({ width: background.width, win, message: message ?? (win ? 'YOU WIN!' : 'GAME OVER'), score, bestScore });
    }

    get dialogVisible() { return this.elapsed >= GAME_OVER_TIMING.dialogAt; }
    /** True once the cursor shows: from then on any button restarts the game. */
    get waitingForButton() { return this.elapsed >= GAME_OVER_TIMING.cursorAt; }

    update(deltaMs) {
        const { effectRepeats, meltDelay, frameMs, cursorAt } = GAME_OVER_TIMING;
        this.elapsed += deltaMs;
        while (this.effect && this.effectsDone < effectRepeats && this.elapsed >= this.effectsDone * meltDelay) {
            this.effect(this.background, this.random);
            this.effectsDone++;
        }
        this.dialog.cursorCount = this.waitingForButton ? Math.floor((this.elapsed - cursorAt) / frameMs) % 40 : 0;
    }

    /** Draws the (melting) final frame and, once it is due, the dialog centred vertically, onto `screen`. */
    draw(screen) {
        screen.fill(0);
        screen.drawTransparentImage(this.background, 0, 0);
        if (!this.dialogVisible) return;
        this.dialog.draw(this.waitingForButton);
        screen.drawTransparentImage(this.dialog.image, 0, (screen.height - this.dialog.height) >> 1);
    }
}
