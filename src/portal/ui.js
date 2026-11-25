import { RgbaImage } from '../core/rgba-image.js';

const anchors = {
    TopLeft: [0, 0], TopCenter: [0.5, 0], TopRight: [1, 0],
    CenterLeft: [0, 0.5], Center: [0.5, 0.5], CenterRight: [1, 0.5],
    BottomLeft: [0, 1], BottomCenter: [0.5, 1], BottomRight: [1, 1],
};
export const UIAnchor = Object.freeze(Object.fromEntries(Object.keys(anchors).map(name => [name, name])));
export const UIBgFill = Object.freeze({ None: 'None', Solid: 'Solid', Blur: 'Blur' });
export const UIDepth = Object.freeze({ BelowGameUI: 0, AboveGameUI: 1 });
const vector = (x = 0, y = 0, z = 0) => ({ x, y, z });
const rgb = (v, alpha = 1) => [v.x * 255, v.y * 255, v.z * 255, Math.max(0, Math.min(1, alpha)) * 255];

export class PortalUI {
    constructor({ width = 1920, height = 1080, messageText = String, receiver = () => true, lenient = false, warn = () => {} } = {}) {
        this.surface = new RgbaImage(width, height);
        this.messageText = messageText;
        this.receiver = receiver;
        this.root = { name: '$root', position: vector(), size: vector(width, height), visible: true };
        this.widgets = [];
        this.dirty = true;
        this.api = {
            UIAnchor, UIBgFill, UIDepth, CreateVector: vector, GetUIRoot: () => this.root,
            AddUIText: (...args) => this.add('text', args),
            AddUIContainer: (...args) => this.add('container', args),
            FindUIWidgetWithName: (name, parent = this.root) => {
                const widget = this.widgets.find(w => w.name === name && this.descends(w, parent));
                if (widget) return widget;
                // Lenient lookups (the simulated match) return a detached widget that nothing draws, so a rule that updates its UI
                // before the UI is created does nothing instead of failing. (Assumption: the real game tolerates this.)
                if (!lenient) throw new Error(`UI widget not found: ${name}`);
                warn(`mod.FindUIWidgetWithName: no widget named ${name}; using a detached one`);
                return { name, type: 'missing', parent: undefined, detached: true };
            },
            DeleteUIWidget: widget => {
                this.widgets = this.widgets.filter(w => w !== widget && !this.descends(w, widget));
                this.dirty = true;
            },
            SetUIWidgetParent: (widget, parent) => {
                if (widget === parent || this.descends(parent, widget)) throw new Error('UI parent cycle');
                widget.parent = parent; this.dirty = true;
            },
        };
        const setters = { SetUITextLabel: 'message', SetUITextSize: 'textSize', SetUITextAnchor: 'textAnchor',
            SetUITextColor: 'textColor', SetUITextAlpha: 'textAlpha', SetUIWidgetVisible: 'visible',
            SetUIWidgetPosition: 'position', SetUIWidgetSize: 'size', SetUIWidgetAnchor: 'anchor',
            SetUIWidgetPadding: 'padding', SetUIWidgetBgColor: 'bgColor', SetUIWidgetBgAlpha: 'bgAlpha',
            SetUIWidgetBgFill: 'bgFill', SetUIWidgetDepth: 'depth', SetUIWidgetName: 'name' };
        for (const [name, property] of Object.entries(setters)) this.api[name] = (widget, value) => {
            widget[property] = value; this.dirty = true;
        };
    }
    descends(widget, parent) {
        for (let p = widget.parent; p; p = p.parent) if (p === parent) return true;
        return false;
    }
    add(type, args) {
        const [name, position, size, anchor] = args;
        const widget = { name, type, position, size, anchor, parent: this.root, visible: true, padding: 0,
            bgColor: vector(), bgAlpha: 0, bgFill: UIBgFill.None, message: '', textSize: 24,
            textColor: vector(1, 1, 1), textAlpha: 1, textAnchor: UIAnchor.Center, depth: 0 };
        if (type === 'text' && args.length <= 6) {
            widget.message = args[4];
            widget.target = args[5];
        } else if (type === 'container' && args.length === 5) widget.target = args[4];
        else if (args.length > 4) {
            const keys = ['parent', 'visible', 'padding', 'bgColor', 'bgAlpha', 'bgFill',
                ...(type === 'text' ? ['message', 'textSize', 'textColor', 'textAlpha', 'textAnchor'] : [])];
            keys.forEach((key, i) => { if (args[i + 4] !== undefined) widget[key] = args[i + 4]; });
            const tail = args.slice(4 + keys.length);
            for (const value of tail) {
                if (typeof value === 'number') widget.depth = value;
                else widget.target = value;
            }
        }
        // Names are unique among the children of one parent: a script gives every player's container its own name and then
        // creates identically named children inside each. (Inferred from the Rush template.)
        if (this.widgets.some(w => w.name === name && w.parent === widget.parent)) throw new Error(`Duplicate UI widget: ${name}`);
        this.widgets.push(widget); this.dirty = true;
    }
    layout(widget) {
        if (widget === this.root) return { x: 0, y: 0, width: widget.size.x, height: widget.size.y, visible: true };
        const parent = this.layout(widget.parent);
        const a = anchors[widget.anchor];
        if (!a) throw new Error(`Unsupported UI anchor: ${widget.anchor}`);
        return {
            x: parent.x + a[0] * (parent.width - widget.size.x) + (a[0] === 1 ? -widget.position.x : widget.position.x),
            y: parent.y + a[1] * (parent.height - widget.size.y) + (a[1] === 1 ? -widget.position.y : widget.position.y),
            width: widget.size.x, height: widget.size.y,
            visible: parent.visible && widget.visible && (!widget.target || this.receiver(widget.target)),
        };
    }
    render() {
        if (!this.dirty) return false;
        this.surface.clear();
        for (const widget of [...this.widgets].sort((a, b) => a.depth - b.depth)) {
            const box = this.layout(widget);
            if (!box.visible) continue;
            if (widget.bgFill !== UIBgFill.None) this.surface.fillRect(box.x, box.y, box.width, box.height, rgb(widget.bgColor, widget.bgAlpha));
            if (widget.type !== 'text') continue;
            const text = this.messageText(widget.message);
            const scale = Math.max(1, widget.textSize) / 8;
            const lines = String(text).split('\n');
            const a = anchors[widget.textAnchor];
            if (!a) throw new Error(`Unsupported text anchor: ${widget.textAnchor}`);
            const inner = { x: box.x + widget.padding, y: box.y + widget.padding,
                width: Math.max(0, box.width - widget.padding * 2), height: Math.max(0, box.height - widget.padding * 2) };
            const top = inner.y + (inner.height - lines.length * widget.textSize) * a[1];
            lines.forEach((line, i) => this.surface.print(line,
                inner.x + (inner.width - line.length * 6 * scale) * a[0], top + i * widget.textSize,
                rgb(widget.textColor, widget.textAlpha), scale, inner));
        }
        this.dirty = false;
        return true;
    }
    fromDisplay(x, y, bounds) {
        const scale = Math.min(bounds.width / this.root.size.x, bounds.height / this.root.size.y);
        return { x: (x - bounds.x - (bounds.width - this.root.size.x * scale) / 2) / scale,
            y: (y - bounds.y - (bounds.height - this.root.size.y * scale) / 2) / scale };
    }
}
