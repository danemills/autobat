/**
 * AI System
 * Handles intelligent target selection and movement decisions for fighters
 */

import { distance, manhattanDistance, getEnemiesInRange, getPossibleMoves, findPath } from '../utils/geometry.js';
import { GRID_SIZE } from '../config/gameConfig.js';
import { hasLineOfSight } from './CombatSystem.js';

/**
 * Returns the live grid size from the running BattleScene.
 * GRID_SIZE (config constant = 9) must NOT be used for bounds checks because
 * the actual grid is dynamically sized 7–11 based on team count.
 * Using the static constant lets fighters step onto tiles that are off the
 * visible board (e.g. x=7 on a 7-wide map looks passable when GRID_SIZE=9).
 */
function liveGrid() {
    return window.game?.scene?.getScene('BattleScene')?.gridSize ?? GRID_SIZE;
}

/**
 * Attack log — tracks which fighters were attacked this turn so high-INT
 * allies can recognise a threatened teammate and gang up on the attacker.
 * Cleared at the start of each turn by BattleScene.clearAttackLog().
 *   key   = defender id
 *   value = attacker id
 */
export const currentAttackLog = new Map();

export function logAttack(attackerId, defenderId) {
    currentAttackLog.set(defenderId, attackerId);
}

export function clearAttackLog() {
    currentAttackLog.clear();
}

/**
 * How many hits does `attacker` need to kill `defender`?
 * Returns a ratio — values > 1 mean the attacker one-shots the defender.
 */
function assessThreat(attacker, defender) {
    return (attacker.stats.damage || 1) / Math.max(1, defender.stats.hp);
}

/**
 * Count how many of a tile's 4 cardinal neighbours are open floor
 * (not a hole, wall, or out of bounds). Low value = cornered / dead-end.
 */
function countEscapeRoutes(x, y) {
    const holeTiles = window.gameState?.holeTiles;
    const wallTiles = window.gameState?.wallTiles;
    let open = 0;
    for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= liveGrid() || ny >= liveGrid()) continue;
        const k = `${nx},${ny}`;
        if (holeTiles?.has(k) || wallTiles?.has(k)) continue;
        open++;
    }
    return open;
}

/**
 * Select the best target from available enemies
 * Prioritizes: killable targets > low HP > close distance
 * @param {Object} fighter - The fighter selecting a target
 * @param {Array} enemies - Available enemy fighters
 * @param {Object} fromPos - Position to calculate distance from (defaults to fighter's position)
 * @returns {Object|null} The best target enemy or null
 */
export function selectBestTarget(fighter, enemies, fromPos = null) {
    if (!enemies || enemies.length === 0) return null;
    
    const pos = fromPos || fighter;
    
    const int = fighter.stats.intelligence || 5;
    const scored = enemies.map(e => {
        const dist = distance(pos, e);
        const hpRatio = e.stats.hp / e.stats.maxHp;
        const canKill = e.stats.hp <= fighter.stats.damage;

        // INT-aware threat penalty: higher INT fighters strongly avoid dangerous enemies.
        // Penalty now scales steeply so a fighter doing 2× your HP in damage is genuinely
        // deprioritised in favour of a softer target.
        let threatPenalty = 0;
        if (int >= 4) {
            const dangerRatio = e.stats.damage / Math.max(1, fighter.stats.hp);
            threatPenalty = int >= 8 ? dangerRatio * 300
                          : int >= 6 ? dangerRatio * 150
                          :            dangerRatio * 60;
        }

        // Gang-up bonus (INT 5+): focus on an enemy who just attacked an ally.
        // Threshold lowered from 7 so average fighters coordinate too.
        let gangUpBonus = 0;
        if (int >= 5) {
            for (const [, attackerId] of currentAttackLog.entries()) {
                if (attackerId === e.id) {
                    gangUpBonus = int >= 9 ? 500 : int >= 7 ? 250 : 100;
                    break;
                }
            }
        }

        // Score: prioritize killable targets, then low HP, then close distance
        const score = (canKill ? 1000 : 0) + (1 - hpRatio) * 100 - dist * 10 - threatPenalty + gangUpBonus;
        return { enemy: e, dist, score };
    });
    
    scored.sort((a, b) => b.score - a.score);
    return scored[0].enemy;
}

/**
 * Compute AI action for a fighter (movement decision)
 * Implements smart AI with ranged kiting and melee flanking
 * @param {Object} fighter - The fighter to compute action for
 * @param {Array} allFighters - All fighters in the game
 * @returns {Object|null} Action object with move info or null
 */
