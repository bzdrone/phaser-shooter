// Boundary: this is the one place the script UI is drawn with Phaser's own primitives (Graphics for fills, Text for words)
// instead of the Arcade-derived surface in portal/ui-arcade.js. It exists because the Arcade layer has only a blocky 8 px
// bitmap font, no anti-aliased shapes and no real gradients, which the Portal UI needs. The widget model (portal/ui.js)
// is the same for both: this file only turns the model into Phaser objects. Pick it on the page with ?ui=phaser.

// Tried in order. (Assumption: the game's UI font is a clean, slightly condensed sans-serif; this is a stand-in until its look is
// known. Bahnschrift ships with Windows, the rest are fallbacks.)
export const UI_FONT = "Bahnschrift, 'Segoe UI', 'Helvetica Neue', 'Arial Narrow', Arial, sans-serif";
const BASE_DEPTH = 10; // above the world image
const DEFAULT_TEXT_SIZE = 24;
const ICON_LABELS = { CrownOutline: 'CROWN', CrownSolid: 'CROWN', QuestionMark: '?', RifleAmmo: 'AMMO', SelfHeal: '+', SpawnBeacon: 'BEACON', TEMP_PortalIcon: 'P' };
const anchors = {
    TopLeft: [0, 0], TopCenter: [0.5, 0], TopRight: [1, 0],
    CenterLeft: [0, 0.5], Center: [0.5, 0.5], CenterRight: [1, 0.5],
    BottomLeft: [0, 1], BottomCenter: [0.5, 1], BottomRight: [1, 1],
};
const hex = v => (Math.round(Math.max(0, Math.min(1, v.x)) * 255) << 16) | (Math.round(Math.max(0, Math.min(1, v.y)) * 255) << 8) | Math.round(Math.max(0, Math.min(1, v.z)) * 255);
const css = v => `#${hex(v).toString(16).padStart(6, '0')}`;

export class PhaserUIRenderer {
    /** @param {Phaser.Scene} scene */
    constructor(scene) {
        this.scene = scene;
        this.entries = new Map(); // widget -> { gfx, text }
    }

    render(ui) {
        const seen = new Set();
        ui.ordered().forEach((widget, i) => {
            seen.add(widget);
            let entry = this.entries.get(widget);
            if (!entry) {
                entry = { gfx: this.scene.add.graphics(), text: undefined };
                this.entries.set(widget, entry);
            }
            const box = ui.layout(widget);
            entry.gfx.setVisible(box.visible);
            entry.text?.setVisible(box.visible);
            if (!box.visible) return;
            const depth = BASE_DEPTH + i * 2;
            entry.gfx.setDepth(depth).clear();
            this.drawFill(entry.gfx, widget, box, ui);
            const label = this.labelOf(widget, ui);
            if (label) {
                entry.text ??= this.scene.add.text(0, 0, '', { fontFamily: UI_FONT });
                entry.text.setDepth(depth + 1).setVisible(true);
                this.drawLabel(entry, widget, box, label, ui);
                if (widget.type === 'image' && !widget.item) this.drawIconOutline(entry.gfx, widget, box);
            } else entry.text?.setVisible(false);
        });
        for (const [widget, entry] of this.entries) {
            if (seen.has(widget)) continue;
            entry.gfx.destroy(); entry.text?.destroy();
            this.entries.delete(widget);
        }
        return true;
    }

    /** What a widget says: its text, or for an image the name of the item or a short label standing in for the game's art. */
    labelOf(widget, ui) {
        if (widget.type === 'text') return { text: String(ui.messageText(widget.message)), size: widget.textSize > 0 ? widget.textSize : DEFAULT_TEXT_SIZE,
            color: widget.textColor, alpha: widget.textAlpha, anchor: widget.textAnchor };
        if (widget.type === 'image' && widget.imageType !== 'None') {
            return { text: String(widget.item ?? ICON_LABELS[widget.imageType] ?? widget.imageType), size: 20, color: widget.imageColor, alpha: widget.imageAlpha, anchor: 'Center' };
        }
        return undefined;
    }

    drawFill(gfx, widget, box, ui) {
        const fill = widget.bgFill;
        if (fill === 'None') return;
        const { x, y, z, alpha } = ui.fillOf(widget);
        const color = hex({ x, y, z });
        const { x: bx, y: by, width, height } = box;
        if (fill === 'Solid') gfx.fillStyle(color, alpha).fillRect(bx, by, width, height);
        // No real blur here either: a darkened translucent fill.
        else if (fill === 'Blur') gfx.fillStyle(hex({ x: x * 0.5, y: y * 0.5, z: z * 0.5 }), alpha * 0.75).fillRect(bx, by, width, height);
        else if (fill === 'OutlineThick' || fill === 'OutlineThin') {
            const t = fill === 'OutlineThick' ? 4 : 2;
            gfx.lineStyle(t, color, alpha).strokeRect(bx + t / 2, by + t / 2, width - t, height - t);
        } else if (fill.startsWith('Gradient')) {
            // Opaque at the named edge, clear at the opposite one (see ASSUMPTIONS.md).
            const side = fill.slice('Gradient'.length);
            const a = { Left: [alpha, 0, alpha, 0], Right: [0, alpha, 0, alpha], Top: [alpha, alpha, 0, 0], Bottom: [0, 0, alpha, alpha] }[side];
            gfx.fillGradientStyle(color, color, color, color, ...a).fillRect(bx, by, width, height);
        }
    }

    drawIconOutline(gfx, widget, box) {
        const pad = widget.padding;
        gfx.lineStyle(2, hex(widget.imageColor), widget.imageAlpha).strokeRect(box.x + pad, box.y + pad, box.width - pad * 2, box.height - pad * 2);
    }

    drawLabel(entry, widget, box, { text, size, color, alpha, anchor }, ui) {
        const a = anchors[anchor];
        if (!a) throw new Error(`Unsupported text anchor: ${anchor}`);
        const pad = widget.padding;
        const inner = { x: box.x + pad, y: box.y + pad, width: Math.max(0, box.width - pad * 2), height: Math.max(0, box.height - pad * 2) };
        const t = entry.text;
        t.setText(text).setColor(css(color)).setAlpha(alpha).setOrigin(a[0], a[1])
            .setAlign(a[0] === 0 ? 'left' : a[0] === 1 ? 'right' : 'center').setFontSize(`${size}px`);
        // A line wider than its widget is drawn smaller (not below 8 px) rather than running outside it.
        if (t.width > inner.width && inner.width > 0) t.setFontSize(`${Math.max(8, Math.floor(size * inner.width / t.width))}px`);
        t.setPosition(inner.x + a[0] * inner.width, inner.y + a[1] * inner.height);
    }

    /** The Phaser objects as text, one line per widget: where they are, depth, visibility, text and font size. For debugging. */
    dump() {
        const lines = [];
        for (const [widget, { gfx, text }] of this.entries) {
            lines.push(`${widget.name || '(unnamed)'} [${widget.type}] gfx depth ${gfx.depth}${gfx.visible ? '' : ' hidden'}`
                + (text ? ` · text "${text.text}" ${text.style.fontSize} at ${Math.round(text.x)},${Math.round(text.y)} ${Math.round(text.width)}x${Math.round(text.height)}${text.visible ? '' : ' hidden'}` : ''));
        }
        return lines.join('\n');
    }

    destroy() {
        for (const { gfx, text } of this.entries.values()) { gfx.destroy(); text?.destroy(); }
        this.entries.clear();
    }
}
