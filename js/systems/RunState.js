/**
 * RunState — persistent campaign state for roguelike mode.
 * Lives at window.runState; serialised nowhere (session-only).
 */

import { ROGUELIKE_STARTING_COINS, PLAYER_STARTING_SHIELD, STARTING_ITEMS, ITEM_UNLOCK_ROUNDS,
         ELITE_ROUNDS, BOSS_ROUNDS, ELITE_COIN_BONUS, BOSS_COIN_BONUS } from '../config/gameConfig.js';

/**
 * Shared roster reset used by both RunState and OverworldRunState.
 * Restores full HP, shield, and alive status for every fighter in the roster.
 * @param {Array} roster - Array of Fighter instances
 */
export function resetRosterShields(roster) {
    for (const f of roster) {
        f.isAlive    = true;
        f.stats.hp   = f.stats.maxHp;
        f.resetShield(PLAYER_STARTING_SHIELD);
    }
}

export class RunState {
    constructor() {
        this.isRunActive       = false;
        this.round             = 1;
        this.spendablePoints   = 0;
        this.permanentRoster   = [];   // Fighter instances that persist across battles
        this.unequippedItems   = [];   // item ID strings sitting in the player's inventory
        this.totalKills        = 0;
        this._nextFighterId    = 1;
        // ── Leveling ──────────────────────────────────────────────────
        this.xp    = 0;  // total XP accumulated this run
        this.level = 1;  // current level (1-5)
    }

    // ── XP thresholds: cumulative XP needed to reach each level ────────────
    // Level 1 = 0 (start).  Level 2 = 15 XP.  Level 3 = 35.  Level 4 = 65.  Level 5 = 105.
    static XP_THRESHOLDS = [15, 35, 65, 105, Infinity];

    /** Max roster slots for current level: Lv1=3, Lv2=4, Lv3=5, Lv4=6, Lv5=7 */
    get maxRosterSize() { return Math.min(7, 2 + this.level); }

    /** XP earned from beating the current round */
    xpForRound() { return 10 + (this.round - 1) * 3; }

    /**
     * Add XP and level up if threshold reached.
     * @returns {number} how many levels were gained (0 if none)
     */
    addXP(n) {
        this.xp += n;
        let gained = 0;
        while (this.level < 5 && this.xp >= RunState.XP_THRESHOLDS[this.level - 1]) {
            this.level++;
            gained++;
        }
        return gained;
    }

    // ── Run lifecycle ──────────────────────────────────────────────────────

    initRun() {
        this.isRunActive     = true;
        this.round           = 1;
        this.spendablePoints = ROGUELIKE_STARTING_COINS;
        this.roundBudget     = ROGUELIKE_STARTING_COINS;
        this.permanentRoster = [];
        this.unequippedItems = [...STARTING_ITEMS];
        this.discoveredItems  = Object.entries(ITEM_UNLOCK_ROUNDS)
            .filter(([, round]) => round <= 1)
            .map(([id]) => id);
        this.totalKills      = 0;
        this._nextFighterId  = 1;
        this.xp              = 0;
        this.level           = 1;
    }

    endRun() {
        this.isRunActive = false;
    }

    // ── Economy ───────────────────────────────────────────────────────────

    addPoints(n)  {
        this.spendablePoints += n;
        window.updateLeftPtsDisplay?.();
    }
    spendPoints(n) {
        if (n > this.spendablePoints) return false;
        this.spendablePoints -= n;
        window.updateLeftPtsDisplay?.();
        return true;
    }

    addCoins(n) { return this.addPoints(n); }
    spendCoins(n) { return this.spendPoints(n); }
    get coins() { return this.spendablePoints; }

    // ── Roster management ─────────────────────────────────────────────────

    addFighter(fighter) {
        fighter.id = this._nextFighterId++;
        fighter.isPermanent = true;
        this.permanentRoster.push(fighter);
    }