export function computeAction(fighter, allFighters) {
    const enemies = allFighters.filter(f => f.team !== fighter.team && f.isAlive);
    if (enemies.length === 0) return null;


    // For ranged fighters, always consider moving for safety, even if they can attack
    let canAttackFromHere = false;
    if (fighter.skills.rangedAttack && !fighter.skills.meleeAttack) {
        const inRange = getEnemiesInRange(fighter, enemies);
        canAttackFromHere = inRange.length > 0;
    } else {
        // For melee: if can attack, stay — UNLESS standing on a hazard and a safe
        // adjacent tile also has an attack angle (INT 4+ fighters step off hazards).
        const inRange = getEnemiesInRange(fighter, enemies);
        if (inRange.length > 0) {
            const _mInt = fighter.stats.intelligence || 5;
            const _mHAZARDS = new Set(['fire', 'spikes']); // poison omitted — sidestep only for instant-damage tiles
            const _curTile = window.gameState?.terrainTiles?.get(`${fighter.x},${fighter.y}`);
            if (_mInt >= 4 && _curTile && _mHAZARDS.has(_curTile)) {
                // Standing on a hazard while able to attack — try to sidestep to a safe tile
                // that still has an enemy within melee range.
                const _mDIRS = [[0,1],[1,0],[0,-1],[-1,0]];
                const _mOccupied = new Set(
                    allFighters.filter(f => f.isAlive && f.id !== fighter.id).map(f => `${f.x},${f.y}`)
                );
                const _safeSidestep = _mDIRS
                    .map(([dx, dy]) => ({ x: fighter.x + dx, y: fighter.y + dy }))
                    .filter(p => {
                        if (p.x < 0 || p.x >= liveGrid() || p.y < 0 || p.y >= liveGrid()) return false;
                        const k = `${p.x},${p.y}`;
                        if (window.gameState?.holeTiles?.has(k) || window.gameState?.wallTiles?.has(k)) return false;
                        if (_mOccupied.has(k)) return false;
                        const t = window.gameState?.terrainTiles?.get(k);
                        if (t && _mHAZARDS.has(t)) return false;
                        // Must still be able to reach an enemy from here
                        return enemies.some(e => manhattanDistance(p, e) <= (fighter.stats.attackRange || 1));
                    });
                if (_safeSidestep.length > 0) {
                    // Pick the sidestep that keeps us closest to the best target
                    const target = selectBestTarget(fighter, enemies, fighter);
                    _safeSidestep.sort((a, b) => distance(a, target) - distance(b, target));
                    return {
                        fighter,
                        move: { from: { x: fighter.x, y: fighter.y }, to: _safeSidestep[0] }
                    };
                }
            }
            return null; // Stay and attack
        }
    }

    const allies = allFighters.filter(f => f.team === fighter.team && f.isAlive && f.id !== fighter.id);
    const occupiedPositions = new Set(
        allFighters.filter(f => f.isAlive && f.id !== fighter.id).map(f => `${f.x},${f.y}`)
    );

    const targetEnemy = selectBestTarget(fighter, enemies, fighter);
    let bestMove = { x: fighter.x, y: fighter.y };

    // Ranged AI: kiting and positioning
    if (fighter.skills.rangedAttack && !fighter.skills.meleeAttack) {
        bestMove = computeRangedMovement(fighter, enemies, allies, occupiedPositions);
    } else {
        // Melee AI: flanking and aggressive positioning
        bestMove = computeMeleeMovement(fighter, targetEnemy, enemies, allies, occupiedPositions);
    }

    // ── Hazard veto (INT 4+) ─────────────────────────────────────────────────
    // Post-decision safety net: if the destination is a hazard tile and a safe
    // alternative exists, redirect to it — UNLESS no hazard-free path to any enemy
    // exists at all AND the fighter has enough HP to survive the crossing.
    // The second condition prevents infinite stalemate pacing across a spike row.
    const _vetoInt = fighter.stats.intelligence || 5;
    if (_vetoInt >= 4) {
        // INT 10: all terrain hazards are dangerous. Lower INT: only instant-damage tiles.
        const _HAZARDS = _vetoInt >= 10
            ? new Set(['fire', 'spikes', 'poison', 'water'])
            : new Set(['fire', 'spikes']); // poison omitted — low/mid-INT fighters can stumble in
        const _vetoTile = window.gameState?.terrainTiles?.get(`${bestMove.x},${bestMove.y}`);
        if (_vetoTile && _HAZARDS.has(_vetoTile)) {
            // Check whether any enemy is reachable without crossing hazards
            const _vtTerrainBlock = (x, y) => {
                if (x < 0 || x >= liveGrid() || y < 0 || y >= liveGrid()) return true;
                const k = `${x},${y}`;
                if (window.gameState?.holeTiles?.has(k) || window.gameState?.wallTiles?.has(k)) return true;
                const t = window.gameState?.terrainTiles?.get(k);
                return t !== undefined && _HAZARDS.has(t);
            };
            const _safePathExists = enemies.some(e =>
                findPath({ x: fighter.x, y: fighter.y }, { x: e.x, y: e.y }, _vtTerrainBlock, 80) !== null
            );
            const _hazardDmg = _vetoTile === 'fire' ? 1 : 2;
            const _canSurvive = fighter.stats.hp > _hazardDmg;

            if (!_safePathExists && _canSurvive) {
                // No clean route to any enemy and fighter can survive — allow the crossing
            } else {
                const _DIRS = [[0,1],[1,0],[0,-1],[-1,0]];
                const _vetoBlock = (x, y) => {
                    if (x < 0 || x >= liveGrid() || y < 0 || y >= liveGrid()) return true;
                    const k = `${x},${y}`;
                    if (window.gameState?.holeTiles?.has(k) || window.gameState?.wallTiles?.has(k)) return true;
                    return occupiedPositions.has(k);
                };
                const _safeAlts = _DIRS
                    .map(([dx, dy]) => ({ x: fighter.x + dx, y: fighter.y + dy }))
                    .filter(p => {
                        if (_vetoBlock(p.x, p.y)) return false;
                        const t = window.gameState?.terrainTiles?.get(`${p.x},${p.y}`);
                        return !t || !_HAZARDS.has(t);
                    })
                    .sort((a, b) => distance(a, bestMove) - distance(b, bestMove));
                if (_safeAlts.length > 0) bestMove = _safeAlts[0];
            }
        }
    }

    return {
        fighter,
        move: (bestMove.x !== fighter.x || bestMove.y !== fighter.y) ? 
            { from: { x: fighter.x, y: fighter.y }, to: bestMove } : null
    };
}

