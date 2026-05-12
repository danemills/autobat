/**
 * QuickBattleScreen
 * Preview screen for a single random balanced battle.
 * Shows mini-map + both team roster cards, then starts the fight.
 * After the battle, PostBattleScreen shows a "Shuffle Again" button that
 * returns here.
 */

import Fighter from '../entities/Fighter.js';
import { generateTeam } from '../systems/TeamGenerator.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';
import { TERRAIN_TYPES } from '../config/gameConfig.js';

const OVERLAY_ID  = 'quick-battle-screen';
const PANEL_BG    = '#090909';
const FONT        = "'Inter','Segoe UI',Arial,sans-serif";
const TEXT        = '#c4c8d0';
const PLAYER_COL  = '#5580cc';
const ENEMY_COL   = '#cc4444';
const MUTED       = '#52555c';
const DIVIDER     = '1px solid #1e2228';

export class QuickBattleScreen {
    constructor() {
        this._el             = null;
        this._playerFighters = [];
        this._enemyFighters  = [];
        this._terrain        = null;
        this._budget         = 36;
    }

    // ── Public API ──────────────────────────────────────────────────────

    show() {
        // Hide the Phaser grid so it doesn't show behind the preview
        const scene = window.game?.scene?.getScene('BattleScene');
        if (scene?.gridGraphics) scene.gridGraphics.visible = false;
        if (scene) scene.clearAllSprites?.();
        if (window.gameState) window.gameState.enemyTeam = [];

        this._generate();
        this._build();
    }

    hide() {
        if (this._el) {
            this._el.remove();
            this._el = null;
        }
    }

    // ── Data generation ─────────────────────────────────────────────────

    _generate() {
        const scene = window.game?.scene?.getScene('BattleScene');

        // Random team size: 3–6 fighters.
        // Budget = fighters × 9 (base cost) + fighters × 6 (item allocation).
        // The extra 6 pts/fighter is ring-fenced for items via the maxFighters cap.
        const fighterCount = 3 + Math.floor(Math.random() * 4);
        // Per-fighter point budget varies each battle: 9 = bare fighters only, 20 = heavily itemised.
        const perFighterPts = 9 + Math.floor(Math.random() * 12); // 9–20
        this._budget = fighterCount * perFighterPts;

        // Terrain sized for this team count
        this._terrain = scene ? scene.generateTerrainSnapshot(fighterCount) : null;

        // Temporarily apply terrain so generateTeam places fighters in the right zones
        const prevSpawnZones = window.gameState?.spawnZones;
        const prevHoleTiles  = window.gameState?.holeTiles;
        if (this._terrain && window.gameState) {
            window.gameState.spawnZones = this._terrain.spawnZones;
            window.gameState.holeTiles  = this._terrain.holeTiles;
        }

        // Pass options directly — no need to patch runState
        const qbOpts = { maxFighters: fighterCount, allItems: true };
        const pResult = generateTeam('player', this._budget, 1,              qbOpts);
        const eResult = generateTeam('enemy',  this._budget, pResult.nextId, qbOpts);

        // Restore zones/holes (items are handled via qbOpts, not runState)
        if (window.gameState) window.gameState.spawnZones = prevSpawnZones;
        if (window.gameState) window.gameState.holeTiles  = prevHoleTiles;

        // Safety-net: if either team came up empty, retry with static fallback zones
        if (pResult.fighters.length === 0 || eResult.fighters.length === 0) {
            console.warn('[QuickBattle] Team generation produced empty team — retrying with static zones');
            const fallbackP = generateTeam('player', this._budget, 1,              qbOpts);
            const fallbackE = generateTeam('enemy',  this._budget, fallbackP.nextId, qbOpts);
            pResult.fighters = fallbackP.fighters;
            eResult.fighters = fallbackE.fighters;
        }

        // Build Fighter instances
        this._playerFighters = pResult.fighters.map(d => {
            const f = new Fighter(d.id, 'player', d.x, d.y);
            d.items.forEach(id => f.addItem(id));
            return f;
        });
        this._enemyFighters = eResult.fighters.map(d => {
            const f = new Fighter(d.id, 'enemy', d.x, d.y);
            d.items.forEach(id => f.addItem(id));
            return f;
        });

        // Spread each team farthest-first within their zone for better preview look
        if (this._terrain?.spawnZones?.player) {
            this._spreadFightersInZone(this._playerFighters, this._terrain.spawnZones.player);
        }
        if (this._terrain?.spawnZones?.enemy) {
            this._spreadFightersInZone(this._enemyFighters, this._terrain.spawnZones.enemy);
        }
    }

