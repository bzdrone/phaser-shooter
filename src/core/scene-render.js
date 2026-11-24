// Draws the Arcade scene (background, tilemap, sprites, renderables) into an indexed
// ArcadeImage "screen", adapted from the scene draw order in pxt-common-packages
// libs/game/scene.ts and TileMap.draw in libs/game/tilemap.ts. See THIRD_PARTY_NOTICES.md.
import { ArcadeImage } from './image.js';
import { SpriteFlag } from './runtime.js';

export class SceneRenderer {
    /** @param {import('./runtime.js').ArcadeRuntime} runtime @param {ArcadeImage[]} tileset */
    constructor(runtime, tileset = []) {
        this.runtime = runtime;
        this.tileset = tileset;
        this.screen = new ArcadeImage(runtime.width, runtime.height);
    }

    render() {
        const { runtime, screen } = this;
        const camera = runtime.camera;
        screen.fill(runtime.backgroundColor);
        this.#tiles(camera);
        const sprites = runtime.snapshot()
            .filter(sprite => !sprite.isFlagSet(SpriteFlag.Invisible))
            .sort((a, b) => a.z - b.z || a.id - b.id);
        for (const sprite of sprites) {
            screen.drawTransparentImage(sprite.image, Math.floor(sprite.left - camera.drawOffsetX), Math.floor(sprite.top - camera.drawOffsetY));
        }
        for (const { draw } of runtime.renderables) draw(screen, camera);
        return screen;
    }

    #tiles(camera) {
        const tiles = this.runtime.tileMap;
        if (!tiles.enabled) return;
        const { scale, map } = tiles, size = 1 << scale;
        const offsetX = camera.drawOffsetX & (size - 1), offsetY = camera.drawOffsetY & (size - 1);
        const x0 = Math.max(0, camera.drawOffsetX >> scale);
        const xn = Math.min(map.width - 1, (camera.drawOffsetX + this.screen.width) >> scale);
        const y0 = Math.max(0, camera.drawOffsetY >> scale);
        const yn = Math.min(map.height - 1, (camera.drawOffsetY + this.screen.height) >> scale);
        for (let x = x0; x <= xn; x++) for (let y = y0; y <= yn; y++) {
            const image = this.tileset[map.getTile(x, y)];
            if (image) this.screen.drawTransparentImage(image, ((x - x0) << scale) - offsetX, ((y - y0) << scale) - offsetY);
        }
    }
}
