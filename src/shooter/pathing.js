// Port of Arcade Shooter's pathing.ts (MIT, same author; see THIRD_PARTY_NOTICES.md).
// Tilemap navigation shared by soldiers. A separate distance field per target lets
// several bots pursue different soldiers without overwriting each other's routes.
const idiv = (a, b) => Math.trunc(a / b);

export class Pathing {
    constructor(tileMap) {
        this.tileMap = tileMap;
        this.columns = tileMap.enabled ? tileMap.map.width : 0;
        this.rows = tileMap.enabled ? tileMap.map.height : 0;
        this.tileSize = this.columns > 0 ? 1 << tileMap.scale : 16;
    }
    size() { return this.tileSize; }
    width() { return this.columns; }
    height() { return this.rows; }

    walkable(column, row) {
        return column >= 0 && row >= 0 && column < this.columns && row < this.rows
            && !this.tileMap.isObstacle(column, row);
    }

    /** Clear a cardinal shot's two-pixel-wide corridor, not just its center line. */
    clearLine(x0, y0, x1, y1) {
        if (x0 !== x1 && y0 !== y1) return false;
        const length = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        const steps = Math.max(1, Math.ceil(length / 2));
        for (let i = 0; i <= steps; i++) {
            const x = x0 + (x1 - x0) * i / steps;
            const y = y0 + (y1 - y0) * i / steps;
            for (let side = -1; side <= 1; side += 2) {
                const sx = x + (x0 === x1 ? side : 0);
                const sy = y + (y0 === y1 ? side : 0);
                if (!this.walkable(Math.floor(sx / this.tileSize), Math.floor(sy / this.tileSize))) return false;
            }
        }
        return true;
    }
}

export class Field {
    constructor(pathing) {
        this.pathing = pathing;
        this.goal = -1;
        this.distances = [];
        this.nextRefreshAt = 0;
        this.targetId = -1;
    }

    reachable(column, row) {
        const p = this.pathing;
        return p.walkable(column, row) && this.distances[row * p.columns + column] >= 0;
    }

    /** Rebuild at most four times per second; force on spawn or target replacement. */
    refresh(target, now, force = false) {
        if (!force && target.id === this.targetId && now < this.nextRefreshAt) return;
        const { columns, rows, tileSize } = this.pathing;
        this.nextRefreshAt = now + 250;
        this.targetId = target.id;
        this.distances = new Array(columns * rows).fill(-1);
        const column = Math.floor(target.x / tileSize);
        const row = Math.floor(target.y / tileSize);
        this.goal = -1;
        if (!this.pathing.walkable(column, row)) return;
        this.goal = row * columns + column;
        this.distances[this.goal] = 0;
        const queue = [this.goal];
        let head = 0;
        while (head < queue.length) {
            const cell = queue[head++];
            const x = cell % columns;
            const y = idiv(cell, columns);
            const neighbors = [cell - 1, cell + 1, cell - columns, cell + columns];
            for (let direction = 0; direction < 4; direction++) {
                if (direction === 0 && x === 0 || direction === 1 && x === columns - 1
                    || direction === 2 && y === 0 || direction === 3 && y === rows - 1) continue;
                const next = neighbors[direction];
                if (this.distances[next] < 0 && this.pathing.walkable(next % columns, idiv(next, columns))) {
                    this.distances[next] = this.distances[cell] + 1;
                    queue.push(next);
                }
            }
        }
    }
}

/** One 8x8-or-smaller soldier. Finish cardinal waypoints before turning. */
export class Bot {
    constructor(pathing, sprite, speed) {
        this.pathing = pathing;
        this.sprite = sprite;
        this.speed = speed;
        this.waypoint = -1;
    }

    steer(x, y) {
        const dx = x - this.sprite.x;
        const dy = y - this.sprite.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < 0.1) return;
        const velocity = Math.min(this.speed, distance * 15);
        this.sprite.vx = dx / distance * velocity;
        this.sprite.vy = dy / distance * velocity;
    }

    update(target, field) {
        const { columns, tileSize } = this.pathing;
        const walkable = (c, r) => this.pathing.walkable(c, r);
        this.sprite.vx = 0;
        this.sprite.vy = 0;
        if (columns === 0 || field.goal < 0) return;
        const column = Math.floor(this.sprite.x / tileSize);
        const row = Math.floor(this.sprite.y / tileSize);
        if (!field.reachable(column, row)) {
            this.waypoint = -1;
            return;
        }
        if (this.waypoint >= 0) {
            const wx = this.waypoint % columns;
            const wy = idiv(this.waypoint, columns);
            if (!walkable(wx, wy)) {
                this.waypoint = -1;
                return;
            }
            const x = (wx + 0.5) * tileSize;
            const y = (wy + 0.5) * tileSize;
            if (Math.abs(this.sprite.x - x) > 0.5 || Math.abs(this.sprite.y - y) > 0.5) {
                this.steer(x, y);
                return;
            }
            this.sprite.setPosition(x, y);
            this.waypoint = -1;
        }
        const cell = Math.floor(this.sprite.y / tileSize) * columns + Math.floor(this.sprite.x / tileSize);
        if (cell === field.goal) {
            if (Math.floor(target.x / tileSize) === cell % columns
                && Math.floor(target.y / tileSize) === idiv(cell, columns)) this.steer(target.x, target.y);
            return;
        }
        const centerX = (cell % columns + 0.5) * tileSize;
        const centerY = (idiv(cell, columns) + 0.5) * tileSize;
        if (Math.abs(this.sprite.x - centerX) > 0.5 || Math.abs(this.sprite.y - centerY) > 0.5) {
            this.waypoint = cell;
            this.steer(centerX, centerY);
            return;
        }
        this.sprite.setPosition(centerX, centerY);
        const neighbors = [cell - 1, cell + 1, cell - columns, cell + columns];
        for (const next of neighbors) {
            if (Math.abs(next % columns - cell % columns) + Math.abs(idiv(next, columns) - idiv(cell, columns)) !== 1) continue;
            if (field.reachable(next % columns, idiv(next, columns)) && field.distances[next] < field.distances[cell]) {
                this.waypoint = next;
                this.steer((next % columns + 0.5) * tileSize, (idiv(next, columns) + 0.5) * tileSize);
                return;
            }
        }
    }
}
