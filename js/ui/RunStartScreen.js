/**
 * RunStartScreen - Two-step start-of-run flow.
 * Step 1: Pick one of 3 fighters (the others disappear, chosen zooms to left).
 * Step 2: Pick one of 3 items from the right column → immediately begins run.
 */

import Fighter from '../entities/Fighter.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';
import { STARTER_ITEMS } from '../config/gameConfig.js';

const OVERLAY_ID = 'run-start-screen';
// Grid palette tokens: bg=#080808  neutral=#2e2e2e  player-zone=#2a3a5a  enemy-zone=#6a3a3a  line=#666
const PANEL_BG   = '#090909';
const FONT       = "'Inter','Segoe UI',Arial,sans-serif";
const ACCENT     = '#5580cc';       // desaturated player-team blue
const GOLD       = '#ffe066';       // coins
const MUTED      = '#52555c';
const CARD_BG    = 'rgba(16,18,20,0.97)';
const BORDER     = '#2d3240';       // grid-line gray, slightly blue-shifted

export class RunStartScreen {
    constructor() {
        this._el            = null;
        this._fighters      = [];
        this._items         = [];
        this._chosenFighter = null;
        this._chosenItem    = null;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    show() {
        this._generate();
        this._build();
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
        this._chosenFighter = null;
        this._chosenItem    = null;
        this._fighters      = [];
        this._items         = [];
        for (let i = 0; i < 3; i++) this._fighters.push(new Fighter(i + 1, 'player', 0, 0));
        this._items = [...STARTER_ITEMS];
    }

    // ── Build DOM ─────────────────────────────────────────────────────────────

    _build() {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        if (!document.getElementById('rss-anim-style')) {
            const s = document.createElement('style');
            s.id = 'rss-anim-style';
            s.textContent = [
                `@keyframes rss-fadein{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}`,
                `@keyframes rss-slideLeft{from{opacity:0;transform:translateX(-24px)}to{opacity:1;transform:translateX(0)}}`,
                `@keyframes rss-slideRight{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:translateX(0)}}`,
            ].join('\n');
            document.head.appendChild(s);
        }

        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:absolute','inset:0','z-index:25000',
            `background:${PANEL_BG}`,
            'display:flex','flex-direction:column',
            'align-items:center','justify-content:flex-start',
            'padding:92px 20px 20px','box-sizing:border-box','overflow-y:auto',
        ].join(';');
        this._el = backdrop;
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        this._buildFighterPick(backdrop);
    }

    // ── Phase 1: Fighter pick ──────────────────────────────────────────────────

    _buildFighterPick(backdrop) {
        backdrop.innerHTML = '';

        const panel = document.createElement('div');
        panel.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:22px;animation:rss-fadein 0.25s ease-out;';
        backdrop.appendChild(panel);

        panel.insertAdjacentHTML('beforeend', `
            <div style="font-family:'VT323',monospace;font-size:46px;color:#c4c8d0;
                letter-spacing:5px;
                text-align:center;line-height:1;">NEW RUN</div>
            <div style="font-family:${FONT};font-size:11px;color:${GOLD};
                letter-spacing:2px;text-transform:uppercase;font-weight:700;text-align:center;">
                Choose your fighter
            </div>
        `);

        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:16px;flex-wrap:wrap;justify-content:center;';
        this._fighters.forEach((f, idx) => {
            row.appendChild(this._makeFighterCardOpt(f, idx, backdrop));
        });
        panel.appendChild(row);
    }

