import { ArcadeUIRenderer } from './ui-arcade.js';

const anchors = {
    TopLeft: [0, 0], TopCenter: [0.5, 0], TopRight: [1, 0],
    CenterLeft: [0, 0.5], Center: [0.5, 0.5], CenterRight: [1, 0.5],
    BottomLeft: [0, 1], BottomCenter: [0.5, 1], BottomRight: [1, 1],
};
const names = list => Object.freeze(Object.fromEntries(list.map(name => [name, name])));
export const UIAnchor = names(Object.keys(anchors));
export const UIBgFill = names(['None', 'Solid', 'Blur', 'GradientBottom', 'GradientLeft', 'GradientRight', 'GradientTop', 'OutlineThick', 'OutlineThin']);
export const UIImageType = names(['None', 'CrownOutline', 'CrownSolid', 'QuestionMark', 'RifleAmmo', 'SelfHeal', 'SpawnBeacon', 'TEMP_PortalIcon']);
export const UIButtonEvent = names(['ButtonDown', 'ButtonUp', 'FocusIn', 'FocusOut', 'HoverIn', 'HoverOut']);
export const UIDepth = Object.freeze({ BelowGameUI: 0, AboveGameUI: 1 });
const vector = (x = 0, y = 0, z = 0) => ({ x, y, z });

// Arguments of the long forms of the Add* calls, after the four every form starts with (name, position, size, anchor).
const COMMON = ['parent', 'visible', 'padding', 'bgColor', 'bgAlpha', 'bgFill'];
const EXTRA = {
    text: ['message', 'textSize', 'textColor', 'textAlpha', 'textAnchor'],
    container: [],
    image: ['imageType', 'imageColor', 'imageAlpha'],
    button: ['buttonEnabled', 'baseColor', 'baseAlpha', 'disabledColor', 'disabledAlpha', 'pressedColor', 'pressedAlpha',
        'hoverColor', 'hoverAlpha', 'focusedColor', 'focusedAlpha'],
};
const isReceiver = value => value !== null && typeof value === 'object' && (value.type === 'Team' || value.ai !== undefined);
const isDepth = value => typeof value === 'number' || value === 'AboveGameUI' || value === 'BelowGameUI';

/**
 * The Portal UI widget tree: widgets, anchored layout, who can see which widget, buttons with their events, and input mode.
 * It does not draw: a renderer (by default the Arcade-style one in ui-arcade.js) draws the model. A second renderer can be
 * plugged in with the `renderer` option: it needs `render(ui)` returning whether pixels changed, and optionally `surface`.
 */
export class PortalUI {
    constructor({ width = 1920, height = 1080, messageText = String, receiver = () => true, viewer = () => '', lenient = false,
        warn = () => {}, renderer } = {}) {
        this.renderer = renderer ?? new ArcadeUIRenderer(width, height);
        this.messageText = messageText;
        // `receiver(target)`: whether a widget made for a player or team is shown to the person looking at this UI.
        this.receiver = receiver;
        // `viewer()`: a key that changes when who is looking changes (their team, say), so the UI redraws.
        this.viewer = viewer;
        this.viewerKey = undefined;
        this.root = { name: '$root', type: 'root', position: vector(), size: vector(width, height), visible: true };
        this.widgets = [];
        this.dirty = true;
        this.inputMode = false; // `mod.EnableUIInputMode`: the pointer is free to use buttons
        this.hovered = undefined;
        this.pressed = undefined;
        this.onButtonEvent = undefined; // (widget, eventName) => void, set by the host that runs the script
        this.api = this.createApi({ lenient, warn });
    }

    get surface() { return this.renderer.surface; }

