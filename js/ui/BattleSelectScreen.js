/**
 * BattleSelectScreen
 * Floating panel that presents the player with two enemy teams to fight.
 * Styled to match the existing game UI (dark panels, green accents, Inter font).
 */

import Fighter from '../entities/Fighter.js';
import { generateTeam } from '../systems/TeamGenerator.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';
import { FIGHTER_BASE_COST, TERRAIN_TYPES } from '../config/gameConfig.js';

const OVERLAY_ID = 'battle-select-screen';

// ── Shared style tokens (derived from COLORS in gameConfig.js) ─────────────────
const PANEL_BG  = '#090909';
const BORDER    = '1px solid #353a44';
const FONT      = "'Inter','Segoe UI',Arial,sans-serif";
const TEXT      = '#c4c8d0';
const ACCENT    = '#44aa66';                  // shop / positive actions
const ENEMY_COL = '#cc4444';                  // enemy-team
const MUTED     = '#52555c';
const DIVIDER   = '1px solid #1e2228';
const GOLD      = '#ffe066';

export class BattleSelectScreen {
    constructor() {
        this._el      = null;
        this._teams   = []; // [{fighters, raw, terrain}]
        this._options = []; // [{type:'battle',teamIdx}|{type:'shop'}] — always length 2
    }

    // ── Public API ──────────────────────────────────────────────────────

    show() {
        this._generateOptions();
        this._build();
        this._el.style.display = 'flex';
        // Hide the game grid and clear any lingering fighters from the previous battle
        const scene = window.game?.scene?.getScene('BattleScene');
        if (scene?.gridGraphics) scene.gridGraphics.visible = false;
        if (scene) scene.clearAllSprites();
        if (window.gameState) window.gameState.enemyTeam = [];
    }

    hide() {
        if (this._el) this._el.style.display = 'none';
    }

    // ── Generate two enemy options ──────────────────────────────────────