    _makeFighterCardOpt(fighter, idx, backdrop) {
        const s    = fighter.stats;
        const card = document.createElement('div');
        card.dataset.fighterIdx = idx;
        card.style.cssText = [
            `background:${CARD_BG}`,
            `border:2px solid ${BORDER}`,
            'border-radius:10px','padding:14px 16px','width:210px',
            'display:flex','flex-direction:column','gap:10px',
            'cursor:pointer',
            'transition:border-color 0.14s,background 0.14s,box-shadow 0.14s,transform 0.14s',
            'user-select:none','box-sizing:border-box',
        ].join(';');
        card.addEventListener('mouseenter', () => {
            card.style.borderColor = ACCENT;
            card.style.transform   = 'translateY(-5px)';
        });
        card.addEventListener('mouseleave', () => {
            card.style.borderColor = BORDER;
            card.style.boxShadow   = 'none';
            card.style.transform   = '';
        });
        card.addEventListener('click', () => {
            this._chosenFighter = idx;
            this._transitionToItemPick(backdrop, idx);
        });

        // Face + name
        const topRow = document.createElement('div');
        topRow.style.cssText = 'display:flex;align-items:center;gap:12px;';
        const faceWrap = document.createElement('div');
        faceWrap.style.cssText = 'width:58px;height:58px;border-radius:5px;overflow:hidden;flex-shrink:0;background:#111;border:1px solid rgba(102,102,102,0.4);';
        if (fighter.faceCanvas) {
            const img = document.createElement('img');
            img.src = fighter.faceCanvas.toDataURL();
            img.style.cssText = 'width:58px;height:58px;image-rendering:pixelated;image-rendering:crisp-edges;';
            faceWrap.appendChild(img);
        }
        topRow.appendChild(faceWrap);
        const nameEl = document.createElement('div');
        nameEl.style.cssText = "font-family:'VT323',monospace;font-size:19px;color:#c4c8d0;letter-spacing:0.5px;line-height:1.2;";
        nameEl.textContent = fighter.name;
        topRow.appendChild(nameEl);
        card.appendChild(topRow);

        card.insertAdjacentHTML('beforeend', `<div style="width:100%;height:1px;background:#1e2228;"></div>`);

        // Two-column stat bars
        const statsWrap = document.createElement('div');
        statsWrap.style.cssText = 'display:flex;gap:6px;width:100%;';
        const mkRow = (label, value, barColor, labelColor) => {
            const wrap = document.createElement('div');
            wrap.style.cssText = 'display:flex;flex-direction:column;gap:0;';
            const segs = document.createElement('div');
            segs.style.cssText = 'display:flex;gap:1px;';
            for (let j = 0; j < 10; j++) {
                const seg = document.createElement('div');
                seg.style.cssText = `width:7px;height:7px;border-radius:1px;border:1px solid #1e2228;box-sizing:border-box;background:${j < value ? barColor : 'rgba(20,24,32,0.9)'};`;
                segs.appendChild(seg);
            }
            const lbl = document.createElement('div');
            lbl.style.cssText = `font-family:${FONT};font-size:6px;color:${labelColor||'#e2e8f0'};text-transform:uppercase;margin-top:2px;line-height:1;white-space:nowrap;`;
            lbl.textContent = label;
            wrap.appendChild(segs); wrap.appendChild(lbl);
            return wrap;
        };
        const colA = document.createElement('div'); colA.style.cssText = 'display:flex;flex-direction:column;gap:4px;flex:1;';
        colA.appendChild(mkRow('Health',      s.hp,           'rgba(255,40,40,0.8)'));
        colA.appendChild(mkRow('Move Speed',  s.moveSpeed,    'rgba(255,100,40,0.8)', '#ffb04d'));
        const colB = document.createElement('div'); colB.style.cssText = 'display:flex;flex-direction:column;gap:4px;flex:1;';
        colB.appendChild(mkRow('Atk Speed',   s.attackSpeed,  'rgba(0,180,255,0.8)', '#00ccff'));
        colB.appendChild(mkRow('Intelligence',s.intelligence, '#ffe066',             '#ffe066'));
        colB.appendChild(mkRow('Accuracy',    s.accuracy??5,  'rgba(168,255,120,0.8)', '#a8ff78'));
        statsWrap.appendChild(colA); statsWrap.appendChild(colB);
        card.appendChild(statsWrap);
        return card;
    }

    // ── Phase 2: Item pick ────────────────────────────────────────────────────

    _transitionToItemPick(backdrop, fighterIdx) {
        const panel = backdrop.firstElementChild;
        if (panel) {
            panel.style.transition = 'opacity 0.18s, transform 0.18s';
            panel.style.opacity    = '0';
            panel.style.transform  = 'scale(0.93)';
        }
        setTimeout(() => this._buildItemPick(backdrop, fighterIdx), 210);
    }

