// Selective adaptation of Arcade controller movement; see THIRD_PARTY_NOTICES.md.
export class ArcadeController {
    #bindings = new Map();
    #buttons = { left: false, right: false, up: false, down: false, a: false, b: false };

    setButtons(buttons) {
        for (const key of Object.keys(this.#buttons)) this.#buttons[key] = !!buttons[key];
    }

    /** Whether a button (left, right, up, down, a, b) is currently held. */
    isPressed(button) { return !!this.#buttons[button]; }

    moveSprite(sprite, vx = 100, vy = 100) {
        const previous = this.#bindings.get(sprite);
        if (previous?.vx && !vx) sprite.vx = 0;
        if (previous?.vy && !vy) sprite.vy = 0;
        this.#bindings.set(sprite, { vx, vy });
    }

    update() {
        for (const [sprite, speed] of this.#bindings) {
            if (sprite.destroyed) {
                this.#bindings.delete(sprite);
                continue;
            }
            if (speed.vx) sprite.vx = (Number(this.#buttons.right) - Number(this.#buttons.left)) * speed.vx;
            if (speed.vy) sprite.vy = (Number(this.#buttons.down) - Number(this.#buttons.up)) * speed.vy;
        }
    }
}
