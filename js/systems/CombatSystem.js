/**
 * Combat System
 * Handles damage calculation and attack resolution
 */

import { distance, manhattanDistance } from '../utils/geometry.js';

/**
 * Calculate damage for an attack
 * @param {Object} attacker - The attacking fighter
 * @param {Object} defender - The defending fighter
 * @returns {number} Damage amount
 */
export function calculateDamage(attacker, defender) {
    let damage = attacker.stats.damage;
    
    // Apply defender's shield — always lets at least 1 damage through
    if (defender.skills.shield > 0) {
        damage = Math.max(1, damage - defender.skills.shield);
    }
    
    return damage;
}

/**
 * Check line of sight between two grid positions (blocked by wall tiles).
 * Uses DDA stepping at 4× resolution to catch all intermediate cells.
 * @param {{x:number,y:number}} from
 * @param {{x:number,y:number}} to
 * @returns {boolean} True if unobstructed
 */
export function hasLineOfSight(from, to) {
    const wallTiles = window.gameState?.wallTiles;
    if (!wallTiles || wallTiles.size === 0) return true;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 4;
    if (steps === 0) return true;
    for (let i = 1; i < steps; i++) {
        const t  = i / steps;
        const gx = Math.round(from.x + dx * t);
        const gy = Math.round(from.y + dy * t);
        if (gx === Math.round(from.x) && gy === Math.round(from.y)) continue;
        if (gx === Math.round(to.x)   && gy === Math.round(to.y))   continue;
        if (wallTiles.has(`${gx},${gy}`)) return false;
    }
    return true;
}

/**
 * Check if attacker can hit defender
 * @param {Object} attacker - The attacking fighter
 * @param {Object} defender - The defending fighter
 * @returns {boolean} True if attack is possible
 */
export function canAttack(attacker, defender) {
    if (!attacker.isAlive || !defender.isAlive) return false;
    if (attacker.team === defender.team) return false;
    
    // Check ranged attack
    if (attacker.skills.rangedAttack) {
        // +1 range bonus when on elevated ground (Climbing Shoes)
        let effectiveRange = attacker.stats.attackRange;
        if (attacker.skills?.canClimb && window.gameState?.wallTiles?.has(`${attacker.x},${attacker.y}`)) {
            effectiveRange += 1;
        }
        const dist = distance(attacker, defender);
        if (dist > effectiveRange) return false;
        return hasLineOfSight(attacker, defender);
    }
    
    // Check melee attack
    if (attacker.skills.meleeAttack) {
        const mDist = manhattanDistance(attacker, defender);
        if (mDist === 1) return true;
        
        // Check diagonal melee if enabled
        if (attacker.skills.diagonalMelee) {
            return distance(attacker, defender) <= 1.5;
        }

        // Long sword: reach exactly 2 tiles in cardinal directions only
        if (attacker.skills.cardinalReach2) {
            const dx = Math.abs(attacker.x - defender.x);
            const dy = Math.abs(attacker.y - defender.y);
            if ((dx === 2 && dy === 0) || (dx === 0 && dy === 2)) return true;
        }
    }
    
    return false;
}

/**
 * Apply damage to a fighter
 * @param {Object} fighter - The fighter taking damage
 * @param {number} damage - Amount of damage
 * @returns {Object} Result with damage dealt and if fighter died
 */
export function applyDamage(fighter, damage) {
    // Drain roguelike per-battle shield before HP
    if ((fighter.shield || 0) > 0) {
        const absorbed = Math.min(fighter.shield, damage);
        fighter.shield -= absorbed;
        damage -= absorbed;
    }

    const oldHp = fighter.stats.hp;
    fighter.stats.hp = Math.max(0, fighter.stats.hp - damage);
    const actualDamage = oldHp - fighter.stats.hp;
    
    // Check if fighter died
    if (fighter.stats.hp <= 0) {
        fighter.isAlive = false;
        fighter.stats.hp = 0;
        return { damage: actualDamage, died: true };
    }
    
    return { damage: actualDamage, died: false };
}

/**
 * Resolve a fight between two fighters
 * @param {Object} attacker - The attacking fighter
 * @param {Object} defender - The defending fighter
 * @returns {Object} Attack result with damage and status
 */