    _buildItemPick(backdrop, fighterIdx) {
        backdrop.innerHTML = '';
        const fighter = this._fighters[fighterIdx];

        const layout = document.createElement('div');
        layout.style.cssText = [
            'display:flex','align-items:center','gap:36px',
            'flex-wrap:wrap','justify-content:center',
            'width:100%','max-width:880px',
        ].join(';');
        backdrop.appendChild(layout);

        // Left: zoomed fighter card
        const bigCard = this._buildBigFighterCard(fighter);
        bigCard.style.animation = 'rss-slideLeft 0.28s cubic-bezier(.2,1.4,.5,1) both';
        layout.appendChild(bigCard);

        // Vertical divider
        const vdiv = document.createElement('div');
        vdiv.style.cssText = 'width:1px;background:#1e2228;align-self:stretch;flex-shrink:0;';
        layout.appendChild(vdiv);

        // Right: item selection
        const rightCol = document.createElement('div');
        rightCol.style.cssText = [
            'display:flex','flex-direction:column','align-items:center','gap:14px',
            'animation:rss-slideRight 0.28s cubic-bezier(.2,1.4,.5,1) both',
        ].join(';');
        rightCol.insertAdjacentHTML('beforeend', `
            <div style="font-family:${FONT};font-size:11px;color:${GOLD};
                letter-spacing:2px;text-transform:uppercase;font-weight:700;text-align:center;">
                Choose a starting item
            </div>
        `);
        const itemCardsWrap = document.createElement('div');
        itemCardsWrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
        this._items.forEach((itemId, idx) => {
            itemCardsWrap.appendChild(this._makeItemCard(itemId, idx, fighter));
        });
        rightCol.appendChild(itemCardsWrap);
        layout.appendChild(rightCol);
    }

    _buildBigFighterCard(fighter) {
        const s    = fighter.stats;
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(18,24,36,0.98)',   // player-zone tinted dark
            'border:1px solid #2a3a5a',         // player-zone tile color
            'border-radius:2px','padding:22px 24px',
            'display:flex','flex-direction:column','gap:14px',
            'width:270px','flex-shrink:0',
            'box-sizing:border-box',
        ].join(';');

        // Face + name
        const header = document.createElement('div');
        header.style.cssText = 'display:flex;align-items:center;gap:16px;';
        const faceWrap = document.createElement('div');
        faceWrap.style.cssText = 'width:100px;height:100px;border-radius:2px;overflow:hidden;flex-shrink:0;background:#111;border:1px solid #2a3a5a;';
        if (fighter.faceCanvas) {
            const img = document.createElement('img');
            img.src = fighter.faceCanvas.toDataURL();
            img.style.cssText = 'width:100px;height:100px;image-rendering:pixelated;image-rendering:crisp-edges;';
            faceWrap.appendChild(img);
        }
        header.appendChild(faceWrap);
        const nameSide = document.createElement('div');
        nameSide.style.cssText = 'display:flex;flex-direction:column;gap:5px;';
        const nameEl = document.createElement('div');
        nameEl.style.cssText = "font-family:'VT323',monospace;font-size:26px;color:#e2e8f0;letter-spacing:1px;line-height:1.1;";
        nameEl.textContent = fighter.name;
        const badge = document.createElement('div');
        badge.style.cssText = `font-family:${FONT};font-size:9px;color:${ACCENT};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;`;
        badge.textContent = '✦ Your Fighter';
        nameSide.appendChild(nameEl);
        nameSide.appendChild(badge);
        header.appendChild(nameSide);
        card.appendChild(header);

        card.insertAdjacentHTML('beforeend', `<div style="width:100%;height:1px;background:#1e2830;"></div>`);

        // Larger stat bars
        const mkStat = (label, value, barColor, labelColor) => {
            const wrap = document.createElement('div');
            wrap.style.cssText = 'display:flex;align-items:center;gap:8px;';
            const lbl = document.createElement('div');
            lbl.style.cssText = `font-family:${FONT};font-size:9px;font-weight:700;color:${labelColor||'#aaa'};text-transform:uppercase;width:56px;flex-shrink:0;letter-spacing:0.5px;`;
            lbl.textContent = label;
            const segs = document.createElement('div');
            segs.style.cssText = 'display:flex;gap:2px;';
            for (let j = 0; j < 10; j++) {
                const seg = document.createElement('div');
                seg.style.cssText = `width:15px;height:13px;border-radius:2px;border:1px solid #1e2228;box-sizing:border-box;background:${j < value ? barColor : 'rgba(20,24,32,0.9)'};`;
                segs.appendChild(seg);
            }
            wrap.appendChild(lbl); wrap.appendChild(segs);
            return wrap;
        };
        const statsCol = document.createElement('div');
        statsCol.style.cssText = 'display:flex;flex-direction:column;gap:7px;';
        statsCol.appendChild(mkStat('HP',    s.hp,           'rgba(255,50,50,0.9)',  '#ff6b6b'));
        statsCol.appendChild(mkStat('Speed', s.moveSpeed,    'rgba(255,120,30,0.9)', '#ffb04d'));
        statsCol.appendChild(mkStat('Atk',   s.attackSpeed,  'rgba(0,200,255,0.9)',  '#00ccff'));
        statsCol.appendChild(mkStat('INT',   s.intelligence, '#ffe066',              '#ffe066'));
        statsCol.appendChild(mkStat('Acc',   s.accuracy??5,  'rgba(168,255,120,0.9)', '#a8ff78'));
        card.appendChild(statsCol);