/**
 * Compute movement for ranged fighters (kiting behavior)
 * @param {Object} fighter - The ranged fighter
 * @param {Array} enemies - All enemy fighters
 * @param {Array} allies - All allied fighters
 * @param {Set} occupiedPositions - Set of occupied grid positions
 * @returns {Object} Best movement position {x, y}
 */
function computeRangedMovement(fighter, enemies, allies, occupiedPositions) {
    const possibleMoves = getPossibleMoves(fighter, occupiedPositions);
    
    const scoredMoves = possibleMoves.map(pos => {
        let canAttack = false;
        let canAttackFromMaxRange = false;
        let minAttackDist = Infinity;
        let minDistToMelee = Infinity;
        let adjacentToMelee = false;
        let minDistToAny = Infinity;
        const escapeRoutes = countEscapeRoutes(pos.x, pos.y);
        
        for (const enemy of enemies) {
            const d = distance(pos, enemy);
            if (d <= fighter.stats.attackRange && hasLineOfSight(pos, enemy)) {
                canAttack = true;
                if (d < minAttackDist) minAttackDist = d;
                if (d === fighter.stats.attackRange) canAttackFromMaxRange = true;
            }
            if (enemy.skills.meleeAttack) {
                if (d < minDistToMelee) minDistToMelee = d;
                if (manhattanDistance(pos, enemy) === 1) adjacentToMelee = true;
            }
            if (d < minDistToAny) minDistToAny = d;
        }
        
        // Prefer staying at range 2-3 from enemies
        let rangeScore = 0;
        if (minDistToAny >= 2 && minDistToAny <= 3) rangeScore = 50;
        else if (minDistToAny === 1) rangeScore = -50;
        
        // Avoid danger
        let dangerScore = 0;
        for (const enemy of enemies) {
            const d = distance(pos, enemy);
            if (d === 1 && enemy.stats.damage >= fighter.stats.hp) {
                dangerScore -= 100;
            }
        }
        // INT-scaled corner avoidance: penalise positions with few escape routes
        // INT 6 = light, INT 8 = strong, INT 10 = very strong
        const int_ = fighter.stats.intelligence || 5;
        if (int_ >= 6 && escapeRoutes < 3) {
            const severity = 3 - escapeRoutes; // 1 for 2-exit, 2 for 1-exit
            const intScale = int_ >= 9 ? 80 : int_ >= 7 ? 50 : 25;
            dangerScore -= severity * intScale;
        }
        // INT-aware terrain avoidance: avoid hazards, seek heal when wounded
        let terrainScore = 0;
        if (int_ >= 4) {
            const tType = window.gameState?.terrainTiles?.get(`${pos.x},${pos.y}`);
            if (tType) {
                const ts = int_ >= 9 ? 3.5 : int_ >= 7 ? 2.0 : int_ >= 5 ? 1.2 : 0.6;
                if (tType === 'fire')   terrainScore -= 200 * ts;
                if (tType === 'spikes') terrainScore -= 160 * ts;
                if (tType === 'poison' && int_ >= 6) terrainScore -= 65 * ts; // only smarter fighters notice poison
                if (tType === 'water')  terrainScore -= 40  * ts;
                if (tType === 'heal' && fighter.stats.hp < fighter.stats.maxHp)
                    terrainScore += 120 * ts;
            }
        }
        return {
            ...pos,
            canAttack,
            canAttackFromMaxRange,
            minAttackDist,
            minDistToMelee,
            adjacentToMelee,
            escapeRoutes,
            minDistToAny,
            rangeScore,
            dangerScore: dangerScore + terrainScore
        };
    });
    
    const int = fighter.stats.intelligence || 5;

    // Hole/wall-only blocking for BFS (fighters are transparent; holes and walls block pathing).
    // Climbers (canClimb) can traverse wall tiles, so only holes block them.
    const holeOnly = (x, y) => {
        if (x < 0 || x >= liveGrid() || y < 0 || y >= liveGrid()) return true;
        const k = `${x},${y}`;
        if (window.gameState?.holeTiles?.has(k)) return true;
        if (fighter.skills?.canClimb) return false;
        return !!(window.gameState?.wallTiles?.has(k));
    };
    // Full blocking for step validation.
    const fullBlock = (x, y) => {
        if (holeOnly(x, y)) return true;
        return occupiedPositions.has(`${x},${y}`);
    };

    // INT 7+: if currently adjacent to a melee threat, BFS to a safe shooting tile.
    if (int >= 7) {
        const meleeThreatAdjacent = enemies.some(
            e => e.skills?.meleeAttack && manhattanDistance(fighter, e) === 1
        );
        if (meleeThreatAdjacent) {
            const escapeCandidates = [];
            for (let x = 0; x < liveGrid(); x++) {
                for (let y = 0; y < liveGrid(); y++) {
                    const _esk = `${x},${y}`;
                    if (window.gameState?.holeTiles?.has(_esk) || window.gameState?.wallTiles?.has(_esk)) continue;
                    if (occupiedPositions.has(`${x},${y}`)) continue;
                    const pos = { x, y };
                    const adjToMelee = enemies.some(
                        e => e.skills?.meleeAttack && manhattanDistance(pos, e) === 1
                    );
                    if (adjToMelee) continue;
                    const canShoot = enemies.some(e => distance(pos, e) <= fighter.stats.attackRange && hasLineOfSight(pos, e));
                    if (canShoot) escapeCandidates.push(pos);
                }
            }
            if (escapeCandidates.length > 0) {
                escapeCandidates.sort((a, b) => distance(fighter, a) - distance(fighter, b));
                const escPath = findPath({ x: fighter.x, y: fighter.y }, escapeCandidates[0], holeOnly, 60);
                if (escPath && escPath.length > 1) {
                    const next = escPath[1];
                    if (!fullBlock(next.x, next.y)) return { x: next.x, y: next.y };
                }
            }
        }
    }

    // ── INT 6+: proactive kiting ─────────────────────────────────────────────
    // Smart ranged fighters anticipate melee threats closing in and reposition
    // BEFORE they get adjacent — one step ahead of the attacker.
    // INT 6: lookahead 2 tiles | INT 7-8: lookahead 3 | INT 9-10: lookahead 4
    // They seek a shooting tile that keeps them far enough from all melee threats.
    if (int >= 6) {
        const meleeFighters = enemies.filter(e => e.skills?.meleeAttack);
        if (meleeFighters.length > 0) {
            const lookahead  = int >= 9 ? 4 : int >= 7 ? 3 : 2;
            const safeBuffer = int >= 9 ? 3 : 2;
            const nearestMeleeDist = Math.min(...meleeFighters.map(e => distance(fighter, e)));

            if (nearestMeleeDist <= lookahead) {
                const curMinMelee = nearestMeleeDist;
                const kiteCandidates = [];
                for (let kx = 0; kx < liveGrid(); kx++) {
                    for (let ky = 0; ky < liveGrid(); ky++) {
                        const kk = `${kx},${ky}`;
                        if (window.gameState?.holeTiles?.has(kk) || window.gameState?.wallTiles?.has(kk)) continue;
                        if (occupiedPositions.has(kk)) continue;
                        const kpos = { x: kx, y: ky };
                        if (meleeFighters.some(e => distance(kpos, e) < safeBuffer)) continue;
                        if (!enemies.some(e => distance(kpos, e) <= fighter.stats.attackRange && hasLineOfSight(kpos, e))) continue;
                        kiteCandidates.push(kpos);
                    }
                }
                if (kiteCandidates.length > 0) {
                    kiteCandidates.sort((a, b) => {
                        const aM = Math.min(...meleeFighters.map(e => distance(a, e)));
                        const bM = Math.min(...meleeFighters.map(e => distance(b, e)));
                        // prefer more distance from melee; tie-break by closeness to reach
                        return (bM - aM) || (distance(fighter, a) - distance(fighter, b));
                    });
                    const best = kiteCandidates[0];
                    const bestMinMelee = Math.min(...meleeFighters.map(e => distance(best, e)));
                    // Only commit to the kite if this position is actually safer than staying
                    if (bestMinMelee > curMinMelee) {
                        const kitePath = findPath({ x: fighter.x, y: fighter.y }, best, holeOnly, 60);
                        if (kitePath && kitePath.length > 1) {
                            const next = kitePath[1];
                            if (!fullBlock(next.x, next.y)) return { x: next.x, y: next.y };
                        }
                    }
                }
            }
        }
    }

    // If adjacent to a melee enemy or near a stronger enemy, prioritize escaping
    const strongerEnemies = enemies.filter(e => e.stats.damage > fighter.stats.hp || e.stats.hp > fighter.stats.hp);
    const isNearStronger = (pos) => strongerEnemies.some(e => distance(pos, e) <= 2);
    const adjacentMelee = scoredMoves.filter(m => m.adjacentToMelee);
    const nearStronger = scoredMoves.filter(m => isNearStronger(m));
    if (adjacentMelee.length > 0 || nearStronger.length > 0) {
        // Find moves that are not adjacent to melee and not near stronger enemies
        let safeMoves = scoredMoves.filter(m => !m.adjacentToMelee && !isNearStronger(m));
        if (safeMoves.length > 0) {
            // Prefer moves that can still attack from range
            let attackAndSafe = safeMoves.filter(m => m.canAttack);
            if (attackAndSafe.length > 0) {
                attackAndSafe.sort((a, b) => (b.rangeScore - a.rangeScore) + (a.dangerScore - b.dangerScore));
                return { x: attackAndSafe[0].x, y: attackAndSafe[0].y };
            }
            // Otherwise, just move away from danger
            safeMoves.sort((a, b) => (b.rangeScore - a.rangeScore) + (a.dangerScore - b.dangerScore));
            return { x: safeMoves[0].x, y: safeMoves[0].y };
        }
        // If no safe moves, fallback to original logic
    }

    // Prioritize attacking positions
    let attackPositions = scoredMoves.filter(m => m.canAttack);
    if (attackPositions.length > 0) {
        const maxRange = Math.max(...attackPositions.map(m => m.minAttackDist));
        let best = attackPositions.filter(m => m.minAttackDist === maxRange && !m.adjacentToMelee);
        if (best.length === 0) best = attackPositions.filter(m => m.minAttackDist === maxRange);
        if (best.length === 0) best = attackPositions;
        
        best.sort((a, b) => {
            if (a.escapeRoutes !== b.escapeRoutes) return b.escapeRoutes - a.escapeRoutes;
            if (a.minDistToMelee !== b.minDistToMelee) return b.minDistToMelee - a.minDistToMelee;
            return (b.rangeScore - a.rangeScore) + (a.dangerScore - b.dangerScore);
        });
        return { x: best[0].x, y: best[0].y };
    }

    // No attack possible: use BFS to approach the nearest enemy (hole-aware).
    const nearestEnemy = enemies.reduce((best, e) =>
        distance(fighter, e) < distance(fighter, best) ? e : best
    , enemies[0]);
    if (nearestEnemy) {
        const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];
        const path = findPath({ x: fighter.x, y: fighter.y },
            { x: nearestEnemy.x, y: nearestEnemy.y }, holeOnly, 60);
        if (path && path.length > 1) {
            const ideal = path[1];
            if (!fullBlock(ideal.x, ideal.y)) return ideal;
            // ideal occupied — pick the free lateral step closest to path[2] or goal
            const toward = path.length > 2 ? path[2] : nearestEnemy;
            const freeMoves = DIRS
                .map(([dx, dy]) => ({ x: fighter.x + dx, y: fighter.y + dy }))
                .filter(p => !fullBlock(p.x, p.y))
                .sort((a, b) => distance(a, toward) - distance(b, toward));
            if (freeMoves.length > 0) return freeMoves[0];
        }
    }
    return { x: fighter.x, y: fighter.y };
}

