// Presentation only: no Phaser text, layout, widgets, or drawing primitives.
let nextTexture = 0;
export class SurfaceRenderer {
    constructor(scene, surface) {
        this.surface = surface;
        this.key = `arcade-surface-${nextTexture++}`;
        this.texture = scene.textures.createCanvas(this.key, surface.width, surface.height);
        this.context = this.texture.getContext();
        this.pixels = this.context.createImageData(surface.width, surface.height);
        this.image = scene.add.image(0, 0, this.key).setOrigin(0);
        this.textures = scene.textures;
    }
    upload() {
        this.pixels.data.set(this.surface.data);
        this.context.putImageData(this.pixels, 0, 0);
        this.texture.refresh();
    }
    destroy() { this.image.destroy(); this.textures.remove(this.key); }
}