        card.insertAdjacentHTML('beforeend', `<div style="width:100%;height:1px;background:#1e2830;"></div>`);

        // Item slot (fills in when item is chosen)
        const slotsRow = document.createElement('div');
        slotsRow.style.cssText = 'display:flex;gap:8px;align-items:center;';
        slotsRow.insertAdjacentHTML('beforeend', `<div style="font-family:${FONT};font-size:9px;color:#555;text-transform:uppercase;letter-spacing:1px;flex-shrink:0;">Item:</div>`);
        const slot = document.createElement('div');
        slot.id = 'rss-item-slot-0';
        slot.style.cssText = 'width:40px;height:40px;background:rgba(20,24,32,0.9);border:1px dashed #2a3040;border-radius:2px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;transition:border-color 0.15s;';
        slot.innerHTML = `<span style="font-size:13px;color:#333;">?</span>`;
        slotsRow.appendChild(slot);
        card.appendChild(slotsRow);

        return card;
    }

    _makeItemCard(itemId, idx, fighter) {
        const def = ITEM_DEFS[itemId];
        if (!def) return document.createElement('div');
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(16,18,22,0.97)',
            `border:1px solid ${BORDER}`,
            'border-radius:2px','padding:14px 18px',
            'width:270px',
            'display:flex','align-items:center','gap:16px',
            'cursor:pointer',
            'transition:border-color 0.12s,background 0.12s,transform 0.12s',
            'user-select:none','box-sizing:border-box',
        ].join(';');
        card.addEventListener('mouseenter', () => {
            card.style.borderColor = '#5580cc';
            card.style.transform   = 'translateX(5px)';
        });
        card.addEventListener('mouseleave', () => {
            card.style.borderColor = BORDER;
            card.style.transform   = '';
        });
        card.addEventListener('click', () => {
            this._chosenItem = idx;
            // Reflect item in the big card slot
            const slot = document.getElementById('rss-item-slot-0');
            if (slot) {
                slot.innerHTML = `<span style="font-size:24px;">${def.icon}</span>`;
                slot.style.borderStyle = 'solid';
                slot.style.borderColor = ACCENT;
            }
            card.style.borderColor = ACCENT;
            card.style.background  = 'rgba(18,24,44,0.98)';
            setTimeout(() => this._beginRun(), 340);
        });

        const iconEl = document.createElement('div');
        iconEl.style.cssText = 'font-size:38px;line-height:1;flex-shrink:0;';
        iconEl.textContent = def.icon;
        card.appendChild(iconEl);

        const textCol = document.createElement('div');
        textCol.style.cssText = 'display:flex;flex-direction:column;gap:4px;flex:1;min-width:0;';
        textCol.insertAdjacentHTML('beforeend', `
            <div style="font-family:'VT323',monospace;font-size:18px;color:#c4c8d0;letter-spacing:0.5px;">${def.name}</div>
            <div style="font-family:${FONT};font-size:9px;color:${MUTED};line-height:1.5;">${def.description}</div>
        `);
        card.appendChild(textCol);
        return card;
    }

    // ── Logic ─────────────────────────────────────────────────────────────────

    _beginRun() {
        if (this._chosenFighter === null || this._chosenItem === null) return;
        const rs      = window.runState;
        const fighter = this._fighters[this._chosenFighter];
        const itemId  = this._items[this._chosenItem];

        if (window._overworldMode) {
            // Overworld mode: init overworld run state (which also swaps window.runState),
            // add the starting fighter, then open the overworld map.
            window.overworldRunState.initOverworldRun();
            window.overworldRunState.addFighter(fighter);
            fighter.addItem(itemId);
            window.addFighterCardToRoster?.(fighter);
            window.updateLeftPtsDisplay?.();
            this.hide();
            // Generate the map if needed, then skip directly to the first room (no map canvas).
            window.overworldScreen?.initAndEnterFirstRoom();
            return;
        }

        rs.addFighter(fighter);
        fighter.addItem(itemId);
        window.addFighterCardToRoster?.(fighter);
        window.updateLeftPtsDisplay?.();
        this.hide();
        window.battleSelectScreen?.show();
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

export const runStartScreen = new RunStartScreen();
window.runStartScreen = runStartScreen;
