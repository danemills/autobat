/**
 * Item Database
 * Defines all items, their costs, and effects on fighters
 */

export const ITEM_DEFS = {
    basicGun: {
        id: 'basicGun',
        name: 'Basic Gun',
        cost: 3,
        description: 'Ranged attacks at range 3. Switches off melee.',
        icon: '🔫',
        statBonuses: { rng: 3 },   // all 3 shown yellow; clears base melee range
        replacesMelee: true,       // base melee RNG (1) becomes 0 in the UI
        abilities: ['Ranged'],
        applyToFighter: (fighter) => {
            fighter.skills.rangedAttack = true;
            fighter.skills.meleeAttack = false;
            fighter.stats.attackRange = 3;
        },
        removeFromFighter: (fighter) => {
            fighter.skills.rangedAttack = false;
            fighter.skills.meleeAttack = true;
            fighter.stats.attackRange = 1;
            fighter.skills.pierceAttack = false;
            fighter.skills.multipleProjectiles = 1;
        }
    },

    brassKnuckles: {
        id: 'brassKnuckles',
        name: 'Brass Knuckles',
        cost: 2,
        description: '+1 melee damage.',
        icon: '👊',
        statBonuses: { dmg: 1 },
        abilities: [],
        conflictsWith: ['basicGun'],
        applyToFighter: (fighter) => {
            fighter.stats.damage += 1;
        },
        removeFromFighter: (fighter) => {
            fighter.stats.damage = Math.max(1, fighter.stats.damage - 1);
        }
    },

    bodyArmor: {
        id: 'bodyArmor',
        name: 'Body Armor',
        cost: 2,
        description: 'Absorbs 2 damage from every hit.',
        icon: '🛡️',
        statBonuses: {},
        abilities: ['Armor 2'],
        conflictsWith: [],
        applyToFighter: (fighter) => {
            fighter.skills.shield += 2;
        },
        removeFromFighter: (fighter) => {
            fighter.skills.shield = Math.max(0, fighter.skills.shield - 2);
        }
    },

    longSword: {
        id: 'longSword',
        name: 'Long Sword',
        cost: 2,
        description: 'Reach 2 tiles in cardinal directions. -3 attack speed.',
        icon: '⚔️',
        statBonuses: { atk: -3 },
        abilities: ['Reach 2'],
        conflictsWith: ['basicGun'],
        applyToFighter: (fighter) => {
            fighter.skills.cardinalReach2 = true;
            fighter.stats.attackSpeed = Math.max(1, fighter.stats.attackSpeed - 3);
        },
        removeFromFighter: (fighter) => {
            fighter.skills.cardinalReach2 = false;
            fighter.stats.attackSpeed += 3;
        }
    },

    bladeGloves: {
        id: 'bladeGloves',
        name: 'Diagonal Melee',
        cost: 1,
        description: 'Enables 8-directional melee — fighter can strike diagonal tiles.',
        icon: '↗️',
        statBonuses: {},
        abilities: ['Diagonal'],
        conflictsWith: ['basicGun'],
        applyToFighter: (fighter) => {
            fighter.skills.diagonalMelee = true;
        },
        removeFromFighter: (fighter) => {
            fighter.skills.diagonalMelee = false;
        }
    },

    // ── Round 3 unlocks ────────────────────────────────────────────────────────

    medkit: {
        id: 'medkit',
        name: 'Medkit',
        cost: 2,
        description: '+3 max HP.',
        icon: '💊',
        statBonuses: { hp: 3 },
        abilities: [],
        conflictsWith: [],
        applyToFighter: (fighter) => {
            fighter.stats.maxHp += 3;
            fighter.stats.hp    += 3;
        },
        removeFromFighter: (fighter) => {
            fighter.stats.maxHp = Math.max(1, fighter.stats.maxHp - 3);
            fighter.stats.hp    = Math.min(fighter.stats.hp, fighter.stats.maxHp);
        }
    },

    // ── Round 4 unlocks ────────────────────────────────────────────────────────

    climbingShoes: {
        id: 'climbingShoes',
        name: 'Climbing Shoes',
        cost: 2,
        description: 'Move onto elevated walls. From high ground: ranged +1 range & +3 accuracy; melee -3 accuracy.',
        icon: '🥾',
        statBonuses: {},
        abilities: ['Climb'],
        conflictsWith: [],
        applyToFighter: (fighter) => {
            fighter.skills.canClimb = true;
        },
        removeFromFighter: (fighter) => {
            fighter.skills.canClimb = false;
        }
    },

    // ── Round 5 unlocks ────────────────────────────────────────────────────────

    swiftBoots: {
        id: 'swiftBoots',
        name: 'Swift Boots',
        cost: 2,
        description: '+3 move speed.',
        icon: '👟',
        statBonuses: { spd: 3 },
        abilities: [],
        conflictsWith: [],
        applyToFighter: (fighter) => {
            fighter.stats.moveSpeed += 3;
        },
        removeFromFighter: (fighter) => {
            fighter.stats.moveSpeed = Math.max(1, fighter.stats.moveSpeed - 3);
        }
    },

    sniperScope: {
        id: 'sniperScope',
        name: 'Sniper Scope',
        cost: 3,
        description: 'Requires Basic Gun. Extends range from 3 to 5.',
        icon: '🔭',
        statBonuses: { rng: 2 },
        abilities: ['Range 5'],
        conflictsWith: ['brassKnuckles', 'longSword', 'bladeGloves'],
        requires: ['basicGun'],
        applyToFighter: (fighter) => {
            fighter.stats.attackRange += 2;
        },
        removeFromFighter: (fighter) => {
            fighter.stats.attackRange = Math.max(1, fighter.stats.attackRange - 2);
        }
    },

    // ── Round 7 unlocks ────────────────────────────────────────────────────────

    battleHardened: {
        id: 'battleHardened',
        name: 'Battle Hardened',
        cost: 4,
        description: '+2 damage and +2 armor.',
        icon: '🪖',
        statBonuses: { dmg: 2 },
        abilities: ['Armor 2'],
        conflictsWith: [],
        applyToFighter: (fighter) => {
            fighter.stats.damage  += 2;
            fighter.skills.shield += 2;
        },
        removeFromFighter: (fighter) => {
            fighter.stats.damage  = Math.max(1, fighter.stats.damage  - 2);
            fighter.skills.shield = Math.max(0, fighter.skills.shield - 2);
        }
    }
};

