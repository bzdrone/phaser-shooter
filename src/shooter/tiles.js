// Locally drawn 16x16 placeholder tiles in the default Arcade palette. These are NOT the
// Arcade Shooter project's tile art; they only make the shared tile indices readable.
import { ArcadeImage } from '../core/image.js';

function tile(base, draw) {
    const image = new ArcadeImage(16, 16);
    image.fill(base);
    draw?.(image);
    return image;
}

/** Index order matches TILE in maps.js: transparent, floor, wall, cover, lane, blue spawn, red spawn. */
export function createTileset() {
    return [
        new ArcadeImage(16, 16),
        tile(12, image => { for (const [x, y] of [[3, 4], [11, 9], [7, 13], [13, 2]]) image.setPixel(x, y, 11); }),
        tile(11, image => {
            image.fillRect(0, 0, 16, 2, 13);
            image.fillRect(0, 14, 16, 2, 12);
            image.fillRect(7, 2, 1, 12, 12);
        }),
        tile(12, image => {
            image.fillRect(1, 1, 14, 14, 14);
            image.fillRect(1, 1, 14, 2, 4);
            image.fillRect(1, 13, 14, 2, 15);
            image.fillRect(7, 3, 2, 10, 15);
        }),
        tile(12, image => { for (let x = 1; x < 16; x += 4) image.fillRect(x, 7, 2, 2, 11); }),
        tile(12, image => { image.fillRect(2, 2, 12, 12, 8); image.fillRect(4, 4, 8, 8, 12); }),
        tile(12, image => { image.fillRect(2, 2, 12, 12, 2); image.fillRect(4, 4, 8, 8, 12); }),
    ];
}
