/**
 * ShopScreen
 * Between-battle shop: buy fighters (8-10c) and items (at def.cost).
 * Accessible via the SHOP card in BattleSelectScreen.
 */

import Fighter from '../entities/Fighter.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';
import { RunState } from '../systems/RunState.js';

const OVERLAY_ID = 'shop-screen';

// ── Style tokens (derived from COLORS in gameConfig.js) ──────────────────────────────────────────────────
const PANEL_BG   = '#090909';
const FONT       = "'Inter','Segoe UI',Arial,sans-serif";
const ACCENT     = '#44aa66';       // shop positive actions
const GOLD       = '#ffe066';       // coins
const MUTED      = '#52555c';
const CARD_BG    = 'rgba(16,18,20,0.97)';
const DIVIDER    = '1px solid #1e2228';

export class ShopScreen {
    constructor() {
        this._el       = null;
        this._fighters = [];  // {fighter, price, bought}[3]
        this._items    = [];  // {itemId, price, bought}[3]
    }

    // ── Public API ────────────────────────────────────────────────────────────

    show() {
        this._generate();
        this._build();
        if (this._el) this._el.style.display = 'flex';
    }

    hide() {
        if (this._el) {
            this._el.style.display = 'none';
            this._el.remove();
            this._el = null;
        }
    }

    // ── Data generation ───────────────────────────────────────────────────────

    _generate() {
        this._fighters = [];
        this._items    = [];

        // One slightly weaker (−2 pts), one standard, one slightly stronger (+2 pts).
        // Shuffle so the bargain / premium aren't always in the same card slot.
        const tiers = [-2, 0, 2].sort(() => Math.random() - 0.5);

        for (let i = 0; i < 3; i++) {
            const extraBonus = tiers[i];     // −2 | 0 | +2
            const _extra     = 8 + extraBonus; // 6 | 8 | 10 total bonus pts

            // Same stat-roll algorithm as Fighter constructor — 4 cut-points for 5 stats
            const _r = [
                Math.floor(Math.random() * (_extra + 1)),
                Math.floor(Math.random() * (_extra + 1)),
                Math.floor(Math.random() * (_extra + 1)),
                Math.floor(Math.random() * (_extra + 1)),
            ].sort((a, b) => a - b);

            const f = new Fighter(9000 + i, 'player', 0, 0);
            f.stats.hp           = 5 + _r[0];
            f.stats.maxHp        = f.stats.hp;
            f.stats.moveSpeed    = 5 + (_r[1] - _r[0]);
            f.stats.attackSpeed  = 5 + (_r[2] - _r[1]);
            f.stats.intelligence = 5 + (_r[3] - _r[2]);
            f.stats.accuracy     = 5 + (_extra - _r[3]);

            // Base price 9c; cheaper for weaker, pricier for stronger
            const price = 12 + extraBonus; // 10 | 12 | 14 (slightly higher for slower progression)
            this._fighters.push({ fighter: f, price, bought: false });
        }

        const rs = window.runState;
        const allKeys = Object.keys(ITEM_DEFS);
        const availableKeys = (rs?.isRunActive && rs.unlockedItems)
            ? rs.unlockedItems()
            : allKeys;
        const shuffled = availableKeys.slice().sort(() => Math.random() - 0.5);
        for (const itemId of shuffled.slice(0, 3)) {
            this._items.push({ itemId, price: ITEM_DEFS[itemId].cost, bought: false });
        }
    }

    // ── Build DOM ─────────────────────────────────────────────────────────────

