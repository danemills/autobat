/**
 * Fighter Entity Class
 * Represents an individual fighter with stats, skills, and visual data
 */

import generateAgentName from '../utils/nameGenerator.js';
import { generateFaceCanvas } from '../faceGenerator.js';
import { FIGHTER_COST, MIN_SPEED, MAX_SPEED } from '../config/gameConfig.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';

export default class Fighter {
    /**
     * Create a new fighter
     * @param {number} id - Unique fighter ID
     * @param {string} team - Team name ('player' or 'enemy')
     * @param {number} x - Grid X position
     * @param {number} y - Grid Y position
     */
    constructor(id, team, x, y) {
        this.id = id;
        this.team = team;
        this.x = x;
        this.y = y;
        this.animX = x; // Animated X position for smooth movement
        this.animY = y; // Animated Y position for smooth movement
        this.isAlive = true;
        this.moveTally   = Math.random() * 8; // Random 0-8 for better desync
        this.attackTally = Math.random() * 8; // Independent desync for attack
        this.totalCost = FIGHTER_COST;
        
        // HP + moveSpeed + attackSpeed + intelligence + accuracy = 33, each minimum 5.
        // Four random cut-points split 8 extra points among the five stats.
        const _extra = 8; // 33 - 5*5
        const _r     = [Math.floor(Math.random() * (_extra + 1)),
                        Math.floor(Math.random() * (_extra + 1)),
                        Math.floor(Math.random() * (_extra + 1)),
                        Math.floor(Math.random() * (_extra + 1))].sort((a, b) => a - b);
        const baseHp             = 5 + _r[0];
        const baseMoveSpeed      = 5 + (_r[1] - _r[0]);
        const baseAttackSpeed    = 5 + (_r[2] - _r[1]);
        const baseIntelligence   = 5 + (_r[3] - _r[2]);
        const baseAccuracy       = 5 + (_extra - _r[3]);
        this.stats = {
            hp: baseHp,
            maxHp: baseHp,
            moveRange: 1,
            moveSpeed: baseMoveSpeed,
            attackSpeed: baseAttackSpeed,
            attackRange: 1,
            damage: 1,
            attacksPerTurn: 1,
            intelligence: baseIntelligence,
            accuracy: baseAccuracy
        };
        
        // Skills and abilities
        this.skills = {
            meleeAttack: true,
            rangedAttack: false,
            shield: 0,
            pierceAttack: false,
            diagonalMelee: false,
            multipleProjectiles: 1,  // number of projectiles fired per attack
            aoeRadius: 0             // radius of AoE explosion (0 = none)
        };
        
        // Equipped items
        this.items = [];
        
        // Generate unique visual identity
        const faceData = generateFaceCanvas();
        this.faceCanvas = faceData.canvas;
        this.facePalette = faceData.palette;
        this.isFemale = faceData.isFemale;
        this.name = generateAgentName();

        // Roguelike shield — absorbs damage before HP; reset each battle
        this.shield    = 0;
        this.maxShield = 0;

        // Active status effects from terrain: [{ type, duration, value }]
        this.statusEffects = [];

        // Head recoil animation state (triggered on taking damage)
        this.headRecoil = {
            active: false,
            t: 0,          // progress 0..1
            direction: 1,  // 1 = knocked back, -1 = forward
        };

        // Floating damage number animation state
        this.damageRecoil = {
            active: false,
            t: 0,
            value: 0,
            dir: { x: 0, y: -1 },
        };
    }
    
    /**
     * Calculate the total cost of this fighter including items and upgrades.
     * Base stat thresholds (cost is charged for anything above these):
     *   hp=4, moveRange=1, speed=4, attacksPerTurn=1
     * @returns {number} Total cost in points
     */
    computeCost() {
        let cost = FIGHTER_COST;

        // Item costs
        for (const item of this.items) {
            if (ITEM_DEFS[item]) {
                cost += ITEM_DEFS[item].cost;
            }
        }

        // Upgrade costs (charged for stats raised above the minimum rolled values)
        cost += Math.max(0, (this.stats.hp          || 0) - 4);
        cost += Math.max(0, (this.stats.moveRange    || 0) - 1);
        cost += Math.max(0, (this.stats.moveSpeed     || 0) - 5);
        cost += Math.max(0, (this.stats.attackSpeed   || 0) - 5);
        cost += Math.max(0, (this.stats.intelligence  || 0) - 5);
        cost += Math.max(0, (this.stats.attacksPerTurn || 0) - 1);

        // Skill costs
        if (this.skills.diagonalMelee)  cost++;
        if (this.skills.pierceAttack)   cost++;
        if (this.skills.rangedAttack && !this.skills.meleeAttack) cost++;
        cost += Math.max(0, (this.skills.multipleProjectiles || 1) - 1);
        cost += Math.max(0,  this.skills.aoeRadius || 0);
        cost += Math.max(0,  this.skills.shield    || 0);

        return cost;
    }