    createApi({ lenient, warn }) {
        const api = {
            UIAnchor, UIBgFill, UIDepth, UIImageType, UIButtonEvent, CreateVector: vector, GetUIRoot: () => this.root,
            AddUIText: (...args) => this.add('text', args),
            AddUIContainer: (...args) => this.add('container', args),
            AddUIButton: (...args) => this.add('button', args),
            AddUIImage: (...args) => this.add('image', args),
            AddUIWeaponImage: (...args) => this.addItemImage('Weapon', args),
            AddUIGadgetImage: (...args) => this.addItemImage('Gadget', args),
            FindUIWidgetWithName: (name, parent = this.root) => {
                const widget = this.widgets.find(w => w.name === name && this.descends(w, parent));
                if (widget) return widget;
                // Lenient lookups (the simulated match) return a detached widget that nothing draws, so a rule that updates its UI
                // before the UI is created does nothing instead of failing. (Assumption: the real game tolerates this.)
                if (!lenient) throw new Error(`UI widget not found: ${name}`);
                warn(`mod.FindUIWidgetWithName: no widget named ${name}; using a detached one`);
                return { name, type: 'missing', parent: undefined, detached: true };
            },
            GetUIWidgetName: widget => widget.name,
            GetUIWidgetParent: widget => widget.parent,
            DeleteUIWidget: widget => {
                this.widgets = this.widgets.filter(w => w !== widget && !this.descends(w, widget));
                if (this.hovered && !this.widgets.includes(this.hovered)) this.hovered = undefined;
                if (this.pressed && !this.widgets.includes(this.pressed)) this.pressed = undefined;
                this.dirty = true;
            },
            DeleteAllUIWidgets: () => { this.widgets = []; this.hovered = this.pressed = undefined; this.dirty = true; },
            SetUIWidgetParent: (widget, parent) => {
                if (widget === parent || this.descends(parent, widget)) throw new Error('UI parent cycle');
                widget.parent = parent; this.dirty = true;
            },
            EnableUIInputMode: (enabled, target) => {
                // Without a receiver it applies to everyone, so to the person looking at this UI too.
                if (target === undefined || this.receiver(target)) { this.inputMode = Boolean(enabled); this.dirty = true; }
                if (!this.inputMode) this.hovered = this.pressed = undefined;
            },
            // Which button events a button sends. (Assumption: ButtonUp, the click, is on by default; the others, such as focus,
            // are opt in: the SDK's own mods enable FocusIn and FocusOut by hand, and Besieged buys on any event it gets.)
            EnableUIButtonEvent: (widget, event, enabled) => {
                if (!widget.button) return;
                if (enabled) widget.button.events.add(event); else widget.button.events.delete(event);
            },
            SetUIButtonEnabled: (widget, enabled) => { if (widget.button) { widget.button.enabled = Boolean(enabled); this.dirty = true; } },
        };
        const setters = { SetUITextLabel: 'message', SetUITextSize: 'textSize', SetUITextAnchor: 'textAnchor',
            SetUITextColor: 'textColor', SetUITextAlpha: 'textAlpha', SetUIWidgetVisible: 'visible',
            SetUIWidgetPosition: 'position', SetUIWidgetSize: 'size', SetUIWidgetAnchor: 'anchor',
            SetUIWidgetPadding: 'padding', SetUIWidgetBgColor: 'bgColor', SetUIWidgetBgAlpha: 'bgAlpha',
            SetUIWidgetBgFill: 'bgFill', SetUIWidgetDepth: 'depth', SetUIWidgetName: 'name',
            SetUIImageType: 'imageType', SetUIImageColor: 'imageColor', SetUIImageAlpha: 'imageAlpha' };
        for (const [name, property] of Object.entries(setters)) api[name] = (widget, value) => {
            widget[property] = value; this.dirty = true;
        };
        // Button colours: `Base`, `Disabled`, `Pressed`, `Hover` and `Focused`, each a colour and an alpha.
        for (const state of ['Base', 'Disabled', 'Pressed', 'Hover', 'Focused']) {
            api[`SetUIButton${state}Color`] = (widget, value) => { if (widget.button) { widget.button[`${state.toLowerCase()}Color`] = value; this.dirty = true; } };
            api[`SetUIButton${state}Alpha`] = (widget, value) => { if (widget.button) { widget.button[`${state.toLowerCase()}Alpha`] = value; this.dirty = true; } };
        }
        return api;
    }

    descends(widget, parent) {
        for (let p = widget.parent; p; p = p.parent) if (p === parent) return true;
        return false;
    }

    newWidget(type, [name, position, size, anchor]) {
        return { name, type, position, size, anchor, parent: this.root, visible: true, padding: 0,
            bgColor: vector(), bgAlpha: 0, bgFill: UIBgFill.None, message: '', textSize: 24,
            textColor: vector(1, 1, 1), textAlpha: 1, textAnchor: UIAnchor.Center, depth: 0,
            imageType: UIImageType.None, imageColor: vector(1, 1, 1), imageAlpha: 1 };
    }