    _build() {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:absolute', 'inset:0', 'z-index:25000',
            `background:${PANEL_BG}`,
            'display:flex', 'flex-direction:column',
            'align-items:center', 'justify-content:flex-start',
            'gap:28px', 'padding:92px 24px 24px', 'box-sizing:border-box',
            'overflow-y:auto',
        ].join(';');
        this._el = backdrop;
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        // Header
        const coins = window.runState?.coins ?? window.runState?.spendablePoints ?? 0;
        const rs    = window.runState;
        const rosterCur  = rs?.permanentRoster?.length ?? 0;
        const rosterMax  = rs?.maxRosterSize ?? 7;
        const level      = rs?.level ?? 1;
        const xp         = rs?.xp ?? 0;
        const nextXP     = RunState && rs ? (RunState.XP_THRESHOLDS?.[level - 1] ?? Infinity) : Infinity;
        const xpLabel    = nextXP === Infinity ? 'MAX' : `${xp} / ${nextXP}`;
        backdrop.insertAdjacentHTML('beforeend', `
            <div style="text-align:center;">
                <div style="font-family:'VT323',monospace;font-size:44px;color:#c4c8d0;
                            letter-spacing:4px;">SHOP</div>
                <div id="shop-coin-display" style="font-family:${FONT};font-size:13px;
                    color:${GOLD};margin-top:4px;font-weight:700;">
                    🪙 ${coins} coins available
                </div>
                <div style="font-family:${FONT};font-size:11px;color:#aaa;margin-top:6px;display:flex;gap:16px;justify-content:center;align-items:center;flex-wrap:wrap;">
                    <span style="color:#5580cc;">Lv ${level}</span>
                    <span style="color:#888;">XP: ${xpLabel}${nextXP !== Infinity ? ' → Lv '+(level+1) : ''}</span>
                    <span style="color:${rosterCur >= rosterMax ? '#cc4444' : ACCENT};">Roster: ${rosterCur} / ${rosterMax}</span>
                    ${rosterCur >= rosterMax ? '<span style="color:#ff6666;font-size:10px;">(roster full — win more battles to level up)</span>' : ''}
                </div>
            </div>
        `);

        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:36px;align-items:flex-start;justify-content:center;flex-wrap:wrap;';
        backdrop.appendChild(row);

        // Fighters for sale
        const fighterCol   = this._makeColumn('FIGHTERS FOR HIRE', 'Permanent roster additions.');
        const fighterCards = document.createElement('div');
        fighterCards.style.cssText = 'display:flex;gap:14px;flex-wrap:wrap;justify-content:center;';
        this._fighters.forEach((entry, idx) => {
            fighterCards.appendChild(this._makeFighterCard(entry, idx));
        });
        fighterCol.appendChild(fighterCards);
        row.appendChild(fighterCol);

        // Items for sale
        const itemCol   = this._makeColumn('ITEMS FOR SALE', 'Added to your unequipped inventory.');
        const itemCards = document.createElement('div');
        itemCards.style.cssText = 'display:flex;gap:14px;flex-wrap:wrap;justify-content:center;';
        this._items.forEach((entry, idx) => {
            itemCards.appendChild(this._makeItemCard(entry, idx));
        });
        itemCol.appendChild(itemCards);
        row.appendChild(itemCol);

