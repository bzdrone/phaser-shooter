// Selective adaptation of pxt-common-packages libs/game/camera.ts (no shake); see
// THIRD_PARTY_NOTICES.md. Offsets are clamped to the tilemap area when one is loaded.
export class Camera {
    constructor(runtime) {
        this.runtime = runtime;
        this.sprite = null;
        this.offsetX = 0;
        this.offsetY = 0;
    }
    get drawOffsetX() { return this.offsetX; }
    get drawOffsetY() { return this.offsetY; }
    follow(sprite) {
        this.sprite = sprite;
        this.update();
    }
    update() {
        const sprite = this.sprite;
        if (!sprite || sprite.destroyed) return;
        const tiles = this.runtime.tileMap;
        let x = sprite.left + (sprite.width >> 1) - (this.runtime.width >> 1);
        // Upstream centers vertically with the sprite's width; kept for square soldiers and parity.
        let y = sprite.top + (sprite.width >> 1) - (this.runtime.height >> 1);
        if (tiles.enabled) { x = tiles.offsetX(x); y = tiles.offsetY(y); }
        this.offsetX = Math.floor(x);
        this.offsetY = Math.floor(y);
    }
}
