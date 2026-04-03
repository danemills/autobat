// LEGACY — Canvas version only (index-canvas.html). DO NOT ADD NEW FEATURES HERE.
// Canonical Fighter class: js/entities/Fighter.js
// This file will be deleted in Phase 9.

// =======================
// FIGHTER CLASS & UPGRADES
// =======================

// Basic upgrades available at start (max 2 levels)
const BASIC_UPGRADES = [
    { type: 'hp',          label: 'HP',       maxLevel: 2, icon: '♥' },
    { type: 'move',        label: 'Move',     maxLevel: 2, icon: '→' },
    { type: 'moveSpeed',   label: 'Move Spd', maxLevel: 2, icon: '🦶' },
    { type: 'attackSpeed', label: 'Atk Spd',  maxLevel: 2, icon: '⚡' },
    { type: 'attacks',     label: 'Attacks',  maxLevel: 2, icon: '⚔' }
];

// Fighter class - represents a character on the grid
class Fighter {
    constructor(id, team, x, y) {
        this.id = id;
        this.team = team;
        this.x = x;
        this.y = y;
        // Items: up to 2, e.g. ['basicGun']
        this.items = [];
        this.stats = {
            hp: 3, // will be overwritten below
            maxHp: 10,
            moveRange: 1,
            attackRange: 1,
            attacksPerTurn: 1,
            damage: 1, // base melee damage
            moveSpeed: 5,    // governs how often this fighter moves
            attackSpeed: 5,  // governs how often this fighter attacks
        };
        this.skills = {
            meleeAttack: true, // default: melee
            rangedAttack: false, // will be set by item
            diagonalMelee: false,
            pierceAttack: false,
            multipleProjectiles: 1,
            aoeRadius: 0,
            shield: 0
        };
        this.isAlive = true;
        this.animX = x;
        this.animY = y;
        this.moveTally   = 0;  // accumulates moveSpeed until >= 10 to move
        this.attackTally = 0;  // accumulates attackSpeed until >= 10 to attack
        // (removed misplaced computeCost code)
        const { canvas, palette } = generateFaceCanvas();
        this.faceCanvas = canvas; // Generate unique face
        this.facePalette = palette; // Store skin palette for rendering hands
        this.name = generateAgentName(); // Generate unique name
        // Clamp speeds into allowed range
        if (typeof MAX_SPEED !== 'undefined') {
            this.stats.moveSpeed   = Math.max(MIN_SPEED, Math.min(MAX_SPEED, this.stats.moveSpeed));
            this.stats.attackSpeed = Math.max(MIN_SPEED, Math.min(MAX_SPEED, this.stats.attackSpeed));
        }

        // Head recoil animation state
        this.headRecoil = {
            active: false, // true if animating
            t: 0,         // progress 0..1
            direction: 1, // 1 = back, -1 = forward (for future use)
        };

        // Damage number recoil animation state
        this.damageRecoil = {
            active: false,
            t: 0,
            value: 0,
            dir: {x: 0, y: -1},
        };

        // Assign random HP between 4 and 10 (inclusive) at creation
        this.stats.hp = Math.floor(Math.random() * 7) + 4;
        this.stats.maxHp = 10;
    }

    // Create a copy of this fighter
    clone() {
        const f = new Fighter(this.id, this.team, this.x, this.y);
        f.items = [...this.items];
        f.stats = {...this.stats};
        f.skills = {...this.skills};
        f.isAlive = this.isAlive;
        f.totalCost = this.totalCost;
        f.faceCanvas = this.faceCanvas; // Share the same face canvas
        f.facePalette = this.facePalette; // Share the same skin palette
        f.name = this.name; // Share the same name
        f.headRecoil   = {...this.headRecoil};
        f.damageRecoil = {...this.damageRecoil};
        f.moveTally    = this.moveTally;
        f.attackTally  = this.attackTally;
        return f;
    }

    // Compute the total cost of this fighter (base + items + upgrades)
    computeCost() {
        let cost = typeof FIGHTER_COST !== 'undefined' ? FIGHTER_COST : 3;
        // Add item costs
        if (Array.isArray(this.items)) {
            for (const item of this.items) {
                if (typeof ITEM_DEFS !== 'undefined' && ITEM_DEFS[item]) {
                    cost += ITEM_DEFS[item].cost;
                }
            }
        }
        // Add upgrade costs (count stats above base)
        // Base stats: hp=3, moveRange=1, moveSpeed=5, attackSpeed=5, attacksPerTurn=1
        cost += Math.max(0, (this.stats.hp          || 0) - 3);
        cost += Math.max(0, (this.stats.moveRange    || 0) - 1);
        cost += Math.max(0, (this.stats.moveSpeed    || 0) - 5);
        cost += Math.max(0, (this.stats.attackSpeed  || 0) - 5);
        cost += Math.max(0, (this.stats.attacksPerTurn || 0) - 1);
        // Add for special skills
        if (this.skills.diagonalMelee) cost++;
        if (this.skills.pierceAttack) cost++;
        if (this.skills.rangedAttack && !this.skills.meleeAttack) cost++;
        if ((this.skills.multipleProjectiles || 1) > 1) cost += (this.skills.multipleProjectiles - 1);
        if ((this.skills.aoeRadius || 0) > 0) cost += this.skills.aoeRadius;
        if ((this.skills.shield || 0) > 0) cost += this.skills.shield;
        return cost;
    }
}