        // Continue button
        const leaveBtn = document.createElement('button');
        leaveBtn.textContent = 'CONTINUE  ▶';
        leaveBtn.style.cssText = [
            'background:#0e1018', `color:#c4c8d0`,
            'border:1px solid #353a44', 'border-radius:2px',
            'padding:12px 48px', 'font-size:20px',
            "font-family:'VT323',monospace", 'letter-spacing:3px',
            'cursor:pointer', 'transition:background 0.15s,border-color 0.15s',
        ].join(';');
        leaveBtn.addEventListener('mouseenter', () => { leaveBtn.style.background = '#141820'; leaveBtn.style.borderColor = '#5580cc'; });
        leaveBtn.addEventListener('mouseleave', () => { leaveBtn.style.background = '#0e1018'; leaveBtn.style.borderColor = '#353a44'; });
        leaveBtn.onclick = () => {
            this.hide();
            // In overworld mode, mark the shop node complete before continuing.
            if (window._overworldMode) {
                const nodeId = window._currentOverworldNodeId;
                if (nodeId) window.overworldRunState?.completeNode(nodeId);
            }
            window.battleSelectScreen?.show();
        };
        backdrop.appendChild(leaveBtn);
    }

    _makeColumn(heading, sub) {
        const col = document.createElement('div');
        col.style.cssText = 'display:flex;flex-direction:column;gap:10px;align-items:center;';
        col.insertAdjacentHTML('beforeend', `
            <div style="text-align:center;">
                <div style="font-family:${FONT};font-size:11px;color:${ACCENT};
                    font-weight:700;letter-spacing:2px;text-transform:uppercase;">${heading}</div>
                <div style="font-family:${FONT};font-size:10px;color:${MUTED};margin-top:2px;">${sub}</div>
            </div>
        `);
        return col;
    }

    _makeFighterCard(entry, idx) {
        const { fighter, price } = entry;
        const wrapper = document.createElement('div');
        wrapper.id = `shop-fighter-${idx}`;
        wrapper.style.cssText = 'display:flex;flex-direction:column;align-items:stretch;gap:6px;';

        // Full roster card (same look as in-game)
        if (window.buildRosterCardElement) {
            const rosterCard = window.buildRosterCardElement(fighter);
            wrapper.appendChild(rosterCard);
        } else {
            // Fallback: minimal info block
            const s = fighter.stats;
            wrapper.insertAdjacentHTML('beforeend', `
                <div style="font-family:${FONT};font-size:10px;color:#cce;font-weight:700;">${fighter.name}</div>
                <div style="font-family:${FONT};font-size:10px;color:${MUTED};
                            display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;">
                    <span>HP <span style="color:#e2e8f0;">${s.hp}</span></span>
                    <span>Spd <span style="color:#e2e8f0;">${s.moveSpeed}</span></span>
                    <span>Atk <span style="color:#e2e8f0;">${s.attackSpeed}</span></span>
                    <span>Int <span style="color:#e2e8f0;">${s.intelligence}</span></span>
                </div>
            `);
        }

        const btn = document.createElement('button');
        btn.id = `shop-fighter-btn-${idx}`;
        const coins = window.runState?.coins ?? window.runState?.spendablePoints ?? 0;
        btn.disabled  = coins < price;
        btn.style.cssText = this._btnStyle(coins >= price);
        btn.innerHTML = `<span style="font-size:13px;">🪙</span> ${price}c — BUY`;
        btn.onclick   = () => this._buyFighter(idx, btn);
        wrapper.appendChild(btn);
        return wrapper;
    }

    _makeItemCard(entry, idx) {
        const { itemId, price } = entry;
        const def  = ITEM_DEFS[itemId];
        if (!def) return document.createElement('div');
        const card = document.createElement('div');
        card.id = `shop-item-${idx}`;
        card.style.cssText = [
            `background:${CARD_BG}`, 'border:1px solid #2a3040',
            'border-radius:2px', 'padding:12px 14px', 'width:140px',
            'display:flex', 'flex-direction:column', 'align-items:center', 'gap:8px',
            'box-sizing:border-box',
        ].join(';');

        card.insertAdjacentHTML('beforeend', `
            <div style="font-size:32px;line-height:1;">${def.icon}</div>
            <div style="font-family:${FONT};font-size:11px;color:#90b8d8;font-weight:700;text-align:center;">${def.name}</div>
            <div style="font-family:${FONT};font-size:9px;color:${MUTED};text-align:center;line-height:1.4;">${def.description}</div>
        `);

        const btn = document.createElement('button');
        btn.id = `shop-item-btn-${idx}`;
        const coins   = window.runState?.coins ?? window.runState?.spendablePoints ?? 0;
        btn.disabled  = coins < price;
        btn.style.cssText = this._btnStyle(coins >= price);
        btn.innerHTML = `<span style="font-size:13px;">🪙</span> ${price}c — BUY`;
        btn.onclick   = () => this._buyItem(idx, btn);
        card.appendChild(btn);
        return card;
    }

    // ── Purchases ─────────────────────────────────────────────────────────────

    _buyFighter(idx, btn) {
        const entry = this._fighters[idx];
        if (!entry || entry.bought) return;
        const rs = window.runState;
        // Enforce roster size cap gated by player level
        const rosterMax = rs?.maxRosterSize ?? 7;
        if (rs.permanentRoster.length >= rosterMax) {
            this._toast(`Roster full! (${rosterMax} max at Lv ${rs.level}) — level up to unlock more slots`, '#ff6666'); return;
        }
        if (!rs.spendCoins(entry.price)) {
            this._toast(`Need ${entry.price} 🪙`); return;
        }
        entry.bought = true;
        rs.addFighter(entry.fighter);
        // Add a full roster card to the DOM so the fighter appears in the battle
        window.addFighterCardToRoster?.(entry.fighter);
        btn.textContent  = '✓ PURCHASED';
        btn.disabled     = true;
        btn.style.cssText = this._btnStyle(false, true);
        this._refreshCoinDisplay();
        this._refreshBuyButtons();
        window.updateLeftPtsDisplay?.();
        this._toast(`${entry.fighter.name} joined your team!`, ACCENT);
    }

    _buyItem(idx, btn) {
        const entry = this._items[idx];
        if (!entry || entry.bought) return;
        const rs = window.runState;
        if (!rs.spendCoins(entry.price)) {
            this._toast(`Need ${entry.price} 🪙`); return;
        }
        entry.bought = true;
        rs.addItem(entry.itemId);
        btn.textContent  = '✓ PURCHASED';
        btn.disabled     = true;
        btn.style.cssText = this._btnStyle(false, true);
        this._refreshCoinDisplay();
        this._refreshBuyButtons();
        window.refreshItemsContainer?.();
        this._toast(`${ITEM_DEFS[entry.itemId].name} added to inventory!`, ACCENT);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    _refreshCoinDisplay() {
        const coins = window.runState?.coins ?? window.runState?.spendablePoints ?? 0;
        const el = document.getElementById('shop-coin-display');
        if (el) el.textContent = `🪙 ${coins} coins available`;
    }

    _refreshBuyButtons() {
        const coins = window.runState?.coins ?? window.runState?.spendablePoints ?? 0;
        this._fighters.forEach((entry, idx) => {
            if (entry.bought) return;
            const btn = document.getElementById(`shop-fighter-btn-${idx}`);
            if (!btn) return;
            btn.disabled      = coins < entry.price;
            btn.style.cssText = this._btnStyle(coins >= entry.price);
            btn.innerHTML     = `<span style="font-size:13px;">🪙</span> ${entry.price}c — BUY`;
        });
        this._items.forEach((entry, idx) => {
            if (entry.bought) return;
            const btn = document.getElementById(`shop-item-btn-${idx}`);
            if (!btn) return;
            btn.disabled      = coins < entry.price;
            btn.style.cssText = this._btnStyle(coins >= entry.price);
            btn.innerHTML     = `<span style="font-size:13px;">🪙</span> ${entry.price}c — BUY`;
        });
    }

    _btnStyle(canAfford, purchased = false) {
        if (purchased) {
            return [
                'background:#0a2a0a', 'color:#00aa44',
                'border:1px solid #00662288', 'border-radius:4px',
                'padding:5px 10px', `font-family:${FONT}`, 'font-size:11px',
                'font-weight:700', 'cursor:default', 'width:100%',
            ].join(';');
        }
        return [
            canAfford ? 'background:#0c1828' : 'background:#1a1a1a',
            canAfford ? `color:${GOLD}` : 'color:#555',
            canAfford ? `border:1px solid rgba(85,128,204,0.55)` : 'border:1px solid #333',
            'border-radius:4px', 'padding:5px 10px',
            `font-family:${FONT}`, 'font-size:11px', 'font-weight:700',
            canAfford ? 'cursor:pointer' : 'cursor:not-allowed',
            'width:100%',
            canAfford ? 'transition:background 0.15s' : '',
        ].join(';');
    }

    _fighterPrice(f) {
        const total = (f.stats.hp || 0) + (f.stats.moveSpeed || 0) + (f.stats.attackSpeed || 0);
        return total <= 17 ? 8 : total >= 21 ? 10 : 9;
    }

    _toast(msg, color = '#ff6666') {
        const t = document.createElement('div');
        t.style.cssText = [
            'position:absolute', 'bottom:60px', 'left:50%', 'transform:translateX(-50%)',
            `color:${color}`, 'background:#111', 'border:1px solid #444',
            'padding:8px 20px', 'border-radius:6px', `font-family:${FONT}`,
            'font-size:13px', 'z-index:99999', 'pointer-events:none',
        ].join(';');
        t.textContent = msg;
        (document.getElementById('game-viewport') || document.body).appendChild(t);
        setTimeout(() => t.remove(), 2000);
    }
}

export const shopScreen = new ShopScreen();
window.shopScreen = shopScreen;