/**
 * Get item by ID
 * @param {string} itemId - The item identifier
 * @returns {Object|null} Item definition or null if not found
 */
export function getItem(itemId) {
    return ITEM_DEFS[itemId] || null;
}

/**
 * Get all items as an array
 * @returns {Array} Array of all item definitions
 */
export function getAllItems() {
    return Object.values(ITEM_DEFS);
}

/**
 * Apply item to fighter
 * @param {Object} fighter - The fighter to apply the item to
 * @param {string} itemId - The item to apply
 * @returns {boolean} Success status
 */
export function applyItemToFighter(fighter, itemId) {
    const item = getItem(itemId);
    if (!item) return false;
    
    if (!fighter.items) fighter.items = [];
    fighter.items.push(itemId);
    item.applyToFighter(fighter);
    return true;
}

/**
 * Remove item from fighter
 * @param {Object} fighter - The fighter to remove the item from
 * @param {string} itemId - The item to remove
 * @returns {boolean} Success status
 */
export function removeItemFromFighter(fighter, itemId) {
    const item = getItem(itemId);
    if (!item || !fighter.items) return false;
    
    const index = fighter.items.indexOf(itemId);
    if (index === -1) return false;
    
    fighter.items.splice(index, 1);
    item.removeFromFighter(fighter);
    return true;
}