    /** Adds the widget unless its name is taken among the children of its parent (a script names each player's container). */
    insert(widget) {
        // Names are unique among the children of one parent: a script gives every player's container its own name and then
        // creates identically named children inside each. (Inferred from the Rush template.)
        if (this.widgets.some(w => w.name === widget.name && w.parent === widget.parent)) throw new Error(`Duplicate UI widget: ${widget.name}`);
        this.widgets.push(widget); this.dirty = true;
    }

    /** Fills in the widget from the rest of a call: the long form (parent, visibility, ... then the type's own), then a depth and/or a receiver. */
    add(type, args) {
        const widget = this.newWidget(type, args);
        const rest = args.slice(4);
        const keys = [...COMMON, ...EXTRA[type]];
        const shortForm = rest.length < COMMON.length;
        if (shortForm) {
            // (name, position, size, anchor[, message or imageType][, receiver])
            let at = 0;
            if (type === 'text') widget.message = rest[at++];
            else if (type === 'image') widget.imageType = rest[at++];
            if (rest[at] !== undefined) widget.target = rest[at];
        } else {
            keys.forEach((key, i) => { if (rest[i] !== undefined) widget[key] = rest[i]; });
            for (const value of rest.slice(keys.length)) {
                if (value === undefined) continue;
                if (isDepth(value) && !isReceiver(value)) widget.depth = typeof value === 'number' ? value : UIDepth[value];
                else widget.target = value;
            }
        }
        if (type === 'button') this.makeButton(widget);
        this.insert(widget);
    }

    makeButton(widget) {
        // Colours and alphas multiply the widget's own colour and alpha in each state. (Assumption: the SDK says nothing; this
        // keeps a button's own colour while the default colours darken it at rest, on press and when disabled.)
        widget.button = { enabled: widget.buttonEnabled !== false, events: new Set([UIButtonEvent.ButtonUp]),
            baseColor: widget.baseColor ?? vector(0.7, 0.7, 0.7), baseAlpha: widget.baseAlpha ?? 1,
            disabledColor: widget.disabledColor ?? vector(0.2, 0.2, 0.2), disabledAlpha: widget.disabledAlpha ?? 0.5,
            pressedColor: widget.pressedColor ?? vector(0.25, 0.25, 0.25), pressedAlpha: widget.pressedAlpha ?? 1,
            hoverColor: widget.hoverColor ?? vector(1, 1, 1), hoverAlpha: widget.hoverAlpha ?? 1,
            focusedColor: widget.focusedColor ?? vector(1, 1, 1), focusedAlpha: widget.focusedAlpha ?? 1 };
    }

    /** `AddUIWeaponImage` and `AddUIGadgetImage`: (name, position, size, anchor, item, parent[, weapon package][, receiver]). */
    addItemImage(kind, [name, position, size, anchor, item, parent, ...rest]) {
        const widget = this.newWidget('image', [name, position, size, anchor]);
        widget.imageType = kind;
        widget.item = item;
        if (parent && typeof parent === 'object' && !isReceiver(parent)) widget.parent = parent;
        else if (isReceiver(parent)) widget.target = parent;
        for (const value of rest) {
            if (value === undefined) continue;
            if (isReceiver(value)) widget.target = value;
            else widget.package = value;
        }
        this.insert(widget);
    }

    /** Whether a widget and every ancestor is visible to the viewer, and where it is: { x, y, width, height, visible }. */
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

    /** Widgets in drawing order (later is on top). */
    ordered() { return [...this.widgets].sort((a, b) => a.depth - b.depth); }

    /** The visual state of a button: `disabled`, `pressed`, `hover` or `base`. */
    buttonState(widget) {
        if (!widget.button.enabled) return 'disabled';
        if (this.pressed === widget) return 'pressed';
        if (this.hovered === widget) return 'hover';
        return 'base';
    }

    /** The colour (x, y, z in 0..1) and alpha a widget's fill is drawn with: a button's state colour and alpha multiply its own. */
    fillOf(widget) {
        const { bgColor, bgAlpha } = widget;
        if (!widget.button) return { x: bgColor.x, y: bgColor.y, z: bgColor.z, alpha: bgAlpha };
        const state = this.buttonState(widget);
        const tint = widget.button[`${state}Color`];
        return { x: bgColor.x * tint.x, y: bgColor.y * tint.y, z: bgColor.z * tint.z, alpha: bgAlpha * widget.button[`${state}Alpha`] };
    }