    _spreadFightersInZone(fighters, zoneSet) {
        const allPos = Array.from(zoneSet).map(k => {
            const [x, y] = k.split(',').map(Number);
            return { x, y };
        });
        const remaining = allPos.slice();
        const spread = [];
        for (let i = 0; i < fighters.length && remaining.length > 0; i++) {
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

    // ── Build DOM ────────────────────────────────────────────────────────

    _build() {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:absolute', 'inset:0', 'z-index:20000',
            `background:${PANEL_BG}`,
            'display:flex', 'flex-direction:column',
            'align-items:center', 'justify-content:flex-start',
            'padding:31px 20px 20px', 'gap:10px', 'box-sizing:border-box',
            `font-family:${FONT}`, 'overflow-y:auto',
        ].join(';');
        this._el = backdrop;
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        // Header
        backdrop.insertAdjacentHTML('beforeend', `
            <div style="text-align:center;flex-shrink:0;">
                <div style="font-family:'VT323',monospace;font-size:38px;color:#c4c8d0;letter-spacing:4px;line-height:1;">QUICK BATTLE</div>
                <div style="font-size:9px;color:${MUTED};margin-top:3px;letter-spacing:1px;text-transform:uppercase;">
                    ${this._playerFighters.length} v ${this._enemyFighters.length} &nbsp;·&nbsp; random loadouts &nbsp;·&nbsp; random map
                </div>
            </div>
            <div style="width:100%;max-width:1040px;height:1px;background:#1e2228;flex-shrink:0;"></div>
        `);

        // Three columns: player roster | map+controls | enemy roster
        const body = document.createElement('div');
        body.style.cssText = 'display:flex;gap:14px;align-items:flex-start;width:100%;max-width:1040px;flex:1;min-height:0;flex-shrink:0;';
        backdrop.appendChild(body);

        // ── Left: Player team ──────────────────────────────────────────
        const playerCol = document.createElement('div');
        playerCol.style.cssText = 'flex:0 0 185px;display:flex;flex-direction:column;gap:5px;';
        body.appendChild(playerCol);
        playerCol.insertAdjacentHTML('beforeend',
            `<div style="font-size:9px;color:${PLAYER_COL};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;padding-bottom:4px;border-bottom:${DIVIDER};">TEAM A — Blue &nbsp;(${this._playerFighters.length})</div>`);
        this._playerFighters.forEach(f => playerCol.appendChild(this._makeFighterCard(f, 'player')));
        playerCol.appendChild(this._makeTeamStatFooter(this._playerFighters, PLAYER_COL));

        // ── Center: Mini-map + action buttons ─────────────────────────
        const mapCol = document.createElement('div');
        mapCol.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;align-items:stretch;';
        body.appendChild(mapCol);

        const allFighters = [...this._playerFighters, ...this._enemyFighters];
        const mapCanvas = this._buildMiniMap(allFighters, this._terrain);
        mapCanvas.style.cssText = 'border:1px solid #2a2c34;border-radius:2px;width:100%;height:auto;display:block;';
        mapCol.appendChild(mapCanvas);

        // Fight button
        const fightBtn = document.createElement('button');
        fightBtn.textContent = '▶  FIGHT';
        fightBtn.style.cssText = [
            'width:100%', 'padding:10px 0',
            'background:rgba(10,18,36,0.95)',
            `border:1px solid ${PLAYER_COL}`,
            `color:${PLAYER_COL}`,
            "font-family:'VT323',monospace",
            'font-size:24px', 'letter-spacing:4px',
            'cursor:pointer',
            'transition:background 0.12s, border-color 0.12s, color 0.12s',
        ].join(';');
        fightBtn.addEventListener('mouseenter', () => {
            fightBtn.style.background    = 'rgba(26,44,90,0.99)';
            fightBtn.style.borderColor   = '#88aaff';
            fightBtn.style.color         = '#88aaff';
        });
        fightBtn.addEventListener('mouseleave', () => {
            fightBtn.style.background    = 'rgba(10,18,36,0.95)';
            fightBtn.style.borderColor   = PLAYER_COL;
            fightBtn.style.color         = PLAYER_COL;
        });
        fightBtn.addEventListener('click', () => this._startFight());
        mapCol.appendChild(fightBtn);

        // Shuffle button
        const shuffleBtn = document.createElement('button');
        shuffleBtn.textContent = '🔀  Shuffle Teams';
        shuffleBtn.style.cssText = [
            'width:100%', 'padding:5px 0',
            'background:transparent',
            'border:1px solid #252830',
            `color:${MUTED}`,
            `font-family:${FONT}`,
            'font-size:10px', 'letter-spacing:0.5px',
            'cursor:pointer',
            'transition:border-color 0.12s, color 0.12s',
        ].join(';');
        shuffleBtn.addEventListener('mouseenter', () => {
            shuffleBtn.style.borderColor = '#44484e';
            shuffleBtn.style.color = TEXT;
        });
        shuffleBtn.addEventListener('mouseleave', () => {
            shuffleBtn.style.borderColor = '#252830';
            shuffleBtn.style.color = MUTED;
        });
        shuffleBtn.addEventListener('click', () => this.show());
        mapCol.appendChild(shuffleBtn);

        // Back to menu
        const backBtn = document.createElement('button');
        backBtn.textContent = '← Mode Select';
        backBtn.style.cssText = [
            'width:100%', 'padding:4px 0',
            'background:transparent',
            'border:1px solid #1a1c22',
            'color:#383c44',
            `font-family:${FONT}`,
            'font-size:9px', 'letter-spacing:0.5px',
            'cursor:pointer',
            'transition:color 0.1s, border-color 0.1s',
        ].join(';');
        backBtn.addEventListener('mouseenter', () => {
            backBtn.style.color = MUTED;
            backBtn.style.borderColor = '#2e3238';
        });
        backBtn.addEventListener('mouseleave', () => {
            backBtn.style.color = '#383c44';
            backBtn.style.borderColor = '#1a1c22';
        });
        backBtn.addEventListener('click', () => {
            window._quickBattleMode = false;
            this.hide();
            window.modeSelectScreen?.show();
        });
        mapCol.appendChild(backBtn);

        // ── Right: Enemy team ──────────────────────────────────────────
        const enemyCol = document.createElement('div');
        enemyCol.style.cssText = 'flex:0 0 185px;display:flex;flex-direction:column;gap:5px;';
        body.appendChild(enemyCol);
        enemyCol.insertAdjacentHTML('beforeend',
            `<div style="font-size:9px;color:${ENEMY_COL};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;padding-bottom:4px;border-bottom:${DIVIDER};">TEAM B — Red &nbsp;(${this._enemyFighters.length})</div>`);
        this._enemyFighters.forEach(f => enemyCol.appendChild(this._makeFighterCard(f, 'enemy')));
        enemyCol.appendChild(this._makeTeamStatFooter(this._enemyFighters, ENEMY_COL));
    }

    // ── Fighter card (mirrors BattleSelectScreen style) ──────────────────

    _makeFighterCard(fighter, team) {
        const isPlayer = team === 'player';
        const borderCol = isPlayer ? '#1e2a3a' : '#3a1e1e';
        const bgCol     = isPlayer ? 'rgba(12,16,28,0.92)' : 'rgba(18,10,10,0.92)';
        const nameCol   = isPlayer ? '#88aaff' : '#ff9988';

        const card = document.createElement('div');
        card.style.cssText = [
            `background:${bgCol}`,
            `border:1px solid ${borderCol}`,
            'border-radius:2px', 'padding:2px 4px',
            'display:flex', 'flex-direction:row', 'align-items:center',
            'gap:4px', 'box-sizing:border-box',
        ].join(';');

        // Face + name
        const photoFrame = document.createElement('div');
        photoFrame.style.cssText = 'flex:0 0 28px;display:flex;flex-direction:column;align-items:center;justify-content:center;';
        const cnv = document.createElement('canvas');
        cnv.width = 24; cnv.height = 24;
        cnv.style.cssText = 'background:#1a1e26;border-radius:2px;width:24px;height:24px;display:block;image-rendering:pixelated;';
        if (fighter.faceCanvas) cnv.getContext('2d').drawImage(fighter.faceCanvas, 0, 0, 24, 24);
        photoFrame.appendChild(cnv);
        const nameEl = document.createElement('div');
        nameEl.style.cssText = `font-size:6px;font-weight:600;color:${nameCol};margin-top:1px;text-align:center;width:28px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;
        nameEl.textContent = fighter.name;
        photoFrame.appendChild(nameEl);
        card.appendChild(photoFrame);

        // Two-column stat bars
        const FILLS = [
            isPlayer ? 'rgba(100,160,255,0.85)' : 'rgba(255,60,60,0.85)',
            isPlayer ? 'rgba(100,160,255,0.85)' : 'rgba(255,60,60,0.85)',
            'rgba(0,180,255,0.85)',
            '#ffe066',
            'rgba(168,255,120,0.8)',
        ];
        const LABELS = ['HP','SPD','ASPD','INT','ACC'];
        const vals = [
            fighter.stats.hp           || 0,
            fighter.stats.moveSpeed    || 0,
            fighter.stats.attackSpeed  || 0,
            fighter.stats.intelligence || 0,
            fighter.stats.accuracy     || 5,
        ];

        const statWrap = document.createElement('div');
        statWrap.style.cssText = 'flex:0 0 auto;display:flex;flex-direction:row;gap:4px;align-items:flex-start;';
        [[0, 1], [2, 3, 4]].forEach(indices => {
            const col = document.createElement('div');
            col.style.cssText = 'display:flex;flex-direction:column;gap:1px;';
            indices.forEach(i => {
                const val = Math.min(10, Math.max(0, vals[i]));
                const rowEl = document.createElement('div');
                rowEl.style.cssText = 'display:flex;flex-direction:column;gap:0;';
                const bar = document.createElement('div');
                bar.style.cssText = 'display:flex;gap:1px;';
                for (let s = 0; s < 10; s++) {
                    const seg = document.createElement('div');
                    seg.style.cssText = `width:4px;height:4px;border-radius:1px;box-sizing:border-box;background:${s < val ? FILLS[i] : 'rgba(20,24,32,0.9)'};`;
                    bar.appendChild(seg);
                }
                const lbl = document.createElement('div');
                lbl.style.cssText = `font-size:5px;color:#666;text-transform:uppercase;white-space:nowrap;margin-top:1px;line-height:1;`;
                lbl.textContent = LABELS[i];
                rowEl.appendChild(bar);
                rowEl.appendChild(lbl);
                col.appendChild(rowEl);
            });
            statWrap.appendChild(col);
        });
        card.appendChild(statWrap);

        // Items
        const invList = document.createElement('div');
        invList.style.cssText = 'display:flex;flex-direction:row;gap:2px;margin-left:auto;align-self:center;';
        const padded = [...(fighter.items || []), null, null, null].slice(0, 3);
        padded.forEach(itemId => {
            const slot = document.createElement('div');
            slot.style.cssText = `width:18px;height:18px;background:${isPlayer ? 'rgba(10,14,28,0.9)' : 'rgba(20,10,10,0.9)'};border:1px solid ${isPlayer ? '#1e2a40' : '#2a1e1e'};border-radius:2px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;font-size:11px;line-height:1;`;
            if (itemId) {
                const def = ITEM_DEFS[itemId];
                if (def) slot.textContent = def.icon;
            }
            invList.appendChild(slot);
        });
        card.appendChild(invList);

        return card;
    }

    // ── Team stat footer ─────────────────────────────────────────────────

    _makeTeamStatFooter(fighters, accentColor) {
        const n = fighters.length;
        if (n === 0) return document.createElement('div');
        const totalHp  = fighters.reduce((s, f) => s + f.stats.maxHp, 0);
        const avgSpd   = (fighters.reduce((s, f) => s + (f.stats.moveSpeed || 0), 0) / n).toFixed(1);
        const avgAspd  = (fighters.reduce((s, f) => s + (f.stats.attackSpeed || 0), 0) / n).toFixed(1);
        const rangedCt = fighters.filter(f => f.skills?.rangedAttack && !f.skills?.meleeAttack).length;
        const itemCt   = fighters.reduce((s, f) => s + (f.items?.length || 0), 0);

        const footer = document.createElement('div');
        footer.style.cssText = `border-top:${DIVIDER};padding-top:5px;margin-top:2px;display:grid;grid-template-columns:repeat(3,1fr);gap:3px;`;
        const pill = (lbl, val, col = '#888') =>
            `<div style="display:flex;flex-direction:column;background:rgba(255,255,255,0.025);border:1px solid #1e2228;border-radius:2px;padding:2px 5px;">` +
            `<span style="font-size:6px;color:#444;text-transform:uppercase;letter-spacing:0.3px;">${lbl}</span>` +
            `<span style="font-size:10px;font-weight:700;color:${col};">${val}</span></div>`;
        footer.insertAdjacentHTML('beforeend',
            pill('HP', totalHp, accentColor) +
            pill('Avg SPD', avgSpd, '#ffb04d') +
            pill('Avg ASPD', avgAspd, '#00ccff') +
            pill('Ranged', `${rangedCt}/${n}`, rangedCt > 0 ? '#7cf3ff' : '#444') +
            pill('Items', itemCt, itemCt > 0 ? '#ffe066' : '#444') +
            pill('Size', n, '#888')
        );
        return footer;
    }

    // ── Mini-map canvas ──────────────────────────────────────────────────
    // Identical algorithm to BattleSelectScreen._buildMiniMap but renders
    // player fighters (blue) and enemy fighters (red) on the same map.

    _buildMiniMap(fighters, terrain) {
        const GRID   = terrain?.gridSize ?? 9;
        const TW     = 80;
        const TH     = 40;
        const WALL_H = 18;
        const PAD    = 8;

        const W = GRID * TW + PAD * 2;
        const H = GRID * TH + WALL_H + PAD * 2;

        const canvas = document.createElement('canvas');
        canvas.width  = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#0a0c10';
        ctx.fillRect(0, 0, W, H);

        const cx     = PAD + (GRID - 1) * (TW / 2) + TW / 2;
        const topPad = PAD + WALL_H;

        const src        = terrain || window.gameState;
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
                const k = `${gx},${gy}`;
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

        // Fighter tokens
        const FACE    = TW * 0.44;
        const ITEM_FS = Math.max(10, Math.round(FACE * 0.52));
        const HX      = Math.round(FACE * 0.58);
        const HY      = Math.round(FACE * 0.30);
        const BADGE_FS = Math.max(8, Math.round(FACE * 0.42));
        const HAND_IDS = new Set(['basicGun', 'brassKnuckles', 'longSword']);

        for (const f of fighters) {
            const k = `${f.x},${f.y}`;
            if (holeTiles.has(k)) continue;
            const { sx, sy } = tileOrigin(f.x ?? 0, f.y ?? 0);
            const isPlayer = f.team === 'player';

            drawDia(sx, sy, TW, TH,
                isPlayer ? 'rgba(68,120,255,0.20)' : 'rgba(255,68,68,0.18)',
                isPlayer ? '#4488ff' : '#ff4444',
                1.5);

            const fl = sx - FACE / 2;
            const ft = sy - FACE / 2;
            if (f.faceCanvas) {
                ctx.drawImage(f.faceCanvas, fl, ft, FACE, FACE);
            } else {
                ctx.fillStyle = isPlayer ? 'rgba(30,60,200,0.9)' : 'rgba(200,30,30,0.9)';
                ctx.fillRect(fl, ft, FACE, FACE);
            }

            const items = f.items || [];
            if (items.length) {
                ctx.textBaseline = 'middle';
                ctx.textAlign    = 'center';
                const handId   = items.find(id => HAND_IDS.has(id));
                const handIcon = handId ? (ITEM_DEFS[handId]?.icon ?? '') : '';
                if (handIcon) {
                    ctx.font = `${ITEM_FS}px serif`;
                    ctx.fillText(handIcon, sx - HX, sy + HY);
                }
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

    // ── Start the fight ──────────────────────────────────────────────────

    _startFight() {
        const scene = window.game?.scene?.getScene('BattleScene');
        if (!scene) return;

        // Store player fighters so PostBattleScreen can display them
        window._quickBattlePlayerFighters = this._playerFighters;
        window._quickBattleMode = true;

        // Apply terrain to gameState so prepareBattleRound uses it
        if (this._terrain && window.gameState) {
            window.gameState.holeTiles         = this._terrain.holeTiles;
            window.gameState.wallTiles         = this._terrain.wallTiles;
            window.gameState.spawnZones        = this._terrain.spawnZones;
            window.gameState._terrainGridSize  = this._terrain.gridSize;
            window.gameState._terrainPreloaded = true;
            if (this._terrain.terrainTiles instanceof Map) {
                window.gameState.terrainTiles = this._terrain.terrainTiles;
            }
        }

        this.hide();

        // prepareBattleRound sets up the grid, positions enemies via a 60ms setTimeout,
        // and enters placement mode.
        scene.prepareBattleRound(this._enemyFighters);

        // After prep completes: exit placement mode, inject player team, and auto-start.
        const playerFighters = this._playerFighters;
        setTimeout(() => {
            // Exit placement mode cleanly (no player dragged anything)
            scene.placementManager?.exitPlacementMode?.();

            // Reset combat state on player fighters
            playerFighters.forEach(f => {
                f.isAlive    = true;
                f.stats.hp   = f.stats.maxHp;
                f.moveTally  = Math.random() * 8;
                f.attackTally = Math.random() * 8;
                f.animX = f.x;
                f.animY = f.y;
            });

            // Inject pre-positioned player team directly (bypasses drag-placement UI)
            if (window.gameState) window.gameState.playerTeam = playerFighters;

            // Call BattleScene.startBattle() — it sees playerTeam.length > 0 and proceeds
            scene.startBattle();
        }, 250);
    }
}

export const quickBattleScreen = new QuickBattleScreen();
window.quickBattleScreen = quickBattleScreen;