    _generateOptions() {
        const rs         = window.runState;
        const rosterSize = rs?.permanentRoster?.length ?? 1;
        // Use rs.enemyBudget() so round-based escalation is applied.
        // Fall back to roster count × fighter cost if runState isn't available.
        const budget = rs?.enemyBudget
            ? Math.max(FIGHTER_BASE_COST, rs.enemyBudget())
            : Math.max(FIGHTER_BASE_COST, rosterSize * FIGHTER_BASE_COST);
        const scene = window.game?.scene?.getScene('BattleScene');
        this._teams = [];

        // Always generate 2 battle teams
        for (let i = 0; i < 2; i++) {
            const raw = generateTeam('enemy', budget, 200 + i * 50);
            const fighters = raw.fighters.map(data => {
                const f = new Fighter(data.id, 'enemy', data.x, data.y);
                data.items.forEach(id => f.addItem(id));
                return f;
            });
            const terrain = scene ? scene.generateTerrainSnapshot(fighters.length) : null;
            if (terrain?.spawnZones?.enemy) {
                const allPos = Array.from(terrain.spawnZones.enemy)
                    .map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; });
                const remaining = allPos.slice();
                const spread = [];
                for (let k = 0; k < fighters.length && remaining.length > 0; k++) {
                    let pick;
                    if (spread.length === 0) {
                        pick = remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0];
                    } else {
                        let bestIdx = 0, bestDist = -1;
                        for (let j = 0; j < remaining.length; j++) {
                            const minD = Math.min(...spread.map(p => Math.abs(p.x - remaining[j].x) + Math.abs(p.y - remaining[j].y)));
                            if (minD > bestDist) { bestDist = minD; bestIdx = j; }
                        }
                        pick = remaining.splice(bestIdx, 1)[0];
                    }
                    spread.push(pick);
                }
                fighters.forEach((f, idx) => {
                    const pos = spread[idx];
                    if (pos) { f.x = pos.x; f.y = pos.y; f.animX = pos.x; f.animY = pos.y; }
                });
            }
            this._teams.push({ fighters, raw, terrain });
        }

        // Decide the 2 displayed options: 2 battles, or 1 battle + shop (from round 2 on)
        const includeShop = rs.round > 1 && Math.random() < 0.5;
        if (includeShop) {
            this._options = Math.random() < 0.5
                ? [{ type: 'battle', teamIdx: 0 }, { type: 'shop' }]
                : [{ type: 'shop' }, { type: 'battle', teamIdx: 0 }];
        } else {
            this._options = [
                { type: 'battle', teamIdx: 0 },
                { type: 'battle', teamIdx: 1 },
            ];
        }
    }

    // ── Build DOM ───────────────────────────────────────────────────────

    _build() {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        const rs    = window.runState;
        const coins = rs?.coins ?? rs?.spendablePoints ?? 0;

        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:absolute', 'inset:0', 'z-index:20000',
            `background:${PANEL_BG}`,
            'display:flex', 'flex-direction:column',
            'align-items:center', 'justify-content:flex-start',
            'padding:38px 24px 20px', 'gap:10px', 'box-sizing:border-box',
            `font-family:${FONT}`,
        ].join(';');
        this._el = backdrop;
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        // Header
        backdrop.insertAdjacentHTML('beforeend', `
            <div style="text-align:center;flex-shrink:0;">
                <div style="font-family:'VT323',monospace;font-size:32px;color:#c4c8d0;
                            letter-spacing:3px;line-height:1;">ROUND ${rs.round}</div>
                <div style="font-size:10px;color:${MUTED};margin-top:2px;letter-spacing:1px;text-transform:uppercase;">
                    Choose your path &nbsp;·&nbsp; <span style="color:${GOLD};">🪙 ${coins}</span>
                </div>
            </div>
            <div style="width:820px;max-width:1326px;height:1px;background:#1e2228;flex-shrink:0;"></div>
        `);

        // Two cards, sized to content
        const row = document.createElement('div');
        row.style.cssText = [
            'display:flex', 'gap:12px', 'align-items:flex-start',
            'width:820px', 'max-width:1326px',
        ].join(';');
        backdrop.appendChild(row);

        let battleLabel = 0;
        this._options.forEach((opt) => {
            if (opt.type === 'shop') {
                row.appendChild(this._makeShopCard());
            } else {
                const label = `BATTLE ${String.fromCharCode(65 + battleLabel++)}` ;
                row.appendChild(this._makeTeamCard(this._teams[opt.teamIdx].fighters, label, opt.teamIdx));
            }
        });
    }

    // ── Shop card ────────────────────────────────────────────────────────

    _makeShopCard() {
        const coins = window.runState?.coins ?? window.runState?.spendablePoints ?? 0;
        const card  = document.createElement('div');
        card.style.cssText = [
            'background:rgba(10,16,12,0.98)',
            'border:1px solid #2a4432',        // muted green for shop
            'border-radius:2px', 'padding:16px 18px',
            'flex:1', 'min-width:0', 'box-sizing:border-box',
            'display:flex', 'flex-direction:column', 'align-items:center', 'justify-content:center', 'gap:22px',
            'cursor:pointer',
            'transition:border-color 0.12s,background 0.12s',
            'user-select:none',
        ].join(';');
        card.addEventListener('mouseenter', () => {
            card.style.borderColor = '#44aa66';
            card.style.background  = 'rgba(16,24,18,0.98)';
        });
        card.addEventListener('mouseleave', () => {
            card.style.borderColor = '#2a4432';
            card.style.background  = 'rgba(10,16,12,0.98)';
        });
        card.insertAdjacentHTML('beforeend', `
            <div style="font-family:'VT323',monospace;font-size:14px;color:${ACCENT};letter-spacing:3px;text-transform:uppercase;">SHOP</div>
            <div style="font-size:88px;line-height:1;">🛒</div>
            <div style="font-family:'VT323',monospace;font-size:28px;color:${ACCENT};letter-spacing:2px;">VISIT THE SHOP</div>
            <div style="font-size:11px;color:${MUTED};text-align:center;line-height:1.8;">
                Buy fighters, items, and upgrades<br>between battles.
            </div>
            <div style="font-family:'VT323',monospace;font-size:18px;color:${GOLD};border:1px solid #3a3000;
                border-radius:2px;padding:6px 22px;background:rgba(20,16,0,0.9);
                letter-spacing:1px;">🪙 ${coins} coins</div>
        `);
        card.addEventListener('click', () => {
            this.hide();
            window.shopScreen?.show();
        });
        return card;
    }

    // ── Team option card ────────────────────────────────────────────────

    _makeTeamCard(fighters, label, optionIdx, opts = {}) {
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(22,12,12,0.97)',
            'border:2px solid rgba(106,58,58,0.6)',
            'border-radius:8px',
            'padding:16px 18px',
            'flex:1', 'min-width:0', 'box-sizing:border-box',
            'display:flex', 'flex-direction:column', 'gap:10px',
            'cursor:pointer', 'transition:border-color 0.15s,background 0.15s',
            'user-select:none',
        ].join(';');

        card.addEventListener('mouseenter', () => {
            card.style.borderColor = ENEMY_COL;
            card.style.background  = 'rgba(34,16,16,0.98)';
        });
        card.addEventListener('mouseleave', () => {
            card.style.borderColor = 'rgba(106,58,58,0.6)';
            card.style.background  = 'rgba(22,12,12,0.97)';
        });

        // Header
        card.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
                <div style="font-family:'VT323',monospace;font-size:20px;color:${ENEMY_COL};letter-spacing:2px;">${label}</div>
                <div style="font-size:10px;color:${MUTED};">${fighters.length} fighter${fighters.length !== 1 ? 's' : ''}</div>
            </div>
            <div style="width:100%;height:1px;background:#1e2228;flex-shrink:0;"></div>
        `);

        // Mini-map — fills card width
        const _terrain  = opts.terrain ?? this._teams[optionIdx]?.terrain;
        const mapCanvas = this._buildMiniMap(fighters, _terrain);
        mapCanvas.style.cssText = 'border:1px solid #2a2c34;border-radius:2px;width:100%;height:auto;display:block;flex-shrink:0;';
        card.appendChild(mapCanvas);

        // Fighter roster rows (horizontal cards matching post-battle style)
        const rosterEl = document.createElement('div');
        rosterEl.style.cssText = 'display:flex;flex-direction:column;gap:3px;';
        for (const f of fighters) {
            rosterEl.appendChild(this._makeFighterCard(f));
        }
        card.appendChild(rosterEl);

        // Team stats footer
        const n          = fighters.length;
        const totalHp    = fighters.reduce((s, f) => s + f.stats.maxHp,       0);
        const totalDmg   = fighters.reduce((s, f) => s + (f.stats.damage||1), 0);
        const avgSpd     = (fighters.reduce((s, f) => s + (f.stats.moveSpeed||0),    0) / n).toFixed(1);
        const avgAspd    = (fighters.reduce((s, f) => s + (f.stats.attackSpeed||0),  0) / n).toFixed(1);
        const avgInt     = (fighters.reduce((s, f) => s + (f.stats.intelligence||0), 0) / n).toFixed(1);
        const avgAcc     = (fighters.reduce((s, f) => s + (f.stats.accuracy||5),     0) / n).toFixed(1);
        const rangedCt   = fighters.filter(f => f.skills?.rangedAttack && !f.skills?.meleeAttack).length;
        const itemCt     = fighters.reduce((s, f) => s + (f.items?.length||0), 0);
        const shieldCt   = fighters.filter(f => (f.skills?.shield||0) > 0).length;
        const aoeCt      = fighters.filter(f => (f.skills?.aoeRadius||0) > 0).length;
        // Terrain type summary from terrain snapshot
        const terrainTiles = _terrain?.terrainTiles;
        let terrainSummary = '';
        if (terrainTiles?.size) {
            const counts = {};
            for (const t of terrainTiles.values()) counts[t] = (counts[t]||0)+1;
            terrainSummary = Object.entries(counts)
                .sort((a,b)=>b[1]-a[1])
                .map(([t,c])=>`${t}(${c})`).join(' ');
        }
        const pill = (lbl, val, col='#aaa') =>
            `<div style="display:flex;flex-direction:column;gap:0;background:rgba(255,255,255,0.025);border:1px solid #202228;border-radius:2px;padding:2px 6px;min-width:0;">`+
            `<span style="font-size:7px;color:#555;text-transform:uppercase;letter-spacing:0.4px;white-space:nowrap;">${lbl}</span>`+
            `<span style="font-size:11px;font-weight:700;color:${col};">${val}</span></div>`;
        const statsFooter = document.createElement('div');
        statsFooter.style.cssText = 'border-top:1px solid #1e2228;padding-top:6px;display:flex;flex-direction:column;gap:4px;flex-shrink:0;';
        statsFooter.insertAdjacentHTML('beforeend',
            `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px;">`+
                pill('Total HP',  totalHp,       ENEMY_COL)+
                pill('Total DMG', totalDmg,      '#ff8c44')+
                pill('Avg SPD',   avgSpd,        '#ffb04d')+
                pill('Avg ASPD',  avgAspd,       '#00ccff')+
                pill('Avg INT',   avgInt,        '#ffe066')+
                pill('Avg ACC',   `${avgAcc}`,   '#a8ff78')+
                pill('Ranged',    `${rangedCt}/${n}`, rangedCt>0?'#7cf3ff':'#555')+
                pill('Items',     itemCt,        itemCt>0?GOLD:'#555')+
            `</div>`+
            (shieldCt||aoeCt ? `<div style="display:flex;gap:3px;">`+
                (shieldCt ? pill('Shield',shieldCt,'#aaddff') : '')+
                (aoeCt    ? pill('AoE',   aoeCt,   '#ff8844') : '')+
            `</div>` : '')+
            (terrainSummary ? `<div style="font-size:8px;color:#666;margin-top:1px;">🗺 ${terrainSummary}</div>` : '')
        );
        card.appendChild(statsFooter);

        card.addEventListener('click', opts.onChoose ?? (() => this._chooseBattle(optionIdx)));
        return card;
    }

    // ── Horizontal fighter card (matches post-battle roster style) ──────────

    _makeFighterCard(fighter) {
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(18,12,12,0.92)',    // enemy-zone fragment
            'border:1px solid #3a2020',
            'border-radius:2px', 'padding:3px 6px',
            'display:flex', 'flex-direction:row', 'align-items:center',
            'gap:5px', 'box-sizing:border-box',
        ].join(';');

        // Face + name
        const photoFrame = document.createElement('div');
        photoFrame.style.cssText = 'flex:0 0 36px;display:flex;flex-direction:column;align-items:center;justify-content:center;';
        const cnv = document.createElement('canvas');
        cnv.width = 30; cnv.height = 30;
        cnv.style.cssText = 'background:#222;border-radius:3px;width:30px;height:30px;display:block;image-rendering:pixelated;';
        if (fighter.faceCanvas) cnv.getContext('2d').drawImage(fighter.faceCanvas, 0, 0, 30, 30);
        photoFrame.appendChild(cnv);
        const nameEl = document.createElement('div');
        nameEl.style.cssText = 'font-size:7px;font-weight:600;color:#ff9988;margin-top:1px;text-align:center;width:36px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        nameEl.textContent = fighter.name;
        photoFrame.appendChild(nameEl);
        card.appendChild(photoFrame);

        // Stat bars — two columns like post-battle
        const FILL = [
            'rgba(255,60,60,0.8)',
            'rgba(255,60,60,0.8)',
            'rgba(0,180,255,0.85)',
            '#ffe066',
            'rgba(168,255,120,0.8)',
        ];
        const LABEL_DEFS = [
            { label: 'HP',   labelColor: '#ff8888' },
            { label: 'SPD',  labelColor: '#ff8888' },
            { label: 'ASPD', labelColor: '#00ccff' },
            { label: 'INT',  labelColor: '#ffe066' },
            { label: 'ACC',  labelColor: '#a8ff78' },
        ];
        const statVals = [
            fighter.stats.hp           || 0,
            fighter.stats.moveSpeed    || 0,
            fighter.stats.attackSpeed  || 0,
            fighter.stats.intelligence || 0,
            fighter.stats.accuracy     || 5,
        ];
        const statBarsWrap = document.createElement('div');
        statBarsWrap.style.cssText = 'flex:0 0 auto;display:flex;flex-direction:row;gap:4px;align-items:flex-start;';
        [[0,1],[2,3,4]].forEach(indices => {
            const col = document.createElement('div');
            col.style.cssText = 'display:flex;flex-direction:column;gap:1px;';
            indices.forEach(i => {
                const val = Math.min(10, Math.max(0, statVals[i]));
                const rowDiv = document.createElement('div');
                rowDiv.style.cssText = 'display:flex;flex-direction:column;gap:0;';
                const bar = document.createElement('div');
                bar.style.cssText = 'display:flex;gap:1px;';
                for (let s = 0; s < 10; s++) {
                    const seg = document.createElement('div');
                    seg.style.cssText = `width:5px;height:5px;border-radius:1px;box-sizing:border-box;background:${s < val ? FILL[i] : 'rgba(20,24,32,0.9)'};`;
                    bar.appendChild(seg);
                }
                const lbl = document.createElement('div');
                lbl.style.cssText = `font-size:5px;color:${LABEL_DEFS[i].labelColor};text-transform:uppercase;white-space:nowrap;margin-top:1px;line-height:1;`;
                lbl.textContent = LABEL_DEFS[i].label;
                rowDiv.appendChild(bar);
                rowDiv.appendChild(lbl);
                col.appendChild(rowDiv);
            });
            statBarsWrap.appendChild(col);
        });
        card.appendChild(statBarsWrap);

        // Items
        const invList = document.createElement('div');
        invList.style.cssText = 'display:flex;flex-direction:row;gap:2px;padding:1px;margin-left:auto;background:rgba(0,0,0,0.13);border-radius:3px;align-self:center;';
        const padded = [...(fighter.items || []), null, null, null].slice(0, 3);
        padded.forEach(itemId => {
            const slot = document.createElement('div');
            slot.style.cssText = 'width:18px;height:18px;background:rgba(20,14,14,0.9);border:1px solid #2a2230;border-radius:2px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;font-size:11px;line-height:1;';
            if (itemId) {
                const def = ITEM_DEFS[itemId];
                if (def) slot.textContent = def.icon;
            }
            invList.appendChild(slot);
        });
        card.appendChild(invList);

        return card;
    }

    // ── Mini-map canvas (isometric, matches game style) ───────────────────

    _buildMiniMap(fighters, terrain) {
        const GRID   = terrain?.gridSize ?? 9;
        const TW     = 80;
        const TH     = 40;
        const WALL_H = 18;
        const PAD    = 8;

        // Canvas sized tightly to the isometric grid — no wasted black margins
        const W = GRID * TW + PAD * 2;
        const H = GRID * TH + WALL_H + PAD * 2;

        const canvas = document.createElement('canvas');
        canvas.width  = W;
        canvas.height = H;
        canvas.style.cssText = 'border:1px solid #2a2c34;border-radius:2px;width:100%;height:auto;display:block;';
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#0a0c10';
        ctx.fillRect(0, 0, W, H);

        const cx     = PAD + (GRID - 1) * (TW / 2) + TW / 2;
        const topPad = PAD + WALL_H;

        const src       = terrain || window.gameState;
        const holeTiles  = src?.holeTiles  || new Set();
        const wallTiles  = src?.wallTiles  || new Set();
        const pZone      = src?.spawnZones?.player || new Set();
        const eZone      = src?.spawnZones?.enemy  || new Set();
        const terrainMap = src?.terrainTiles instanceof Map ? src.terrainTiles : new Map();

        const tileOrigin = (gx, gy) => ({
            sx: cx + (gx - gy) * (TW / 2),
            sy: topPad + (gx + gy) * (TH / 2),
        });

        const drawDia = (sx, sy, w, h, fill, stroke, lw = 0.5) => {
            ctx.beginPath();
            ctx.moveTo(sx,         sy);
            ctx.lineTo(sx + w / 2, sy + h / 2);
            ctx.lineTo(sx,         sy + h);
            ctx.lineTo(sx - w / 2, sy + h / 2);
            ctx.closePath();
            if (fill)   { ctx.fillStyle = fill;     ctx.fill(); }
            if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
        };

        for (let sum = 0; sum <= (GRID - 1) * 2; sum++) {
            for (let gx = 0; gx < GRID; gx++) {
                const gy = sum - gx;
                if (gy < 0 || gy >= GRID) continue;
                const k  = `${gx},${gy}`;
                const { sx, sy } = tileOrigin(gx, gy);

                if (holeTiles.has(k)) continue;

                if (wallTiles.has(k)) {
                    ctx.beginPath();
                    ctx.moveTo(sx - TW/2, sy + TH/2);
                    ctx.lineTo(sx,        sy + TH);
                    ctx.lineTo(sx,        sy + TH - WALL_H);
                    ctx.lineTo(sx - TW/2, sy + TH/2 - WALL_H);
                    ctx.closePath();
                    ctx.fillStyle = '#2e1e08'; ctx.fill();
                    ctx.beginPath();
                    ctx.moveTo(sx + TW/2, sy + TH/2);
                    ctx.lineTo(sx,        sy + TH);
                    ctx.lineTo(sx,        sy + TH - WALL_H);
                    ctx.lineTo(sx + TW/2, sy + TH/2 - WALL_H);
                    ctx.closePath();
                    ctx.fillStyle = '#1e1008'; ctx.fill();
                    drawDia(sx, sy - WALL_H, TW, TH, '#5a3a18', '#6a4a20');
                    continue;
                }

                let fill, stroke;
                if      (pZone.has(k)) { fill = '#0d2040'; stroke = '#1a4080'; }
                else if (eZone.has(k)) { fill = '#2a0808'; stroke = '#601818'; }
                else                   { fill = '#1a1a20'; stroke = '#28283a'; }
                drawDia(sx, sy, TW, TH, fill, stroke);

                // Terrain overlay — inset diamond tinted with terrain colour
                const terrainType = terrainMap.get(k);
                if (terrainType && TERRAIN_TYPES[terrainType]) {
                    const tc = TERRAIN_TYPES[terrainType];
                    const r2 = (tc.color >> 16) & 0xff;
                    const g2 = (tc.color >> 8)  & 0xff;
                    const b2 = tc.color & 0xff;
                    const insetF = 0.28;
                    drawDia(sx, sy + TH * insetF / 2, TW * (1 - insetF), TH * (1 - insetF),
                            `rgba(${r2},${g2},${b2},${tc.alpha})`, null);
                }
            }
        }

        // Fighter tokens — upright face above tile, matching BattleScene appearance.
        // In BattleScene container origin = tile top vertex; face centered at (0,0).
        // Use float FACE (not Math.round) so center is exactly at sx with no rounding bias.
        const FACE    = TW * 0.44;                           // ~35.2 px — exact, no rounding
        const ITEM_FS = Math.max(10, Math.round(FACE * 0.52)); // emoji font size for hand items
        const HX      = Math.round(FACE * 0.58);             // horizontal distance from face center to hand
        const HY      = Math.round(FACE * 0.30);             // vertical offset below face center
        const BADGE_FS = Math.max(8, Math.round(FACE * 0.42));// smaller emoji for non-hand badge items
        const HAND_IDS = new Set(['basicGun', 'brassKnuckles', 'longSword']);

        for (const f of fighters) {
            const k = `${f.x},${f.y}`;
            if (holeTiles.has(k)) continue;
            const { sx, sy } = tileOrigin(f.x ?? 0, f.y ?? 0);

            // Tinted tile highlight so the standing cell is visible beneath the face
            drawDia(sx, sy, TW, TH, 'rgba(255,68,68,0.18)', '#ff4444', 1.5);

            // Draw face centered exactly at (sx, sy) — no integer rounding so center stays on sx
            const fl = sx - FACE / 2;
            const ft = sy - FACE / 2;
            if (f.faceCanvas) {
                ctx.drawImage(f.faceCanvas, fl, ft, FACE, FACE);
            } else {
                ctx.fillStyle = 'rgba(200,30,30,0.9)';
                ctx.fillRect(fl, ft, FACE, FACE);
            }

            // Draw items like in gameplay
            const items = f.items || [];
            if (items.length) {
                ctx.textBaseline = 'middle';
                ctx.textAlign    = 'center';

                // Hand weapon — drawn at left-hand position (same side as gameplay)
                const handId   = items.find(id => HAND_IDS.has(id));
                const handIcon = handId ? (ITEM_DEFS[handId]?.icon ?? '') : '';
                if (handIcon) {
                    ctx.font = `${ITEM_FS}px serif`;
                    ctx.fillText(handIcon, sx - HX, sy + HY);
                }

                // Badge items (non-hand) — row below the face
                const badges = items.filter(id => !HAND_IDS.has(id));
                if (badges.length) {
                    ctx.font = `${BADGE_FS}px serif`;
                    badges.forEach((id, i) => {
                        const icon = ITEM_DEFS[id]?.icon;
                        if (!icon) return;
                        const bx = sx + (i - (badges.length - 1) / 2) * (BADGE_FS + 2);
                        ctx.fillText(icon, bx, sy + FACE * 0.5 + BADGE_FS * 0.5 + 2);
                    });
                }
            }
        }

        return canvas;
    }

    // ── Choose battle ───────────────────────────────────────────────────

    _chooseBattle(idx) {
        // Auto-lock the current roster so the correct fighter is deployed when the battle starts
        const players = [];
        document.querySelectorAll('#roster-slots .roster-player-card').forEach((card, i) => {
            const nameLabel = card.querySelector('.name-label');
            const statBars  = card.querySelectorAll('.stat-bar');
            const invSlots  = card.querySelectorAll('.inventory-slot');
            const cnv       = card.querySelector('canvas');
            // Card stat bar order: [0]=HP, [1]=MSPD, [2]=ASPD, [3]=INT, [4]=ACC
            const hp           = statBars[0] ? parseInt(statBars[0].dataset.value || '5') : 5;
            const moveSpeed    = statBars[1] ? parseInt(statBars[1].dataset.value || '5') : 5;
            const attackSpeed  = statBars[2] ? parseInt(statBars[2].dataset.value || '5') : 5;
            const intelligence = statBars[3] ? parseInt(statBars[3].dataset.value || '5') : 5;
            const accuracy     = statBars[4] ? parseInt(statBars[4].dataset.value || '5') : 5;
            const items = [];
            invSlots.forEach(slot => {
                const icon = slot.querySelector('.slot-content')?.textContent;
                const name = slot.querySelector('.item-name')?.textContent;
                if (icon && name) items.push({ icon, name });
            });
            const faceData = card.faceData || (cnv ? cnv.toDataURL() : null);
            players.push({
                name: nameLabel?.textContent || `Player ${i + 1}`,
                hp, moveSpeed, attackSpeed, intelligence, accuracy, items, faceData, idx: i
            });
        });
        if (players.length > 0) window._pendingRosterDeployment = players;

        // Update roundBudget so the next BattleSelectScreen scales enemies to player power
        if (window.runState?.isRunActive) {
            const ICON_TO_ID = {};
            for (const [id, def] of Object.entries(ITEM_DEFS)) ICON_TO_ID[def.icon] = id;
            let spent = players.length * FIGHTER_BASE_COST;
            players.forEach(p => {
                (p.items || []).forEach(item => {
                    const itemId = ICON_TO_ID[item.icon];
                    if (itemId) spent += ITEM_DEFS[itemId]?.cost ?? 0;
                });
            });
            window.runState.roundBudget = Math.max(FIGHTER_BASE_COST, spent);
            window.ENEMY_BUDGET = window.runState.roundBudget;
        }

        const chosen = this._teams[idx];
        window.runState.chosenBattle = chosen;
        this.hide();

        // Apply this option's full terrain (holes, walls AND spawn zones) to gameState.
        // Setting _terrainPreloaded tells prepareBattleRound to skip re-randomizing zones,
        // so the grid the player sees matches exactly what was shown on the mini-map.
        if (window.gameState && chosen.terrain) {
            window.gameState.holeTiles         = chosen.terrain.holeTiles;
            window.gameState.wallTiles         = chosen.terrain.wallTiles;
            window.gameState.spawnZones        = chosen.terrain.spawnZones;
            window.gameState._terrainGridSize  = chosen.terrain.gridSize;
            window.gameState._terrainPreloaded = true;
            if (chosen.terrain.terrainTiles instanceof Map) {
                window.gameState.terrainTiles = chosen.terrain.terrainTiles;
            }
        }

        const scene = window.game?.scene?.getScene('BattleScene');
        if (scene) {
            scene.prepareBattleRound(chosen.fighters);
        } else {
            window.gameState.enemyTeam = chosen.fighters;
        }
    }

    // ── Next room selection (post-battle portal choice with full previews) ───────

    /**
     * Show the same rich card UI used before battles, but as a post-battle
     * "choose your next room" screen.  Non-battle nodes (shop, rest) get
     * dedicated info cards.  When a battle/elite/boss card is chosen the
     * generated preview team + terrain are committed to runState/gameState so
     * PostBattleScreen can skip the second BattleSelectScreen for that battle.
     */
    showNextRoom(nodes, onChosen) {
        this._nextOnChosen = onChosen;
        this._nextNodes    = nodes;
        this._generateNextRoomPreviews();
        this._buildNextRoom();
        this._nextEl.style.display = 'flex';
        // Hide the game grid and clear lingering fighters like show() does
        const scene = window.game?.scene?.getScene('BattleScene');
        if (scene?.gridGraphics) scene.gridGraphics.visible = false;
        if (scene) scene.clearAllSprites();
        if (window.gameState) window.gameState.enemyTeam = [];
    }

    hideNextRoom() {
        if (this._nextEl) {
            this._nextEl.remove();
            this._nextEl = null;
        }
    }

    _generateNextRoomPreviews() {
        const rs         = window.runState;
        const rosterSize = rs?.permanentRoster?.length ?? 1;
        const budget     = rs?.enemyBudget
            ? Math.max(FIGHTER_BASE_COST, rs.enemyBudget())
            : Math.max(FIGHTER_BASE_COST, rosterSize * FIGHTER_BASE_COST);
        const scene = window.game?.scene?.getScene('BattleScene');

        for (const node of this._nextNodes) {
            if (!['battle', 'elite', 'boss'].includes(node.type)) continue;
            let fighters, raw, terrain;

            if (Array.isArray(node.enemyFighters) && node.enemyFighters.length > 0) {
                // Overworld node with pre-assigned fighters
                fighters = node.enemyFighters;
                terrain  = scene ? scene.generateTerrainSnapshot(fighters.length) : null;
            } else {
                raw      = generateTeam('enemy', budget, 200);
                fighters = raw.fighters.map(data => {
                    const f = new Fighter(data.id, 'enemy', data.x, data.y);
                    data.items.forEach(id => f.addItem(id));
                    return f;
                });
                terrain = scene ? scene.generateTerrainSnapshot(fighters.length) : null;
                if (terrain?.spawnZones?.enemy) {
                    const allPos    = Array.from(terrain.spawnZones.enemy)
                        .map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; });
                    const remaining = allPos.slice();
                    const spread    = [];
                    for (let k = 0; k < fighters.length && remaining.length > 0; k++) {
                        let pick;
                        if (spread.length === 0) {
                            pick = remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0];
                        } else {
                            let bestIdx = 0, bestDist = -1;
                            for (let j = 0; j < remaining.length; j++) {
                                const minD = Math.min(...spread.map(p =>
                                    Math.abs(p.x - remaining[j].x) + Math.abs(p.y - remaining[j].y)));
                                if (minD > bestDist) { bestDist = minD; bestIdx = j; }
                            }
                            pick = remaining.splice(bestIdx, 1)[0];
                        }
                        spread.push(pick);
                    }
                    fighters.forEach((f, i) => {
                        const pos = spread[i];
                        if (pos) { f.x = pos.x; f.y = pos.y; f.animX = pos.x; f.animY = pos.y; }
                    });
                }
            }
            node._preview = { fighters, raw, terrain };
        }
    }

    _buildNextRoom() {
        const NEXT_ID  = 'next-room-select-screen';
        const existing = document.getElementById(NEXT_ID);
        if (existing) existing.remove();

        const rs        = window.runState;
        const coins     = rs?.coins ?? rs?.spendablePoints ?? 0;
        const nextRound = (rs?.round ?? 1) + 1;

        const backdrop = document.createElement('div');
        backdrop.id = NEXT_ID;
        backdrop.style.cssText = [
            'position:absolute', 'inset:0', 'z-index:20000',
            `background:${PANEL_BG}`,
            'display:flex', 'flex-direction:column',
            'align-items:center', 'justify-content:flex-start',
            'padding:38px 24px 20px', 'gap:10px', 'box-sizing:border-box',
            `font-family:${FONT}`,
        ].join(';');
        this._nextEl = backdrop;
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        backdrop.insertAdjacentHTML('beforeend', `
            <div style="text-align:center;flex-shrink:0;">
                <div style="font-family:'VT323',monospace;font-size:32px;color:#c4c8d0;
                            letter-spacing:3px;line-height:1;">CHOOSE YOUR PATH</div>
                <div style="font-size:10px;color:${MUTED};margin-top:2px;letter-spacing:1px;text-transform:uppercase;">
                    Round ${nextRound} &nbsp;\u00b7&nbsp; <span style="color:${GOLD};">\uD83E\uDE99 ${coins}</span>
                </div>
            </div>
            <div style="width:820px;max-width:1326px;height:1px;background:#1e2228;flex-shrink:0;"></div>
        `);

        const row = document.createElement('div');
        row.style.cssText = [
            'display:flex', 'gap:12px', 'align-items:flex-start',
            'width:820px', 'max-width:1326px',
        ].join(';');
        backdrop.appendChild(row);

        let battleLabel = 0;
        this._nextNodes.forEach((node, idx) => {
            let card;
            if (node.type === 'shop') {
                card = this._makeNextShopCard(node, idx);
            } else if (node.type === 'rest') {
                card = this._makeNextRestCard(node, idx);
            } else if (['battle', 'elite', 'boss'].includes(node.type) && node._preview) {
                const suffix = node.type === 'boss'  ? '' :
                               node.type === 'elite' ? '' :
                               ` ${String.fromCharCode(65 + battleLabel++)}`;
                card = this._makeTeamCard(
                    node._preview.fighters,
                    node.type.toUpperCase() + suffix,
                    -1,
                    { terrain: node._preview.terrain, onChoose: () => this._chooseNextNode(idx, node) }
                );
            } else {
                card = this._makeNextGenericCard(node, idx);
            }
            row.appendChild(card);
        });
    }

    _makeNextShopCard(node, idx) {
        const coins = window.runState?.coins ?? window.runState?.spendablePoints ?? 0;
        const card  = document.createElement('div');
        card.style.cssText = [
            'background:rgba(10,16,12,0.98)',
            'border:1px solid #2a4432',
            'border-radius:2px', 'padding:16px 18px',
            'flex:1', 'min-width:0', 'box-sizing:border-box',
            'display:flex', 'flex-direction:column', 'align-items:center', 'justify-content:center', 'gap:22px',
            'cursor:pointer', 'transition:border-color 0.12s,background 0.12s', 'user-select:none',
        ].join(';');
        card.addEventListener('mouseenter', () => { card.style.borderColor = '#44aa66'; card.style.background = 'rgba(16,24,18,0.98)'; });
        card.addEventListener('mouseleave', () => { card.style.borderColor = '#2a4432'; card.style.background = 'rgba(10,16,12,0.98)'; });
        card.insertAdjacentHTML('beforeend', `
            <div style="font-family:'VT323',monospace;font-size:14px;color:${ACCENT};letter-spacing:3px;text-transform:uppercase;">SHOP</div>
            <div style="font-size:88px;line-height:1;">\uD83D\uDED2</div>
            <div style="font-family:'VT323',monospace;font-size:28px;color:${ACCENT};letter-spacing:2px;">VISIT THE SHOP</div>
            <div style="font-size:11px;color:${MUTED};text-align:center;line-height:1.8;">
                Buy fighters, items, and upgrades<br>between battles.
            </div>
            <div style="font-family:'VT323',monospace;font-size:18px;color:${GOLD};border:1px solid #3a3000;
                border-radius:2px;padding:6px 22px;background:rgba(20,16,0,0.9);
                letter-spacing:1px;">\uD83E\uDE99 ${coins} coins</div>
        `);
        card.addEventListener('click', () => this._chooseNextNode(idx, node));
        return card;
    }

    _makeNextRestCard(node, idx) {
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(10,14,18,0.98)',
            'border:1px solid #2a3a4a',
            'border-radius:2px', 'padding:16px 18px',
            'flex:1', 'min-width:0', 'box-sizing:border-box',
            'display:flex', 'flex-direction:column', 'align-items:center', 'justify-content:center', 'gap:22px',
            'cursor:pointer', 'transition:border-color 0.12s,background 0.12s', 'user-select:none',
        ].join(';');
        card.addEventListener('mouseenter', () => { card.style.borderColor = '#2a8aaa'; card.style.background = 'rgba(14,20,28,0.98)'; });
        card.addEventListener('mouseleave', () => { card.style.borderColor = '#2a3a4a'; card.style.background = 'rgba(10,14,18,0.98)'; });
        const rs       = window.runState;
        const roster   = rs?.permanentRoster ?? [];
        const healable = roster.filter(f => f.stats.hp < f.stats.maxHp).length;
        card.insertAdjacentHTML('beforeend', `
            <div style="font-family:'VT323',monospace;font-size:14px;color:#2a8aaa;letter-spacing:3px;text-transform:uppercase;">REST SITE</div>
            <div style="font-size:88px;line-height:1;">\uD83C\uDFD5\uFE0F</div>
            <div style="font-family:'VT323',monospace;font-size:28px;color:#2aaccc;letter-spacing:2px;">REST &amp; RECOVER</div>
            <div style="font-size:11px;color:${MUTED};text-align:center;line-height:1.8;">
                Each fighter recovers +2 HP.<br>
                ${healable > 0
                    ? `${healable} fighter${healable !== 1 ? 's' : ''} will be healed.`
                    : 'Your team is at full health.'}
            </div>
        `);
        card.addEventListener('click', () => this._chooseNextNode(idx, node));
        return card;
    }

    _makeNextGenericCard(node, idx) {
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(12,10,16,0.98)',
            'border:1px solid #2e2a3e',
            'border-radius:2px', 'padding:16px 18px',
            'flex:1', 'min-width:0', 'box-sizing:border-box',
            'display:flex', 'flex-direction:column', 'align-items:center', 'justify-content:center', 'gap:22px',
            'cursor:pointer', 'transition:border-color 0.12s,background 0.12s', 'user-select:none',
        ].join(';');
        card.addEventListener('mouseenter', () => { card.style.borderColor = '#9a2aaa'; card.style.background = 'rgba(20,14,24,0.98)'; });
        card.addEventListener('mouseleave', () => { card.style.borderColor = '#2e2a3e'; card.style.background = 'rgba(12,10,16,0.98)'; });
        const label = (node.type ?? 'unknown').toUpperCase();
        card.insertAdjacentHTML('beforeend', `
            <div style="font-family:'VT323',monospace;font-size:28px;color:#c4c8d0;letter-spacing:2px;">${label}</div>
            <div style="font-size:11px;color:${MUTED};text-align:center;line-height:1.8;">Enter and find out what awaits.</div>
        `);
        card.addEventListener('click', () => this._chooseNextNode(idx, node));
        return card;
    }

    _chooseNextNode(idx, node) {
        if (['battle', 'elite', 'boss'].includes(node.type) && node._preview) {
            const preview = node._preview;
            // Commit the preview team so PostBattleScreen can start the battle directly
            if (window.runState) window.runState.chosenBattle = preview;
            if (window.gameState && preview.terrain) {
                window.gameState.holeTiles         = preview.terrain.holeTiles;
                window.gameState.wallTiles         = preview.terrain.wallTiles;
                window.gameState.spawnZones        = preview.terrain.spawnZones;
                window.gameState._terrainGridSize  = preview.terrain.gridSize;
                window.gameState._terrainPreloaded = true;
                if (preview.terrain.terrainTiles instanceof Map) {
                    window.gameState.terrainTiles = preview.terrain.terrainTiles;
                }
            }
        }
        this.hideNextRoom();
        this._nextOnChosen?.(node);
    }
}

export const battleSelectScreen = new BattleSelectScreen();
window.battleSelectScreen = battleSelectScreen;
