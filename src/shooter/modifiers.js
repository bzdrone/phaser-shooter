// Port of Arcade Shooter's modifiers.ts (MIT, same author): declarative experience settings.
export class Modifiers {
    maxHealth = 100;
    incomingDamagePercent = 100;
    respawnSeconds = 5;
    friendlyFire = false;
    #locked = false;

    lock() { this.#locked = true; }

    /** Set everyone's maximum health before the match starts. Later calls are ignored. */
    setMaxHealth(value) {
        if (!this.#locked && Number.isFinite(value)) this.maxHealth = Math.max(1, Math.min(500, Math.round(value)));
    }
    /** 100 is normal; 0 prevents damage. Rounded to steps of 5 percent. */
    setIncomingDamagePercent(value) {
        if (!this.#locked && Number.isFinite(value)) this.incomingDamagePercent = Math.max(0, Math.min(200, Math.round(value / 5) * 5));
    }
    setRespawnSeconds(value) {
        if (!this.#locked && Number.isFinite(value)) this.respawnSeconds = Math.max(0, Math.min(60, value));
    }
    setFriendlyFire(enabled) { if (!this.#locked) this.friendlyFire = !!enabled; }
}
