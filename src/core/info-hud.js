// The score and countdown that MakeCode Arcade draws on the game screen, adapted from libs/game/info.ts (drawScore, drawTimer
// and the default HUD colours) and libs/screen/text.ts (font5). Microsoft MIT notice: see THIRD_PARTY_NOTICES.md.
//
// Single player only, in colour mode: the score sits in the top-right corner and the countdown at the top centre, both in a
// white box with a pink border and pink text. The countdown shows seconds and hundredths (hundredths in the small font) under a
// minute, minutes and seconds beyond, and under ten seconds it flashes by swapping its colours on odd seconds. Lives,
// multiplayer banners and the high-score handling are not ported.
import { font5 } from './font5.js';
import { font8 } from './font8.js';

/** The default HUD colours (palette indices), as in `InfoState`. */
export const HUD_COLORS = Object.freeze({ background: 1, border: 3, font: 3 });

const formatDecimal = value => {
    const whole = Math.trunc(value);
    return whole < 10 ? `0${whole}` : String(whole);
};

/** Draws the score box (top right), as `drawScore`. */
export function drawScore(image, score, colors = HUD_COLORS) {
    const value = Math.trunc(score);
    const font = value >= 1000000 ? font5 : font8;
    const offsetY = value >= 1000000 ? 2 : 1;
    const text = String(value);
    const width = text.length * font.charWidth;
    image.fillRect(image.width - width - 2, 0, image.width, font8.charHeight + 3, colors.border);
    image.fillRect(image.width - width - 1, 0, image.width, font8.charHeight + 2, colors.background);
    image.print(text, image.width - width, offsetY, colors.font, 1, font);
}

/** Draws the countdown box (top centre) for `millis` remaining, as `drawTimer`. */
export function drawTimer(image, millis, colors = HUD_COLORS) {
    const remaining = Math.max(0, Math.trunc(millis));
    const seconds = Math.trunc(remaining / 1000);
    const width = font8.charWidth * 5 - 2;
    const left = (image.width >> 1) - (width >> 1) + 1;
    let ink = colors.font, paper = colors.background;
    if (seconds < 10 && (seconds & 1)) [ink, paper] = [paper, ink];

    image.fillRect(left - 3, 0, width + 6, font8.charHeight + 3, colors.border);
    image.fillRect(left - 2, 0, width + 4, font8.charHeight + 2, paper);
    if (seconds < 60) {
        const hundredths = Math.trunc((remaining % 1000) / 10);
        image.print(`${formatDecimal(seconds)}.`, left, 1, ink, 1, font8);
        image.print(formatDecimal(hundredths), left + 3 * font8.charWidth, 3, ink, 1, font5);
    } else {
        image.print(`${formatDecimal(Math.trunc(seconds / 60))}:${formatDecimal(seconds % 60)}`, left, 1, ink, 1, font8);
    }
}

/**
 * Draws what MakeCode's HUD would: the score once one has been set, and the countdown while one is running.
 * @param {ArcadeImage} image the screen-sized layer to draw on (indexed colour, 0 transparent)
 * @param {ArcadeInfo} info the runtime's info (score and countdown)
 */
export function drawInfoHud(image, info, colors = HUD_COLORS) {
    if (info.hasScore) drawScore(image, info.score(), colors);
    if (info.countdownActive) drawTimer(image, info.countdown() * 1000, colors);
}