    render() {
        const key = this.viewer();
        if (key !== this.viewerKey) { this.viewerKey = key; this.dirty = true; }
        if (!this.dirty) return false;
        const changed = this.renderer.render(this);
        this.dirty = false;
        return changed ?? true;
    }

    // Pointer: positions are in UI units (1920×1080 by default; see fromDisplay). Buttons only work in input mode.

    /** The topmost visible, enabled button under the point. (Assumption: only buttons take clicks; images and text over a button let them through.) */
    hit(x, y) {
        const widgets = this.ordered();
        for (let i = widgets.length - 1; i >= 0; i--) {
            const widget = widgets[i];
            if (!widget.button?.enabled) continue;
            const box = this.layout(widget);
            if (box.visible && x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height) return widget;
        }
        return undefined;
    }

    emit(widget, event) {
        if (widget?.button?.events.has(event)) this.onButtonEvent?.(widget, event);
    }

    pointerMove(x, y) {
        if (!this.inputMode) return;
        const over = this.hit(x, y);
        if (over === this.hovered) return;
        const before = this.hovered;
        this.hovered = over;
        this.dirty = true;
        this.emit(before, UIButtonEvent.HoverOut);
        this.emit(over, UIButtonEvent.HoverIn);
    }

    pointerDown(x, y) {
        if (!this.inputMode) return;
        this.pointerMove(x, y);
        const widget = this.hit(x, y);
        if (!widget) return;
        this.pressed = widget; this.dirty = true;
        this.emit(widget, UIButtonEvent.ButtonDown);
    }

    pointerUp(x, y) {
        const widget = this.pressed;
        if (!widget) return;
        this.pressed = undefined; this.dirty = true;
        if (this.inputMode && this.hit(x, y) === widget) this.emit(widget, UIButtonEvent.ButtonUp);
    }

    /** Clicks a widget by name (down and up), for tests and scripts that drive the UI without a pointer. Returns whether it was a usable button. */
    click(name, parent) {
        const widget = this.widgets.find(w => w.name === name && (!parent || this.descends(w, parent)));
        if (!widget?.button?.enabled || !this.layout(widget).visible || !this.inputMode) return false;
        this.emit(widget, UIButtonEvent.ButtonDown);
        this.emit(widget, UIButtonEvent.ButtonUp);
        return true;
    }

    fromDisplay(x, y, bounds) {
        const scale = Math.min(bounds.width / this.root.size.x, bounds.height / this.root.size.y);
        return { x: (x - bounds.x - (bounds.width - this.root.size.x * scale) / 2) / scale,
            y: (y - bounds.y - (bounds.height - this.root.size.y * scale) / 2) / scale };
    }

    /**
     * The widget tree as text, for debugging how the UI looks: one line per widget, children indented, with where it is drawn
     * (in UI units), its fill, text, button state, and who can see it. Widgets that are not shown are marked `hidden`.
     */
    dump() {
        const lines = [`$root ${this.root.size.x}x${this.root.size.y}${this.inputMode ? ' (input mode)' : ''}`];
        const walk = (parent, depth) => {
            for (const widget of this.widgets.filter(w => w.parent === parent)) {
                const box = this.layout(widget);
                const parts = [`${'  '.repeat(depth)}${widget.name || '(unnamed)'} [${widget.type}${widget.imageType !== UIImageType.None && widget.type === 'image' ? ` ${widget.imageType}${widget.item ? ` ${widget.item}` : ''}` : ''}]`,
                    `${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)}`];
                if (!box.visible) parts.push(widget.visible ? 'hidden (parent or receiver)' : 'hidden');
                if (widget.bgFill !== UIBgFill.None) parts.push(`${widget.bgFill} ${widget.bgColor.x},${widget.bgColor.y},${widget.bgColor.z} a${widget.bgAlpha}`);
                if (widget.type === 'text') parts.push(`"${this.messageText(widget.message)}" size ${widget.textSize}`);
                if (widget.button) parts.push(`button ${this.buttonState(widget)}`);
                if (widget.target) parts.push(`for ${widget.target.type === 'Team' ? `team ${widget.target.id}` : `player ${widget.target.id ?? '?'}`}`);
                if (widget.depth) parts.push(`depth ${widget.depth}`);
                lines.push(parts.join(' · '));
                walk(widget, depth + 1);
            }
        };
        walk(this.root, 1);
        return lines.join('\n');
    }
}
