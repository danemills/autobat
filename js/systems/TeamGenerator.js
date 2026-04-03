/**
 * Team Generator
 * Handles procedural generation of fighter teams
 */

import { GRID_SIZE, FIGHTER_COST, SPAWN_ZONES } from '../config/gameConfig.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';

/**
 * Generate a complete team of fighters
 * @param {string} team - Team name ('player' or 'enemy')
 * @param {number} totalPoints - Total points budget for the team
 * @param {number} startId - Starting ID for fighters
 * @returns {Object} Generated team data {fighters, pointsUsed, nextId}
 */
export function generateTeam(team, totalPoints, startId = 1, options = {}) {
    let availablePoints = totalPoints;
    const fighters = [];
    let currentId = startId;
    
    // Determine spawn zone — dynamic Set of 'x,y' strings (already excludes holes),
    // fall back to static rectangular config if zones not ready yet.
    const dynZone = window.gameState?.spawnZones?.[team]; // Set<string> | undefined
    const positions = [];
    if (dynZone) {
        for (const key of dynZone) {
            const [x, y] = key.split(',').map(Number);
            positions.push({ x, y });
        }
    } else {
        // Fallback: static rectangular zone (no holes check needed here — TeamGenerator
        // is called after holes are set, so dynZone should always exist in practice)
        const { xStart, xEnd } = team === 'player' ? SPAWN_ZONES.PLAYER : SPAWN_ZONES.ENEMY;
        const holeTiles = window.gameState?.holeTiles;
        for (let y = 0; y < GRID_SIZE; y++) {
            for (let x = xStart; x < xEnd; x++) {
                if (!holeTiles?.has(`${x},${y}`)) positions.push({ x, y });
            }
        }
    }
    
    // Calculate max fighters we can field (hard cap 7 to match player limit).
    // options.maxFighters lets callers set an exact team size independent of budget.
    const maxFighters = Math.min(
        7,
        options.maxFighters != null ? options.maxFighters : Math.floor(totalPoints / FIGHTER_COST),
        positions.length
    );

    // Scale fighter count with budget: favour spending most points on fighters
    // rather than always defaulting to 3. Pick randomly between (maxFighters-1)
    // and maxFighters so there's slight variance, but the count always grows with budget.
    let numFighters;
    if (maxFighters <= 1) {
        numFighters = maxFighters;
    } else {
        // Random between max-1 and max (so at high budgets you get 6 or 7, not always 3)
        numFighters = maxFighters - (Math.random() < 0.4 ? 1 : 0);
    }

    // Place fighters using farthest-first spread so they fill the zone evenly
    for (let i = 0; i < numFighters; i++) {
        if (positions.length === 0 || availablePoints < FIGHTER_COST) break;

        let pos;
        if (fighters.length === 0) {
            // First fighter: random start position
            pos = positions.splice(Math.floor(Math.random() * positions.length), 1)[0];
        } else {
            // Pick the tile farthest (Manhattan) from all already-placed fighters
            let bestIdx = 0, bestDist = -1;
            for (let j = 0; j < positions.length; j++) {
                const minD = Math.min(...fighters.map(f => Math.abs(f.x - positions[j].x) + Math.abs(f.y - positions[j].y)));
                if (minD > bestDist) { bestDist = minD; bestIdx = j; }
            }
            pos = positions.splice(bestIdx, 1)[0];
        }

        fighters.push({ id: currentId++, team, x: pos.x, y: pos.y, items: [] });
        availablePoints -= FIGHTER_COST;
    }

    // ---- Build item pools restricted to what the player has discovered ----
    // options.allItems bypasses the roguelike unlock system (used by Quick Battle).
    // Falls back to the two starter items if runState isn't available yet.
    const discovered = options.allItems
        ? Object.keys(ITEM_DEFS)
        : (window.runState?.discoveredItems || ['basicGun', 'brassKnuckles']);

    // Derive pools dynamically from ITEM_DEFS so new items are automatically included.
    // Weapons are items that grant rangedAttack or replace melee (replacesMelee flag).
    const WEAPONS = Object.keys(ITEM_DEFS).filter(id =>
        discovered.includes(id) && (ITEM_DEFS[id].replacesMelee || id === 'basicGun')
    );
    // All other discovered items are potential upgrades.
    const ALL_UPGRADES = Object.keys(ITEM_DEFS).filter(id =>
        discovered.includes(id) && !WEAPONS.includes(id)
    );

    const MAX_ITEMS = 3; // inventory slots per fighter

    // Helper: check compatibility of adding `id` to a fighter's current item list
    const canEquip = (id, currentItems) => {
        if (currentItems.includes(id)) return false;
        const def = ITEM_DEFS[id];
        if (!def) return false;
        if (def.conflictsWith && def.conflictsWith.some(cid => currentItems.includes(cid))) return false;
        if (currentItems.some(eid => (ITEM_DEFS[eid]?.conflictsWith || []).includes(id))) return false;
        if (def.requires && !def.requires.every(rid => currentItems.includes(rid))) return false;
        return true;
    };

    // ---- Pass 1: give each fighter a weapon if affordable ----
    // In allItems (Quick Battle) mode, cap ranged weapon recipients to ~half the team
    // so the other half remains melee and can receive brassKnuckles / longSword / bladeGloves.
    const shuffled = fighters.slice().sort(() => Math.random() - 0.5);
    const maxGunners = options.allItems ? Math.ceil(shuffled.length / 2) : shuffled.length;
    let gunnerCount = 0;

    for (const fighterData of shuffled) {
        if (availablePoints <= 0) break;
        if (fighterData.items.length >= MAX_ITEMS) continue;
        if (gunnerCount >= maxGunners) continue; // this fighter stays melee

        const affordable = WEAPONS.filter(id =>
            availablePoints >= ITEM_DEFS[id].cost && canEquip(id, fighterData.items)
        );
        if (affordable.length === 0) continue;

        const pick = affordable[Math.floor(Math.random() * affordable.length)];
        fighterData.items.push(pick);
        availablePoints -= ITEM_DEFS[pick].cost;
        gunnerCount++;
    }

    // ---- Pass 2: spread upgrade items with remaining budget ----
    // Keep cycling through fighters until budget runs out or no item fits.
    let madeProgress = true;
    while (availablePoints > 0 && madeProgress) {
        madeProgress = false;
        const pass = fighters.slice().sort(() => Math.random() - 0.5);

        for (const fighterData of pass) {
            if (availablePoints <= 0) break;
            if (fighterData.items.length >= MAX_ITEMS) continue;

            const candidates = ALL_UPGRADES.filter(id =>
                availablePoints >= ITEM_DEFS[id].cost && canEquip(id, fighterData.items)
            );
            if (candidates.length === 0) continue;

            const pick = candidates[Math.floor(Math.random() * candidates.length)];
            fighterData.items.push(pick);
            availablePoints -= ITEM_DEFS[pick].cost;
            madeProgress = true;
        }
    }
    
    return {
        fighters: fighters,
        pointsUsed: totalPoints - availablePoints,
        nextId: currentId
    };
}

/**
 * Generate both player and enemy teams
 * @param {number} pointsPerTeam - Points budget for each team
 * @returns {Object} Both teams {playerTeam, enemyTeam, nextId}
 */
export function generateBothTeams(pointsPerTeam) {
    const playerResult = generateTeam('player', pointsPerTeam, 1);
    const enemyResult = generateTeam('enemy', pointsPerTeam, playerResult.nextId);
    
    return {
        playerTeam: playerResult.fighters,
        enemyTeam: enemyResult.fighters,
        nextId: enemyResult.nextId
    };
}

/**
 * Assign random stats to fighter data
 * This is called after Fighter instance is created
 * @param {Object} fighterData - Fighter data object
 * @returns {Object} Stats configuration
 */
export function generateFighterStats() {
    // HP and speed always total 15; both in range [5,10]
    const hp       = Math.floor(Math.random() * 4) + 4; // 4–7
    const speed    = 13 - hp;                            // 6–9
    const accuracy = Math.floor(Math.random() * 6) + 5; // 5–10
    return {
        hp,
        maxHp: hp,
        moveRange: 1,
        speed,
        attackRange: 1,
        damage: 1,
        attacksPerTurn: 1,
        accuracy
    };
}
