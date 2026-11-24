// Port of Arcade Shooter's weapons.ts and shooter.createWeapon (MIT, same author).
export const WeaponKind = Object.freeze({ Pistol: 0, SMG: 1, Shotgun: 2, Knife: 3 });
const names = ['Pistol', 'SMG', 'Shotgun', 'Knife'];

export class Weapon {
    constructor(damage, interval, speed, range, color, name) {
        Object.assign(this, { damage, interval, speed, range, color, name });
    }
}

/** Range is capped by the existing 2.5-second lifetime; color 0 keeps team colors. */
export function createWeapon(damage, interval, speed, range = 200, color = 0, name = null) {
    speed = Math.max(10, Math.round(speed));
    range = Math.max(1, Math.min(speed * 2.5, Math.round(range)));
    return new Weapon(Math.max(1, Math.round(damage)), Math.max(50, Math.round(interval)), speed, range,
        Math.max(0, Math.min(15, Math.round(color))), name || 'Custom');
}

export const weapons = Object.freeze({
    Kind: WeaponKind,
    create(kind) {
        if (kind === WeaponKind.SMG) return createWeapon(34, 300, 100, 64, 7, 'SMG');
        if (kind === WeaponKind.Shotgun) return createWeapon(100, 1000, 70, 32, 4, 'Shotgun');
        if (kind === WeaponKind.Knife) return createWeapon(100, 500, 80, 12, 1, 'Knife');
        return createWeapon(34, 750, 80, 200, 0, 'Pistol');
    },
    /** The category of a weapon value, or -1 for a custom or missing weapon. */
    kindOf: weapon => weapon ? names.indexOf(weapon.name) : -1,
    name: kind => kind >= 0 && kind < names.length ? names[kind] : 'Custom',
});