export function resolveAttack(attacker, defender) {
    if (!canAttack(attacker, defender)) {
        return { success: false, damage: 0, died: false };
    }

    // Accuracy-based hit chance: acc 0 = 50%, acc 5 = 75%, acc 10+ = 100%
    // Elevation modifier (Climbing Shoes): +3 acc for ranged, -3 acc for melee when on a wall tile
    let accuracy = attacker.stats.accuracy ?? 5;
    if (attacker.skills?.canClimb && window.gameState?.wallTiles?.has(`${attacker.x},${attacker.y}`)) {
        accuracy += attacker.skills.rangedAttack ? 3 : -3;
    }
    const hitChance = Math.min(1, 0.5 + (accuracy / 10) * 0.5);
    if (Math.random() > hitChance) {
        return { success: true, damage: 0, died: false, missed: true };
    }

    const damage = calculateDamage(attacker, defender);
    const result = applyDamage(defender, damage);
    
    return {
        success: true,
        damage: result.damage,
        died: result.died,
        attacker: attacker,
        defender: defender
    };
}

/**
 * Resolve knockback after a melee hit.
 * @param {Object} attacker - The fighter who landed the hit
 * @param {Object} target   - The fighter being knocked back
 * @param {Array}  allFighters - All living fighters (to detect collisions)
 * @returns {{ moved: boolean, toX: number, toY: number,
 *             collisionFighter: Object|null, bonusDamage: number }}
 */
export function resolveKnockback(attacker, target, allFighters) {
    if (target.skills?.knockbackImmune) {
        return { moved: false, toX: target.x, toY: target.y, collisionFighter: null, bonusDamage: 0 };
    }

    const holeTiles  = window.gameState?.holeTiles  || new Set();
    const wallTiles  = window.gameState?.wallTiles   || new Set();
    const gridSize   = window.game?.scene?.getScene('BattleScene')?.gridSize ?? 9;

    // Direction: away from attacker (clamped to unit step on each axis)
    const ddx = Math.sign(target.x - attacker.x);
    const ddy = Math.sign(target.y - attacker.y);
    if (ddx === 0 && ddy === 0) {
        return { moved: false, toX: target.x, toY: target.y, collisionFighter: null, bonusDamage: 0 };
    }

    const tx = target.x + ddx;
    const ty = target.y + ddy;

    // Out of bounds → pinned
    if (tx < 0 || ty < 0 || tx >= gridSize || ty >= gridSize) {
        return { moved: false, toX: target.x, toY: target.y, collisionFighter: null, bonusDamage: 1 };
    }

    const tk = `${tx},${ty}`;

    // Wall or hole behind → pinned, bonus damage
    if (holeTiles.has(tk) || wallTiles.has(tk)) {
        return { moved: false, toX: target.x, toY: target.y, collisionFighter: null, bonusDamage: 1 };
    }

    // Another fighter behind → collision, both take 1 damage
    const collider = allFighters.find(f => f.isAlive && f.id !== target.id && f.x === tx && f.y === ty);
    if (collider) {
        return { moved: false, toX: target.x, toY: target.y, collisionFighter: collider, bonusDamage: 0 };
    }

    // Open tile → slide into it
    return { moved: true, toX: tx, toY: ty, collisionFighter: null, bonusDamage: 0 };
}

/**
 * Get attack type for animation purposes
 * @param {Object} fighter - The attacking fighter
 * @returns {string} Attack type ('ranged' or 'melee')
 */
export function getAttackType(fighter) {
    if (fighter.skills.rangedAttack) return 'ranged';
    if (fighter.skills.meleeAttack) return 'melee';
    return 'none';
}

/**
 * Check if battle is over (one team eliminated)
 * @param {Array} playerTeam - Player's fighters
 * @param {Array} enemyTeam - Enemy fighters
 * @returns {Object} Battle status {isOver, winner}
 */
export function checkBattleEnd(playerTeam, enemyTeam) {
    const playerAlive = playerTeam.filter(f => f.isAlive).length;
    const enemyAlive = enemyTeam.filter(f => f.isAlive).length;
    
    if (playerAlive === 0 && enemyAlive === 0) {
        return { isOver: true, winner: 'draw' };
    }
    if (playerAlive === 0) {
        return { isOver: true, winner: 'enemy' };
    }
    if (enemyAlive === 0) {
        return { isOver: true, winner: 'player' };
    }
    
    return { isOver: false, winner: null };
}