/**
 * Compute approach movement for ranged units
 * @param {Object} fighter - The fighter
 * @param {Array} scoredMoves - Pre-scored movement options
 * @param {Array} enemies - All enemies
 * @returns {Object} Best position {x, y}
 */
function computeApproachMovement(fighter, scoredMoves, enemies) {
    const approachMoves = scoredMoves.map(m => {
        let minDist = Infinity;
        for (const enemy of enemies) {
            const d = distance(m, enemy);
            if (d < minDist) minDist = d;
        }
        return { ...m, minDistToAny: minDist };
    });
    
    // Only consider moves that get within attack range but not too close
    let canReachRange = approachMoves.filter(m => 
        m.minDistToAny <= fighter.stats.attackRange && 
        m.minDistToAny >= fighter.stats.attackRange - 1
    );
    
    if (canReachRange.length > 0) {
        canReachRange.sort((a, b) => {
            if (a.inCorner !== b.inCorner) return a.inCorner - b.inCorner;
            if (a.adjacentToMelee !== b.adjacentToMelee) return a.adjacentToMelee - b.adjacentToMelee;
            return (a.minDistToAny - b.minDistToAny) + (a.rangeScore - b.rangeScore) + (a.dangerScore - b.dangerScore);
        });
        return { x: canReachRange[0].x, y: canReachRange[0].y };
    }
    
    // Move closer to attack range
    let closest = approachMoves.filter(m => m.minDistToAny > fighter.stats.attackRange);
    if (closest.length > 0) {
        closest.sort((a, b) => 
            (a.minDistToAny - b.minDistToAny) + (a.rangeScore - b.rangeScore) + (a.dangerScore - b.dangerScore)
        );
        return { x: closest[0].x, y: closest[0].y };
    }
    
    // Fallback: maximize distance from melee and avoid corners
    let candidates = scoredMoves.filter(m => !m.inCorner && !m.adjacentToMelee);
    if (candidates.length === 0) candidates = scoredMoves.filter(m => !m.adjacentToMelee);
    if (candidates.length === 0) candidates = scoredMoves;
    
    candidates.sort((a, b) => {
        if (a.minDistToMelee !== b.minDistToMelee) return b.minDistToMelee - a.minDistToMelee;
        if (a.inCorner !== b.inCorner) return a.inCorner - b.inCorner;
        return (b.rangeScore - a.rangeScore) + (a.dangerScore - b.dangerScore);
    });
    
    return { x: candidates[0].x, y: candidates[0].y };
}

