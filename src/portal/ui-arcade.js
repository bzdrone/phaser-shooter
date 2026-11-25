import { RgbaImage } from '../core/rgba-image.js';

const anchors = {
    TopLeft: [0, 0], TopCenter: [0.5, 0], TopRight: [1, 0],
    CenterLeft: [0, 0.5], Center: [0.5, 0.5], CenterRight: [1, 0.5],
    BottomLeft: [0, 1], BottomCenter: [0.5, 1], BottomRight: [1, 1],
};
const DEFAULT_TEXT_SIZE = 24;
const clamp01 =value => Math.max(0, Math.min(1, value));
const rgba = (v, alpha = 1) => [v.x * 255, v.y * 255, v.z * 255, clamp01(alpha) * 255];

// Stand-ins for the game's icons (the real art is not available): a short label inside an outlined box.
const ICON_LABELS = { CrownOutline: 'CROWN', CrownSolid: 'CROWN', QuestionMark: '?', RifleAmmo: 'AMMO', SelfHeal: '+', SpawnBeacon: 'BEACON', TEMP_PortalIcon: 'P' };

/**
 * Draws a PortalUI widget tree onto a 1920×1080 RGBA surface with the ported Arcade primitives (rectangles, the 8 pixel bitmap
 * font), the same layer the rest of the simulator's UI uses. Everything the Arcade layer cannot do is approximated and listed
 * here: `Blur` is a darkened translucent fill, images are labelled boxes, and text is the one bitmap font scaled to the size.
 */
export class ArcadeUIRenderer {
    constructor(width, height) {
        this.surface = new RgbaImage(width, height);
    }

    render(ui) {
        this.surface.clear();
        for (const widget of ui.ordered()) {
            const box = ui.layout(widget);
            if (!box.visible) continue;
            this.drawFill(widget, box, ui);
            if (widget.type === 'text') this.drawText(widget, box, ui);
            else if (widget.type === 'image') this.drawImage(widget, box);
        }
        return true;
    }

    /** The colour and alpha a widget's fill is drawn with: a button's state colour multiplies its own. */
    fillColor(widget, ui) {
        if (!widget.button) return rgba(widget.bgColor, widget.bgAlpha);
        const state = ui.buttonState(widget);
        const tint = widget.button[`${state}Color`], alpha = widget.button[`${state}Alpha`];
        return rgba({ x: widget.bgColor.x * tint.x, y: widget.bgColor.y * tint.y, z: widget.bgColor.z * tint.z }, widget.bgAlpha * alpha);
    }

    drawFill(widget, box, ui) {
        const fill = widget.bgFill;
        if (fill === 'None') return;
        const [r, g, b, a] = this.fillColor(widget, ui);
        const s = this.surface;
        const { x, y, width, height } = box;
        if (fill === 'Solid') s.fillRect(x, y, width, height, [r, g, b, a]);
        else if (fill === 'Blur') s.fillRect(x, y, width, height, [r * 0.5, g * 0.5, b * 0.5, a * 0.75]);
        else if (fill === 'OutlineThick' || fill === 'OutlineThin') {
            const t = fill === 'OutlineThick' ? 4 : 2;
            s.fillRect(x, y, width, t, [r, g, b, a]);
            s.fillRect(x, y + height - t, width, t, [r, g, b, a]);
            s.fillRect(x, y + t, t, height - 2 * t, [r, g, b, a]);
            s.fillRect(x + width - t, y + t, t, height - 2 * t, [r, g, b, a]);
        } else if (fill.startsWith('Gradient')) {
            // Opaque at the named edge, fading to clear at the opposite one. (Assumption: inferred from how Besieged uses it,
            // a panel edge that fades out away from the panel.)
            const side = fill.slice('Gradient'.length);
            const horizontal = side === 'Left' || side === 'Right';
            const length = Math.max(1, Math.round(horizontal ? width : height));
            for (let i = 0; i < length; i++) {
                const t = length === 1 ? 0 : i / (length - 1);
                const fade = side === 'Left' || side === 'Top' ? 1 - t : t;
                if (horizontal) s.fillRect(x + i, y, 1, height, [r, g, b, a * fade]);
                else s.fillRect(x, y + i, width, 1, [r, g, b, a * fade]);
            }
        }
    }

    drawText(widget, box, ui) {
        const text = ui.messageText(widget.message);
        // A size of 0 (what the script's helpers pass when they are not given one) draws at the default size. (Assumption: the
        // real game has a default size for it; 24 is a guess.)
        let size = widget.textSize > 0 ? widget.textSize : DEFAULT_TEXT_SIZE;
        const lines = String(text).split('\n');
        const a = anchors[widget.textAnchor];
        if (!a) throw new Error(`Unsupported text anchor: ${widget.textAnchor}`);
        // This font is wider than the game's, so a line that would not fit its widget is drawn smaller (down to the font's 8 px)
        // rather than cut off. (Assumption: the game's narrower font fits text the box was sized for.)
        const longest = Math.max(1, ...lines.map(line => line.length));
        const room = Math.max(0, box.width - widget.padding * 2);
        size = Math.max(Math.min(size, 8), Math.min(size, Math.floor((room / (longest * 6)) * 8)));
        this.drawLines(lines, box, widget.padding, a, size, size / 8, rgba(widget.textColor, widget.textAlpha));
    }

    drawLines(lines, box, padding, a, lineHeight, scale, color) {
        const inner = { x: box.x + padding, y: box.y + padding, width: Math.max(0, box.width - padding * 2), height: Math.max(0, box.height - padding * 2) };
        const top = inner.y + (inner.height - lines.length * lineHeight) * a[1];
        lines.forEach((line, i) => this.surface.print(line, inner.x + (inner.width - line.length * 6 * scale) * a[0], top + i * lineHeight, color, scale, inner));
    }

    drawImage(widget, box) {
        if (widget.imageType === 'None') return;
        const color = rgba(widget.imageColor, widget.imageAlpha);
        // A weapon or gadget picture is fitted inside its box (a tenth of the box on each side), so it does not sit on the edge
        // of the button behind it.
        const pad = widget.padding + (widget.item ? Math.round(Math.min(box.width, box.height) / 10) : 0);
        const inner = { x: box.x + pad, y: box.y + pad, width: Math.max(0, box.width - pad * 2), height: Math.max(0, box.height - pad * 2) };
        const s = this.surface;
        // Icons get an outline; a weapon or gadget picture is just its label, since it fills the whole button and an outline would
        // run through the item's name and price.
        if (!widget.item) {
            s.fillRect(inner.x, inner.y, inner.width, 2, color);
            s.fillRect(inner.x, inner.y + inner.height - 2, inner.width, 2, color);
            s.fillRect(inner.x, inner.y, 2, inner.height, color);
            s.fillRect(inner.x + inner.width - 2, inner.y, 2, inner.height, color);
        }
        const label = widget.item ?? ICON_LABELS[widget.imageType] ?? widget.imageType;
        // As large as fits the box (up to 24), so a long item name is not cut off.
        const fits = (inner.width - 8) / (Math.max(1, String(label).length) * 6) * 8;
        const size = Math.max(8, Math.min(24, Math.round(inner.height / 6), Math.floor(fits)));
        this.drawLines([String(label)], inner, 4, anchors.Center, size, size / 8, color);
    }
}
