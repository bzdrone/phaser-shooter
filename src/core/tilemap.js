// Selective adaptation of MakeCode Arcade tilemaps; see THIRD_PARTY_NOTICES.md.
// Adapted from pxt-common-packages libs/game/tilemap.ts: tile data layout (u16 width,
// u16 height, one byte per tile), the wall layer, outside-map-is-obstacle, tile lookup
// by type in column-major order, location centers, and camera-offset clamping.
// Positions are JavaScript numbers, not Fx8 fixed point.

export const TileScale = Object.freeze({ Four: 2, Eight: 3, Sixteen: 4, ThirtyTwo: 5 });
const PREFIX = 4;

export class TileLocation {
    constructor(column, row, scale) {
        this.column = column;
        this.row = row;
        this.scale = scale;
    }
    get x() { return (this.column << this.scale) + (1 << (this.scale - 1)); }
    get y() { return (this.row << this.scale) + (1 << (this.scale - 1)); }
    get left() { return this.column << this.scale; }
    get top() { return this.row << this.scale; }
}

export class TileMapData {
    /**
     * @param {Uint8Array} data PXT tilemap bytes: u16 LE width, u16 LE height, then tiles.
     * @param {string[]} wallRows equal-width rows; any character other than '.' marks a wall.
     * @param {number[]} tileset images are supplied separately; only the count is validated here.
     */
    constructor(data, wallRows, scale = TileScale.Sixteen) {
        this.width = data[0] | (data[1] << 8);
        this.height = data[2] | (data[3] << 8);
        if (!this.width || !this.height || data.length !== PREFIX + this.width * this.height) {
            throw new RangeError('Tilemap data does not match its declared size');
        }
        if (wallRows.length !== this.height || wallRows.some(row => row.length !== this.width)) {
            throw new RangeError('Wall layer does not match the tilemap size');
        }
        this.data = Uint8Array.from(data);
        this.walls = wallRows.map(row => [...row].map(cell => cell !== '.'));
        this.scale = scale;
    }

    static fromHex(hex, wallRows, scale) {
        if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) throw new TypeError('Expected hexadecimal tilemap data');
        const bytes = Uint8Array.from(hex.match(/../g), pair => parseInt(pair, 16));
        return new TileMapData(bytes, wallRows, scale);
    }

    isOutside(column, row) { return column < 0 || column >= this.width || row < 0 || row >= this.height; }
    getTile(column, row) {
        return this.isOutside(column, row) ? 0 : this.data[PREFIX + (column | 0) + (row | 0) * this.width];
    }
    isWall(column, row) { return !this.isOutside(column, row) && this.walls[row | 0][column | 0]; }
    setWall(column, row, on) { if (!this.isOutside(column, row)) this.walls[row][column] = !!on; }
}

export class TileMap {
    constructor(runtime) {
        this.runtime = runtime;
        this.map = null;
    }
    get enabled() { return !!this.map; }
    get scale() { return this.map ? this.map.scale : TileScale.Sixteen; }
    get tileSize() { return 1 << this.scale; }
    setData(map) { this.map = map; }
    areaWidth() { return this.map ? this.map.width << this.scale : 0; }
    areaHeight() { return this.map ? this.map.height << this.scale : 0; }
    offsetX(value) { return Math.min(Math.max(0, this.areaWidth() - this.runtime.width), Math.max(0, value)) ; }
    offsetY(value) { return Math.min(Math.max(0, this.areaHeight() - this.runtime.height), Math.max(0, value)); }

    /** Outside the map counts as a wall, as in Arcade. */
    isObstacle(column, row) {
        if (!this.enabled) return false;
        return this.map.isOutside(column, row) ? true : this.map.isWall(column, row);
    }

    getTileLocation(column, row) { return new TileLocation(column, row, this.scale); }

    /** Column-major order, matching Arcade's getTilesByType. */
    getTilesByType(index) {
        const found = [];
        if (!this.enabled) return found;
        for (let column = 0; column < this.map.width; column++)
            for (let row = 0; row < this.map.height; row++)
                if (this.map.getTile(column, row) === index) found.push(new TileLocation(column, row, this.scale));
        return found;
    }

    /** True when the sprite's inclusive hitbox touches any wall tile. */
    isOnWall(sprite) {
        const box = sprite.hitbox;
        const scale = this.scale;
        for (let column = Math.floor(box.left) >> scale; column <= Math.floor(box.right) >> scale; column++)
            for (let row = Math.floor(box.top) >> scale; row <= Math.floor(box.bottom) >> scale; row++)
                if (this.isObstacle(column, row)) return true;
        return false;
    }
}