    /**
     * Called when a permanent roster fighter dies in battle.
     * Marks them dead; they are filtered out before the next battle.
     */
    removeFighter(fighterId) {
        const f = this.permanentRoster.find(f => f.id === fighterId);
        if (f) f.isPermanent = false; // effectively dropped from roster
        this.permanentRoster = this.permanentRoster.filter(f => f.isPermanent);
    }

    /**
     * Reset all permanent fighters between battles: restore full HP and mark alive.
     */
    resetFighterShields() {
        resetRosterShields(this.permanentRoster);
    }

    // ── Item management ───────────────────────────────────────────────────

    addItem(itemId)     {
        this.unequippedItems.push(itemId);
        // Grow the shared item pool so enemies can also use newly discovered items
        if (!this.discoveredItems) this.discoveredItems = [...STARTING_ITEMS];
        if (!this.discoveredItems.includes(itemId)) this.discoveredItems.push(itemId);
    }
    consumeItem(itemId) {
        const idx = this.unequippedItems.indexOf(itemId);
        if (idx === -1) return false;
        this.unequippedItems.splice(idx, 1);
        return true;
    }

    // ── Budget helper ─────────────────────────────────────────────────────

    /**
     * Returns the total point cost of the permanent roster.
     * This is used as the enemy budget so fights always match player power.
     */
    computeTeamCost() {
        return this.permanentRoster.reduce((sum, f) => sum + f.computeCost(), 0);
    }

    // ── Round progression ─────────────────────────────────────────────────

    advanceRound() {
        this.round++;
        // roundBudget is set at "Lock In Team" time from actual roster card costs,
        // so it always matches what the player spent — do not override it here.
        // Expand the enemy item pool with any items newly unlocked this round.
        if (!this.discoveredItems) this.discoveredItems = [];
        for (const [id, unlockRound] of Object.entries(ITEM_UNLOCK_ROUNDS)) {
            if (unlockRound === this.round && !this.discoveredItems.includes(id)) {
                this.discoveredItems.push(id);
            }
        }
    }
    // r1→4, r2→4, r3→5, r4→5, r5→6, r6→6, r8→7, r10→8 — much gentler than the old 6+round
    pointsForRound() { return 3 + Math.ceil(this.round / 2); }

    /**
     * Enemy budget: player's roster cost + round-based escalation that starts immediately.
     * Even match on round 1; +2 coins of pressure per round thereafter.
     */
    enemyBudget() {
        const FIGHTER_COST = 9; // mirrors FIGHTER_BASE_COST
        const minBase = Math.max(FIGHTER_COST, this.permanentRoster.length * FIGHTER_COST);
        const base = (this.roundBudget && this.roundBudget > 0) ? this.roundBudget : minBase;
        // Escalation kicks in immediately: +2 per round (r1=0, r2=2, r5=8, r10=18)
        const escalation = Math.floor((this.round - 1) * 2);
        return Math.max(minBase, base) + escalation;
    }

    /**
     * Items available in the shop/reward pool at the current round.
     * Gated by ITEM_UNLOCK_ROUNDS so new items roll in gradually.
     */
    unlockedItems() {
        return Object.entries(ITEM_UNLOCK_ROUNDS)
            .filter(([, unlockRound]) => unlockRound <= this.round)
            .map(([id]) => id);
    }

    // ── Milestone round helpers ───────────────────────────────────────────

    /** Round 3, 6, … — harder enemy, bonus coins on win */
    isEliteRound() { return ELITE_ROUNDS.includes(this.round); }
    /** Round 6, … — buffed boss fighter, free item pick on win */
    isBossRound()  { return BOSS_ROUNDS.includes(this.round); }
    /** Coin bonus awarded to the player for clearing a milestone round */
    milestoneBonus() {
        if (this.isBossRound())  return BOSS_COIN_BONUS;
        if (this.isEliteRound()) return ELITE_COIN_BONUS;
        return 0;
    }
}

// Singleton — accessible anywhere as window.runState
export const runState = new RunState();
window.runState  = runState;
window.RunState  = RunState;  // expose class so XP_THRESHOLDS is reachable globally
