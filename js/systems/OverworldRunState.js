/**
 * OverworldRunState
 * Persistent state for the Overworld Campaign mode.
 * API-compatible with RunState so PostBattleScreen, ShopScreen, etc. work unchanged.
 * When initOverworldRun() is called, window.runState is swapped to this instance.
 * When endOverworldRun() is called, window.runState is restored.
 */

import {
    ROGUELIKE_STARTING_COINS, PLAYER_STARTING_SHIELD, STARTING_ITEMS, ITEM_UNLOCK_ROUNDS,
    BOSS_COIN_BONUS, ELITE_COIN_BONUS,
} from '../config/gameConfig.js';
import { resetRosterShields } from './RunState.js';

export class OverworldRunState {
    constructor() {
        this._savedRunState   = null;
        this.isRunActive      = false;
        this.round            = 1;
        this.spendablePoints  = 0;
        this.roundBudget      = 0;
        this.permanentRoster  = [];
        this.unequippedItems  = [];
        this.discoveredItems  = [];
        this.totalKills       = 0;
        this._nextFighterId   = 1000;
        this.xp               = 0;
        this.level            = 1;
        // Overworld-specific
        this.mapData          = null;
        this.currentNodeId    = null;
        this.completedNodeIds = new Set();
    }

    // ── XP / Level (mirrors RunState) ────────────────────────────────────────

    static XP_THRESHOLDS = [15, 35, 65, 105, Infinity];

    get maxRosterSize() { return Math.min(7, 2 + this.level); }

    xpForRound() { return 10 + (this.round - 1) * 3; }

    addXP(n) {
        this.xp += n;
        let gained = 0;
        while (this.level < 5 && this.xp >= OverworldRunState.XP_THRESHOLDS[this.level - 1]) {
            this.level++;
            gained++;
        }
        return gained;
    }

    // ── Lifecycle ─────────────────────────────────────────────────────────────

    /**
     * Initialise a fresh overworld run and swap window.runState → this instance
     * so all existing screens (PostBattleScreen, ShopScreen…) work transparently.
     */
    initOverworldRun() {
        if (window.runState && window.runState !== this) {
            this._savedRunState = window.runState;
        }
        window.runState = this;

        this.isRunActive      = true;
        this.round            = 1;
        this.spendablePoints  = ROGUELIKE_STARTING_COINS;
        this.roundBudget      = ROGUELIKE_STARTING_COINS;
        this.permanentRoster  = [];
        this.unequippedItems  = [...STARTING_ITEMS];
        this.discoveredItems  = Object.entries(ITEM_UNLOCK_ROUNDS)
            .filter(([, r]) => r <= 1)
            .map(([id]) => id);
        this.totalKills       = 0;
        this._nextFighterId   = 1000;
        this.xp               = 0;
        this.level            = 1;
        this.mapData          = null;
        this.currentNodeId    = null;
        this.completedNodeIds = new Set();
    }

    /** Alias so code calling rs.initRun() also works. */
    initRun() { return this.initOverworldRun(); }

    endOverworldRun() {
        this.isRunActive = false;
        if (this._savedRunState) {
            window.runState     = this._savedRunState;
            this._savedRunState = null;
        }
        window._overworldMode = false;
    }

    endRun() { return this.endOverworldRun(); }

    // ── Overworld map management ──────────────────────────────────────────────

    setMap(mapData) {
        this.mapData       = mapData;
        this.currentNodeId = mapData.startId;
    }

    moveToNode(id) {
        this.currentNodeId = id;
    }

    completeNode(id) {
        this.completedNodeIds.add(id);
    }

    getCurrentNode() {
        if (!this.mapData) return null;
        return this.mapData.nodes.find(n => n.id === this.currentNodeId) ?? null;
    }

    getAvailableNextNodes() {
        if (!this.mapData) return [];
        return this.mapData.edges
            .filter(e => e.from === this.currentNodeId)
            .map(e => this.mapData.nodes.find(n => n.id === e.to))
            .filter(Boolean);
    }

    // ── Economy (mirrors RunState) ────────────────────────────────────────────

    addPoints(n) {
        this.spendablePoints += n;
        window.updateLeftPtsDisplay?.();
    }

    spendPoints(n) {
        if (n > this.spendablePoints) return false;
        this.spendablePoints -= n;
        window.updateLeftPtsDisplay?.();
        return true;
    }

    addCoins(n)   { return this.addPoints(n); }
    spendCoins(n) { return this.spendPoints(n); }
    get coins()   { return this.spendablePoints; }

    // ── Roster (mirrors RunState) ─────────────────────────────────────────────

    addFighter(fighter) {
        fighter.id          = this._nextFighterId++;
        fighter.isPermanent = true;
        this.permanentRoster.push(fighter);
    }

    removeFighter(fighterId) {
        const f = this.permanentRoster.find(f => f.id === fighterId);
        if (f) f.isPermanent = false;
        this.permanentRoster = this.permanentRoster.filter(f => f.isPermanent);
    }

    resetFighterShields() {
        resetRosterShields(this.permanentRoster);
    }

    computeTeamCost() {
        return this.permanentRoster.reduce((sum, f) => sum + f.computeCost(), 0);
    }

    // ── Items (mirrors RunState) ──────────────────────────────────────────────

    addItem(itemId) {
        this.unequippedItems.push(itemId);
        if (!this.discoveredItems.includes(itemId)) this.discoveredItems.push(itemId);
    }

    consumeItem(itemId) {
        const idx = this.unequippedItems.indexOf(itemId);
        if (idx === -1) return false;
        this.unequippedItems.splice(idx, 1);
        return true;
    }

    unlockedItems() {
        return Object.entries(ITEM_UNLOCK_ROUNDS)
            .filter(([, r]) => r <= this.round)
            .map(([id]) => id);
    }

    // ── Round progression (mirrors RunState) ──────────────────────────────────

    advanceRound() {
        this.round++;
        if (!this.discoveredItems) this.discoveredItems = [];
        for (const [id, unlockRound] of Object.entries(ITEM_UNLOCK_ROUNDS)) {
            if (unlockRound === this.round && !this.discoveredItems.includes(id)) {
                this.discoveredItems.push(id);
            }
        }
    }

    pointsForRound() { return 3 + Math.ceil(this.round / 2); }

    /**
     * Enemy budget: uses the current overworld node's pre-computed budget if available,
     * otherwise falls back to roster-based calculation for any generic callers.
     */
    enemyBudget() {
        const node = this.getCurrentNode();
        if (node?.budget) return node.budget;
        const FC = 9;
        return Math.max(FC, this.permanentRoster.length * FC) + (this.round - 1) * 2;
    }

    // ── Milestone helpers (mirrors RunState, but based on node type) ─────────

    isBossRound()  { return this.getCurrentNode()?.type === 'boss'; }
    isEliteRound() { return this.getCurrentNode()?.type === 'elite'; }

    milestoneBonus() {
        if (this.isBossRound())  return BOSS_COIN_BONUS;
        if (this.isEliteRound()) return ELITE_COIN_BONUS;
        return 0;
    }
}

export const overworldRunState = new OverworldRunState();
window.overworldRunState = overworldRunState;