    /**
     * Create a deep copy of this fighter (shares faceCanvas reference — intentional)
     * @returns {Fighter} Cloned fighter
     */
    clone() {
        const f = new Fighter(this.id, this.team, this.x, this.y);
        f.animX        = this.animX;
        f.animY        = this.animY;
        f.isAlive      = this.isAlive;
        f.totalCost    = this.totalCost;
        f.stats        = { ...this.stats };
        f.skills       = { ...this.skills };
        f.items        = [ ...this.items ];
        f.faceCanvas   = this.faceCanvas;  // shared — face never changes
        f.facePalette  = this.facePalette;
        f.name         = this.name;
        f.headRecoil   = { ...this.headRecoil };
        f.damageRecoil = { ...this.damageRecoil };
        f.moveTally    = this.moveTally;
        f.attackTally  = this.attackTally;
        f.shield       = this.shield;
        f.maxShield    = this.maxShield;
        return f;
    }
    
    /**
     * Add an item to this fighter
     * @param {string} itemId - The item ID to add
     * @returns {boolean} Success status
     */
    addItem(itemId) {
        const itemDef = ITEM_DEFS[itemId];
        if (!itemDef) return false;
        
        this.items.push(itemId);
        itemDef.applyToFighter(this);
        this.totalCost = this.computeCost();
        return true;
    }
    
    /**
     * Remove an item from this fighter
     * @param {string} itemId - The item ID to remove
     * @returns {boolean} Success status
     */
    removeItem(itemId) {
        const itemDef = ITEM_DEFS[itemId];
        if (!itemDef) return false;
        
        const index = this.items.indexOf(itemId);
        if (index === -1) return false;
        
        this.items.splice(index, 1);
        itemDef.removeFromFighter(this);
        this.totalCost = this.computeCost();
        return true;
    }
    
    /**
     * Check if fighter can act (is alive and has speed)
     * @returns {boolean} True if fighter can act
     */
    canAct() {
        return this.isAlive && ((this.stats.moveSpeed || 0) > 0 || (this.stats.attackSpeed || 0) > 0);
    }
    
    /**
     * Get HP as a percentage
     * @returns {number} HP ratio (0-1)
     */
    getHPRatio() {
        return this.stats.maxHp > 0 ? this.stats.hp / this.stats.maxHp : 0;
    }
    
    /**
     * Take damage — shield absorbs first, then HP.
     * @param {number} amount - Damage amount
     * @returns {boolean} True if fighter died from this damage
     */
    takeDamage(amount) {
        // Drain shield first
        if (this.shield > 0) {
            const absorbed = Math.min(this.shield, amount);
            this.shield -= absorbed;
            amount -= absorbed;
        }
        if (amount <= 0) return false;

        this.stats.hp = Math.max(0, this.stats.hp - amount);

        if (this.stats.hp <= 0 && this.isAlive) {
            this.isAlive = false;
            return true; // Died
        }
        return false;
    }

    /**
     * Reset this fighter's shield (called before each battle in roguelike mode)
     * @param {number} amount - Shield HP to grant
     */
    resetShield(amount) {
        this.shield    = amount;
        this.maxShield = amount;
    }
    
    /**
     * Heal the fighter
     * @param {number} amount - Heal amount
     */
    heal(amount) {
        this.stats.hp = Math.min(this.stats.maxHp, this.stats.hp + amount);
    }
    
    /**
     * Get a display string for this fighter
     * @returns {string} Fighter description
     */
    toString() {
        return `${this.name} (${this.team}) [${this.stats.hp}/${this.stats.maxHp} HP]`;
    }
}