/**
 * Compute movement for melee fighters (flanking behavior)
 * @param {Object} fighter - The melee fighter
 * @param {Object} targetEnemy - The primary target
 * @param {Array} enemies - All enemy fighters
 * @param {Array} allies - All allied fighters
 * @param {Set} occupiedPositions - Set of occupied grid positions
 * @returns {Object} Best movement position {x, y}
 */
function computeMeleeMovement(fighter, targetEnemy, enemies, allies, occupiedPositions) {
    if (!targetEnemy) return { x: fighter.x, y: fighter.y };

    const int = fighter.stats.intelligence || 5;
    const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];

    // Hole/wall-only blocking: used for BFS direction-finding.
    // Fighters are transparent here so BFS always finds the topological path
    // even when allies are congested in the way.
    // Climbers (canClimb) can traverse wall tiles.
    const holeOnly = (x, y) => {
        if (x < 0 || x >= liveGrid() || y < 0 || y >= liveGrid()) return true;
        const k = `${x},${y}`;
        if (window.gameState?.holeTiles?.has(k)) return true;
        if (fighter.skills?.canClimb) return false;
        return !!(window.gameState?.wallTiles?.has(k));
    };

    // Full blocking: holes + fighters — validates the actual step we commit to.
    const fullBlock = (x, y) => {
        if (holeOnly(x, y)) return true;
        const key = `${x},${y}`;
        if (key === `${targetEnemy.x},${targetEnemy.y}`) return false; // stepping onto target is fine
        return occupiedPositions.has(key);
    };

    // Returns the best free first step along a BFS path to goal using pathBlockFn.
    // If path[1] is occupied by a friendly fighter, picks the best free lateral step
    // that keeps us moving toward path[2] (or the goal) so we don't freeze in place.
    // Only instant-damage hazards (fire, spikes) are hard-blocked in pathfinding.
    // Poison is omitted so fighters with no clean route will still walk through it.
    const HAZARDS = new Set(['fire', 'spikes']);
    const isHazard = (x, y) => {
        const t = window.gameState?.terrainTiles?.get(`${x},${y}`);
        return t !== undefined && HAZARDS.has(t);
    };
    const terrainBlock = (x, y) => holeOnly(x, y) || isHazard(x, y);

    const bfsStep = (goal, pathBlockFn) => {
        let path = null;
        if (int >= 4) {
            // INT 10 tries much harder to find a clean path (120 steps) so it finds
            // longer detours around hazards rather than cutting through them.
            const hazardSearchSteps = int >= 10 ? 120 : 60;
            path = findPath({ x: fighter.x, y: fighter.y }, goal, terrainBlock, hazardSearchSteps);
        }
        if (!path) {
            // Fall back to hole-only if no clean route exists
            path = findPath({ x: fighter.x, y: fighter.y }, goal, pathBlockFn, 60);
        }
        if (!path || path.length < 2) return null;

        const ideal = path[1];
        // If the ideal step is a hazard, only sidestep when the fighter cannot survive it.
        // If terrainBlock already found no clean path (we're in the holeOnly fallback),
        // a fighter with enough HP should cross rather than shuffle sideways forever.
        if (int >= 4 && isHazard(ideal.x, ideal.y)) {
            const hazardDmg = window.gameState?.terrainTiles?.get(`${ideal.x},${ideal.y}`) === 'fire' ? 1 : 2;
            if (fighter.stats.hp <= hazardDmg) {
                // Would die — sidestep as last resort
                const toward = path.length > 2 ? path[2] : goal;
                const safeAlts = DIRS
                    .map(([dx, dy]) => ({ x: fighter.x + dx, y: fighter.y + dy }))
                    .filter(p => !fullBlock(p.x, p.y) && !isHazard(p.x, p.y))
                    .sort((a, b) => distance(a, toward) - distance(b, toward));
                if (safeAlts.length > 0) return safeAlts[0];
                return null;
            }
            // HP is sufficient to survive — fall through and take the hazard step
        }
        if (!fullBlock(ideal.x, ideal.y)) return ideal;

        // path[1] occupied — pick the free adjacent tile closest to the next waypoint
        const toward = path.length > 2 ? path[2] : goal;
        const freeMoves = DIRS
            .map(([dx, dy]) => ({ x: fighter.x + dx, y: fighter.y + dy }))
            .filter(p => !fullBlock(p.x, p.y) && !(int >= 4 && isHazard(p.x, p.y)))
            .sort((a, b) => distance(a, toward) - distance(b, toward));
        return freeMoves[0] || null;
    };

    // ── INT 9-10: threat-safe routing ────────────────────────────────────────
    // Avoid tiles adjacent to dangerous non-target enemies; fall through on failure.
    if (int >= 9) {
        const dangers = enemies.filter(e => e.id !== targetEnemy.id && assessThreat(e, fighter) > 0.5);
        if (dangers.length > 0) {
            const safeBlock = (x, y) => {
                if (holeOnly(x, y)) return true;
                const k = `${x},${y}`;
                if (k === `${targetEnemy.x},${targetEnemy.y}`) return false;
                // Avoid tiles adjacent to dangerous enemies
                if (dangers.some(de => manhattanDistance({ x, y }, de) <= 1)) return true;
                // INT 10: also avoid dead-end tiles (only 1 escape route)
                if (int >= 10 && countEscapeRoutes(x, y) <= 1) return true;
                return false;
            };
            const step = bfsStep({ x: targetEnemy.x, y: targetEnemy.y }, safeBlock);
            if (step) return step;
        }
    }

    // ── INT 5+: low-HP retreat ─────────────────────────────────────────────
    // Wounded smart fighters back away from danger instead of charging to their death.
    // Threshold deliberately capped: high INT should mean recognising when you're WINNING,
    // not always running away at ever-higher HP percentages.
    if (int >= 5) {
        const hpPct    = fighter.stats.hp / Math.max(1, fighter.stats.maxHp);
        // INT 9 previously retreated at 55% — too aggressive when the fighter is winning.
        // Cap at 25% for INT 7+ so they only bail when genuinely close to death.
        const retreatAt = int >= 7 ? 0.25 : int >= 6 ? 0.20 : 0.15;
        if (hpPct <= retreatAt) {
            // INT 7+: duel-advantage guard.
            // Compare hits-to-kill: if I'll kill the nearest enemy before they kill me,
            // I am winning — don't retreat, keep pressing.
            let shouldRetreat = true;
            if (int >= 7) {
                const foe   = enemies.reduce((c, e) =>
                    distance(fighter, e) < distance(fighter, c) ? e : c, enemies[0]);
                const myTTK  = foe.stats.hp   / Math.max(1, fighter.stats.damage);
                const foeTTK = fighter.stats.hp / Math.max(1, foe.stats.damage);
                if (myTTK < foeTTK) shouldRetreat = false; // winning — fight on
            }
            if (shouldRetreat) {
                const possibleRetreats = getPossibleMoves(fighter, occupiedPositions)
                    .filter(p => !holeOnly(p.x, p.y) && !(int >= 4 && isHazard(p.x, p.y)))
                    .map(p => ({
                        ...p,
                        totalEnemyDist: enemies.reduce((s, e) => s + distance(p, e), 0),
                        escape: countEscapeRoutes(p.x, p.y),
                    }))
                    .sort((a, b) => b.totalEnemyDist - a.totalEnemyDist || b.escape - a.escape);
                if (possibleRetreats.length > 0) return { x: possibleRetreats[0].x, y: possibleRetreats[0].y };
            }
        }
    }

    // ── INT 6+: outnumbered retreat ──────────────────────────────────────────
    // If 2+ enemies close in with no allies nearby, pull back rather than brawl alone.
    if (int >= 6) {
        const nearbyEnemies = enemies.filter(e => distance(fighter, e) <= 2).length;
        const nearbyAllies  = allies.filter(a  => distance(fighter, a) <= 2).length;
        if (nearbyEnemies >= 2 && nearbyAllies === 0) {
            const outMoves = getPossibleMoves(fighter, occupiedPositions)
                .filter(p => !holeOnly(p.x, p.y) && !isHazard(p.x, p.y))
                .map(p => ({
                    ...p,
                    totalEnemyDist: enemies.reduce((s, e) => s + distance(p, e), 0),
                }))
                .sort((a, b) => b.totalEnemyDist - a.totalEnemyDist);
            if (outMoves.length > 0) return { x: outMoves[0].x, y: outMoves[0].y };
        }
    }

    // ── INT 5+: flanking ─────────────────────────────────────────────────────
    // If an ally is already adjacent to the target, BFS to the opposite side.
    // Threshold lowered from 7 so average builds benefit.
    if (int >= 5) {
        const allyAdjacent = allies.filter(a => manhattanDistance(a, targetEnemy) === 1);
        if (allyAdjacent.length > 0) {
            const adjToTarget = DIRS
                .map(([dx, dy]) => ({ x: targetEnemy.x + dx, y: targetEnemy.y + dy }))
                .filter(p => {
                    if (p.x < 0 || p.x >= liveGrid() || p.y < 0 || p.y >= liveGrid()) return false;
                    const _fpk = `${p.x},${p.y}`;
                    if (window.gameState?.holeTiles?.has(_fpk) || window.gameState?.wallTiles?.has(_fpk)) return false;
                    if (occupiedPositions.has(`${p.x},${p.y}`)) return false;
                    if (int >= 5 && isHazard(p.x, p.y)) return false;
                    return true;
                });

            if (adjToTarget.length > 0) {
                const allyPos = allies.map(a => ({ x: a.x, y: a.y }));
                const flankTile = adjToTarget
                    .map(p => ({ ...p, score: allyPos.reduce((s, a) => s + distance(p, a), 0) }))
                    .sort((a, b) => b.score - a.score)[0];

                const step = bfsStep({ x: flankTile.x, y: flankTile.y }, holeOnly);
                if (step) return step;
            }
        }
    }
    // ── INT 10 + canClimb: seek elevated tiles ────────────────────────────────
    // Peak-intelligence climbers always try to get onto elevated (wall) tiles when
    // one is accessible and within striking distance of the target enemy.
    if (int >= 10 && fighter.skills?.canClimb) {
        const _wallTiles = window.gameState?.wallTiles;
        if (_wallTiles && _wallTiles.size > 0) {
            // Score wall tiles by proximity to target minus distance to self.
            // Only consider tiles within 6 steps of the fighter and 4 of the enemy.
            const wallCandidates = [];
            for (const k of _wallTiles) {
                const [wx, wy] = k.split(',').map(Number);
                if (occupiedPositions.has(k)) continue;
                const distToTarget = manhattanDistance({ x: wx, y: wy }, targetEnemy);
                const distToSelf   = manhattanDistance({ x: wx, y: wy }, fighter);
                if (distToTarget <= 4 && distToSelf <= 6) {
                    wallCandidates.push({ x: wx, y: wy, distToTarget, distToSelf });
                }
            }
            if (wallCandidates.length > 0) {
                // Prefer the wall tile closest to the enemy (already nearby the fighter)
                wallCandidates.sort((a, b) =>
                    (a.distToTarget + a.distToSelf * 0.5) - (b.distToTarget + b.distToSelf * 0.5)
                );
                const goalWall = wallCandidates[0];
                // Only commit if the wall tile is closer to the enemy than we currently are,
                // OR we are already on a wall tile (maintain the high ground).
                const alreadyElevated = _wallTiles.has(`${fighter.x},${fighter.y}`);
                const wallIsBetter = goalWall.distToTarget <= manhattanDistance(fighter, targetEnemy);
                if (alreadyElevated || wallIsBetter) {
                    const step = bfsStep({ x: goalWall.x, y: goalWall.y }, holeOnly);
                    if (step) return step;
                }
            }
        }
    }
    // ── INT 4+: standard BFS toward target ──────────────────────────────────
    if (int >= 4) {
        const step = bfsStep({ x: targetEnemy.x, y: targetEnemy.y }, holeOnly);
        if (step) return step;
    }

    // ── INT 1-3: greedy 1-step (intentionally dumber, can get stuck) ─────────
    const possibleMoves = getPossibleMoves(fighter, occupiedPositions);
    if (possibleMoves.length === 0) return { x: fighter.x, y: fighter.y };

    const hpRatio = fighter.stats.hp / fighter.stats.maxHp;
    const scoredMoves = possibleMoves.map(pos => {
        const distToTarget = distance(pos, targetEnemy);
        let adjacentAllies = 0;
        for (const ally of allies) { if (manhattanDistance(pos, ally) === 1) adjacentAllies++; }
        let adjacentEnemies = 0, canAttackFromHere = false, minDistToAnyEnemy = Infinity;
        for (const enemy of enemies) {
            const mDist = manhattanDistance(pos, enemy);
            if (mDist === 1) { adjacentEnemies++; if (enemy.id === targetEnemy.id) canAttackFromHere = true; }
            if (mDist < minDistToAnyEnemy) minDistToAnyEnemy = mDist;
        }
        let nearbyAllies = 0;
        for (const ally of allies) { if (distance(pos, ally) <= 2) nearbyAllies++; }
        const defensiveScore = hpRatio < 0.4 ? nearbyAllies * 20 : 0;
        let avoidanceScore = 0;
        if (hpRatio < 0.5) {
            avoidanceScore -= (2 - hpRatio) * 100 * (minDistToAnyEnemy === 1 ? 1 : 0);
            avoidanceScore += (minDistToAnyEnemy - 1) * 30 * (1 - hpRatio);
            if (hpRatio < 0.25 && canAttackFromHere) avoidanceScore -= 100;
        }
        let dangerScore = 0;
        for (const enemy of enemies) {
            if (distance(pos, enemy) === 1 && enemy.stats.damage >= fighter.stats.hp) dangerScore -= 100;
        }
        // INT 6+: penalise low-escape-route (cornered) positions
        if (int >= 6) {
            const esc = countEscapeRoutes(pos.x, pos.y);
            if (esc < 3) {
                const severity = 3 - esc;
                const intScale = int >= 9 ? 60 : int >= 7 ? 35 : 18;
                dangerScore -= severity * intScale;
            }
        }
        // INT-aware terrain avoidance: avoid hazards, seek heal when wounded
        let terrainScore = 0;
        if (int >= 4) {
            const tType = window.gameState?.terrainTiles?.get(`${pos.x},${pos.y}`);
            if (tType) {
                const ts = int >= 9 ? 3.5 : int >= 7 ? 2.0 : int >= 5 ? 1.2 : 0.6;
                if (tType === 'fire')   terrainScore -= 200 * ts;
                if (tType === 'spikes') terrainScore -= 160 * ts;
                if (tType === 'poison' && int >= 6) terrainScore -= 65 * ts; // only high-INT fighters notice
                if (tType === 'water')  terrainScore -= 40  * ts;
                if (tType === 'heal' && fighter.stats.hp < fighter.stats.maxHp)
                    terrainScore += 120 * ts;
            }
        }
        const score = (canAttackFromHere ? 1000 : 0)
            - distToTarget * 50 + adjacentEnemies * 30 - adjacentAllies * 15
            + defensiveScore + avoidanceScore + dangerScore + terrainScore;
        return { ...pos, score };
    });
    scoredMoves.sort((a, b) => b.score - a.score);
    return { x: scoredMoves[0].x, y: scoredMoves[0].y };
}

// getPossibleMoves is imported from utils/geometry.js
