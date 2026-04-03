/**
 * Geometry Utilities
 * Isometric projection and distance calculations
 */

import { CELL_SIZE, GRID_SIZE } from '../config/gameConfig.js';

/** Returns the live grid size from the running BattleScene, falling back to the config constant. */
export function liveGridSize() {
    return window.game?.scene?.getScene('BattleScene')?.gridSize ?? GRID_SIZE;
}

/**
 * Calculate Euclidean distance between two points
 * @param {Object} a - First point with x, y properties
 * @param {Object} b - Second point with x, y properties
 * @returns {number} Distance between points
 */
export function distance(a, b) {
    return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

/**
 * Calculate Manhattan distance between two points
 * @param {Object} a - First point with x, y properties
 * @param {Object} b - Second point with x, y properties
 * @returns {number} Manhattan distance (sum of absolute differences)
 */
export function manhattanDistance(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/**
 * Convert grid coordinates to isometric screen coordinates
 * @param {number} x - Grid x coordinate
 * @param {number} y - Grid y coordinate
 * @returns {Object} Isometric coordinates {x, y}
 */
export function toIsometric(x, y) {
    const isoX = (x - y) * (CELL_SIZE / 2);
    const isoY = (x + y) * (CELL_SIZE / 4);
    return { x: isoX, y: isoY };
}

/**
 * Convert isometric screen coordinates back to grid coordinates
 * @param {number} isoX - Isometric x coordinate
 * @param {number} isoY - Isometric y coordinate
 * @returns {Object} Grid coordinates {x, y}
 */
export function fromIsometric(isoX, isoY) {
    const x = (isoX / (CELL_SIZE / 2) + isoY / (CELL_SIZE / 4)) / 2;
    const y = (isoY / (CELL_SIZE / 4) - isoX / (CELL_SIZE / 2)) / 2;
    return { x, y };
}

/**
 * Find the nearest enemy to a fighter
 * @param {Object} fighter - The fighter searching for enemies
 * @param {Array} enemies - Array of enemy fighters
 * @returns {Object|null} The nearest enemy or null if none exist
 */
export function findNearestEnemy(fighter, enemies) {
    if (!enemies || enemies.length === 0) return null;
    
    let nearest = enemies[0];
    let minDist = distance(fighter, nearest);
    
    for (const enemy of enemies) {
        const dist = distance(fighter, enemy);
        if (dist < minDist) {
            minDist = dist;
            nearest = enemy;
        }
    }
    return nearest;
}

/**
 * Get all enemies within attack range of a fighter
 * @param {Object} fighter - The attacking fighter
 * @param {Array} enemies - Array of potential target enemies
 * @returns {Array} Array of enemies in range
 */
export function getEnemiesInRange(fighter, enemies) {
    const inRange = [];

    for (const enemy of enemies) {
        if (!enemy.isAlive) continue;

        // Ranged attack: Euclidean distance within attackRange
        if (fighter.skills.rangedAttack) {
            if (distance(fighter, enemy) <= fighter.stats.attackRange) {
                inRange.push(enemy);
                continue;
            }
        }

        // Melee attack: cardinal adjacency (+ diagonal if skill unlocked + reach-2 if cardinalReach2)
        if (fighter.skills.meleeAttack) {
            const mDist = manhattanDistance(fighter, enemy);
            if (mDist === 1) {
                inRange.push(enemy);
                continue;
            }
            if (fighter.skills.diagonalMelee) {
                const dx = Math.abs(fighter.x - enemy.x);
                const dy = Math.abs(fighter.y - enemy.y);
                if (dx === 1 && dy === 1) {
                    inRange.push(enemy);
                    continue;
                }
            }
            if (fighter.skills.cardinalReach2) {
                const dx = Math.abs(fighter.x - enemy.x);
                const dy = Math.abs(fighter.y - enemy.y);
                if ((dx === 2 && dy === 0) || (dx === 0 && dy === 2)) {
                    inRange.push(enemy);
                }
            }
        }
    }

    return inRange;
}

/**
 * BFS pathfinding — returns array of {x,y} steps from start to goal,
 * or null if no path exists within maxSteps.
 * @param {{x:number,y:number}} start - Starting grid position
 * @param {{x:number,y:number}} goal  - Target grid position
 * @param {function(number,number):boolean} isBlocked - Returns true if a tile is impassable
 * @param {number} [maxSteps=99] - Maximum BFS depth
 * @returns {Array<{x:number,y:number}>|null} Path including goal, or null
 */
export function findPath(start, goal, isBlocked, maxSteps = 99) {
    const queue = [{ x: start.x, y: start.y, steps: 0 }];
    const visited = new Set();
    const parent = {};
    const key = (x, y) => `${x},${y}`;

    visited.add(key(start.x, start.y));
    let found = false;

    while (queue.length > 0) {
        const curr = queue.shift();
        if (curr.x === goal.x && curr.y === goal.y) { found = true; break; }
        if (curr.steps >= maxSteps) continue;

        for (const [dx, dy] of [[0,1],[1,0],[0,-1],[-1,0]]) {
            const nx = curr.x + dx;
            const ny = curr.y + dy;
            if (nx < 0 || nx >= liveGridSize() || ny < 0 || ny >= liveGridSize()) continue;
            if (isBlocked(nx, ny)) continue;
            const k = key(nx, ny);
            if (visited.has(k)) continue;
            visited.add(k);
            parent[k] = { x: curr.x, y: curr.y };
            queue.push({ x: nx, y: ny, steps: curr.steps + 1 });
        }
    }

    if (!found) return null;

    // Reconstruct path (does not include start, does include goal)
    const path = [];
    let cur = key(goal.x, goal.y);
    const startKey = key(start.x, start.y);
    while (cur !== startKey) {
        const pos = parent[cur];
        if (!pos) return null;
        path.unshift(pos);
        cur = key(pos.x, pos.y);
    }
    path.push(goal);
    return path;
}

/**
 * Get all valid one-step cardinal moves for a fighter.
 * @param {Object} fighter - Fighter with .x, .y, .stats.moveRange (currently only 1-step)
 * @param {Set<string>} occupiedPositions - Set of "x,y" strings that are blocked
 * @returns {Array<{x:number,y:number}>} Valid destination cells
 */
export function getPossibleMoves(fighter, occupiedPositions) {
    const holeTiles = window.gameState?.holeTiles || new Set();
    const wallTiles = window.gameState?.wallTiles || new Set();
    const moves = [{ x: fighter.x, y: fighter.y }]; // staying still is always valid
    for (const [dx, dy] of [[0,-1],[1,0],[0,1],[-1,0]]) {
        const nx = fighter.x + dx;
        const ny = fighter.y + dy;
        if (nx < 0 || nx >= liveGridSize() || ny < 0 || ny >= liveGridSize()) continue;
        if (occupiedPositions.has(`${nx},${ny}`)) continue;
        const nk = `${nx},${ny}`;
        if (holeTiles.has(nk)) continue;
        if (wallTiles.has(nk) && !fighter.skills?.canClimb) continue; // walls passable with climbing shoes
        moves.push({ x: nx, y: ny });
    }
    return moves;
}

/**
 * Check if a position is within grid bounds
 * @param {number} x - Grid x coordinate
 * @param {number} y - Grid y coordinate
 * @param {number} gridSize - Size of the grid
 * @returns {boolean} True if position is valid
 */
export function isValidPosition(x, y, gridSize) {
    return x >= 0 && x < gridSize && y >= 0 && y < gridSize;
}

/**
 * Get all adjacent positions to a given position (cardinal directions only)
 * @param {number} x - Grid x coordinate
 * @param {number} y - Grid y coordinate
 * @param {number} gridSize - Size of the grid
 * @returns {Array} Array of valid adjacent positions
 */
export function getAdjacentPositions(x, y, gridSize) {
    const positions = [];
    const directions = [
        { dx: 0, dy: -1 }, // up
        { dx: 1, dy: 0 },  // right
        { dx: 0, dy: 1 },  // down
        { dx: -1, dy: 0 }  // left
    ];
    
    for (const { dx, dy } of directions) {
        const newX = x + dx;
        const newY = y + dy;
        if (isValidPosition(newX, newY, gridSize)) {
            positions.push({ x: newX, y: newY });
        }
    }
    
    return positions;
}
