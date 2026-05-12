/**
 * ExitPortalManager
 * After a player victory, draws two corridor exits that look like the battle grid
 * continuing past the boundary wall â€” one on the right edge, one on the bottom edge.
 *
 * Each exit renders:
 *   â€¢ 3 isometric "hallway" tiles extending outward past the grid
 *   â€¢ An opening gap drawn into the existing wall face on that edge
 *   â€¢ A chevron footprint arrow on the tiles pointing outward
 *   â€¢ A floating label above the mouth of the corridor (room type + hint)
 *   â€¢ A glow pulse on hover, click to confirm
 *
 * Usage:
 *   this.exitPortalManager = new ExitPortalManager(scene);
 *   this.exitPortalManager.show(nextNodes, (chosenNode) => { â€¦ });
 */

import { toIsometric } from '../utils/geometry.js';
import { CELL_SIZE, CELL_SIZE_SCALE, GRID_SIZE, COLORS, FIGHTER_BASE_COST, TERRAIN_TYPES } from '../config/gameConfig.js';
import Fighter from '../entities/Fighter.js';
import { generateTeam } from '../systems/TeamGenerator.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';

// â”€â”€ Style per destination type â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const NODE_STYLES = {
    battle:    { icon: '⚔️',  label: 'BATTLE',  color: 0x3a7fd8 },
    elite:     { icon: '💀',  label: 'ELITE',   color: 0xd4751a },
    shop:      { icon: '🛒',  label: 'SHOP',    color: 0x2aaa3a },
    itemCache: { icon: '📦',  label: 'CACHE',   color: 0xaa9922 },
    rest:      { icon: '🏕️', label: 'REST',    color: 0x2a8aaa },
    event:     { icon: '❓',  label: 'EVENT',   color: 0x9a2aaa },
    boss:      { icon: '👑',  label: 'BOSS',    color: 0xcc3333 },
};

// â”€â”€ Exit corridor definitions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Each exit extends from a specific edge of the grid in one of the two
// isometric axis directions.
//
// `dir`       â€” grid-space step per corridor tile { dx, dy }
// `wallRow`   â€” the last row of grid tiles adjacent to the mouth (for gap rendering)
// `mouthCol`  â€” which column within that wall row to open (index into wallRow tiles)
// `getWallTiles` â€” the set of edge tiles that form the wall face beside the mouth
// `edgeTile`  â€” the last real grid tile the fighters walk toward
const EXIT_DEFS = [
    {
        // RIGHT exit: extends in the +x grid direction from the middle of the right edge.
        dir:           { dx: 1, dy: 0 },
        getEdgeTile:   (n) => ({ x: n, y: Math.round(n / 2) }),
        // Wall tiles adjacent to the mouth opening (the 3 tiles just inside the right wall)
        getWallTiles:  (n) => [
            { x: n, y: Math.round(n / 2) - 1 },
            { x: n, y: Math.round(n / 2)     },
            { x: n, y: Math.round(n / 2) + 1 },
        ],
        // Label position: above the outermost corridor tile
        getLabelTile:  (n, depth) => ({ x: n + depth, y: Math.round(n / 2) }),
    },
    {
        // BOTTOM exit: extends in the +y grid direction from the middle of the bottom edge.
        dir:           { dx: 0, dy: 1 },
        getEdgeTile:   (n) => ({ x: Math.round(n / 2), y: n }),
        getWallTiles:  (n) => [
            { x: Math.round(n / 2) - 1, y: n },
            { x: Math.round(n / 2),     y: n },
            { x: Math.round(n / 2) + 1, y: n },
        ],
        getLabelTile:  (n, depth) => ({ x: Math.round(n / 2), y: n + depth }),
    },
];

// How many corridor tiles to draw past the boundary
const CORRIDOR_DEPTH = 3;

export class ExitPortalManager {
    constructor(scene) {
        this._scene    = scene;
        this._portals  = [];   // [{ gfx, labelContainer, node, edgeTile }]
        this._domCards = [];   // DOM preview card elements
        this._active   = false;
        this._chosen   = false;
    }

    // â”€â”€ Public API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    show(nextNodes, onChosen) {
        if (this._active) this.hide();
        this._active = true;
        this._chosen = false;

        // Generate enemy team + terrain previews for battle-type nodes
        this._generatePreviewsForNodes(nextNodes);

        nextNodes.slice(0, EXIT_DEFS.length).forEach((node, idx) => {
            if (!node) return;
            const def   = EXIT_DEFS[idx];
            const style = NODE_STYLES[node.type] ?? { icon: '→', label: 'EXIT', color: 0x00ccff };
            this._buildCorridor(idx, def, node, style, onChosen);
        });
    }

    // ── Generate preview data for battle/elite/boss nodes ──────────────────────

    _generatePreviewsForNodes(nodes) {
        const rs         = window.runState;
        const rosterSize = rs?.permanentRoster?.length ?? 1;
        const budget     = rs?.enemyBudget
            ? Math.max(FIGHTER_BASE_COST, rs.enemyBudget())
            : Math.max(FIGHTER_BASE_COST, rosterSize * FIGHTER_BASE_COST);
        const scene = this._scene;

        for (const node of nodes) {
            if (!['battle', 'elite', 'boss'].includes(node.type)) continue;
            if (node._preview) continue; // Already generated

            let fighters, terrain;
            if (Array.isArray(node.enemyFighters) && node.enemyFighters.length > 0) {
                fighters = node.enemyFighters;
                terrain  = scene?.generateTerrainSnapshot(fighters.length) ?? null;
            } else {
                const raw = generateTeam('enemy', budget, 200);
                fighters  = raw.fighters.map(data => {
                    const f = new Fighter(data.id, 'enemy', data.x, data.y);
                    data.items.forEach(id => f.addItem(id));
                    return f;
                });
                terrain = scene?.generateTerrainSnapshot(fighters.length) ?? null;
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
            node._preview = { fighters, terrain };
        }
    }

    // ── Build DOM preview card for a corridor exit ───────────────────────────

    _buildDOMPreviewCard(idx, node, style, onChoose, domLeft, domBottom) {
        const CARD_COLORS = {
            battle: { border: '#3a7fd8', bg: 'rgba(8,14,28,0.97)'  },
            elite:  { border: '#d4751a', bg: 'rgba(22,12,4,0.97)'  },
            boss:   { border: '#cc3333', bg: 'rgba(22,6,6,0.97)'   },
            shop:   { border: '#2aaa3a', bg: 'rgba(8,16,10,0.97)'  },
            rest:   { border: '#2a8aaa', bg: 'rgba(6,14,18,0.97)'  },
            event:  { border: '#9a2aaa', bg: 'rgba(14,6,18,0.97)'  },
        };
        const cc        = CARD_COLORS[node.type] ?? { border: '#00ccff', bg: 'rgba(6,10,18,0.97)' };
        const colorHex  = '#' + style.color.toString(16).padStart(6, '0');
        const rs        = window.runState;
        const nextRound = (rs?.round ?? 1) + 1;
        const FONT      = "'Inter','Segoe UI',Arial,sans-serif";
        const MUTED     = '#52555c';

        const viewport = document.getElementById('game-viewport') || document.body;
        const wrapper  = document.createElement('div');
        const CARD_W   = 180;
        const pos = `left:${Math.round(domLeft)}px;bottom:${Math.round(domBottom)}px`;

        wrapper.style.cssText = [
            'position:absolute', pos,
            `width:${CARD_W}px`,
            `background:${cc.bg}`,
            `border:1px solid ${cc.border}`,
            'border-radius:5px',
            'z-index:12000',
            'cursor:pointer',
            'user-select:none',
            `font-family:${FONT}`,
            'box-sizing:border-box',
            'opacity:0',
            'transform-origin:bottom center',
            'transform:scale(0.82) translateY(6px)',
            'transition:opacity 0.35s ease,transform 0.35s ease,border-color 0.15s,box-shadow 0.15s',
            'pointer-events:auto',
        ].join(';');

        // Fade-in animation
        const delay = idx * 300;
        setTimeout(() => {
            wrapper.style.opacity   = '1';
            wrapper.style.transform = 'scale(0.82) translateY(0)';
        }, delay + 100);

        wrapper.addEventListener('mouseenter', () => {
            wrapper.style.transform   = 'scale(1.0) translateY(0)';
            wrapper.style.borderColor = colorHex;
            wrapper.style.boxShadow   = `0 0 14px ${colorHex}66`;
        });
        wrapper.addEventListener('mouseleave', () => {
            wrapper.style.transform   = 'scale(0.82) translateY(0)';
            wrapper.style.borderColor = cc.border;
            wrapper.style.boxShadow   = '';
        });
        wrapper.addEventListener('click', onChoose);

        // Header
        const header = document.createElement('div');
        header.style.cssText = 'padding:5px 8px 4px;display:flex;align-items:center;gap:5px;';
        header.insertAdjacentHTML('beforeend',
            `<span style="font-family:'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',Arial,sans-serif;font-size:12px;line-height:1;">${style.icon}</span>` +
            `<span style="font-family:'VT323',monospace;font-size:16px;color:${colorHex};letter-spacing:1px;">${style.label}</span>` +
            `<span style="margin-left:auto;font-size:8px;color:${MUTED};">R${nextRound}</span>`
        );
        wrapper.appendChild(header);

        const bss = window.battleSelectScreen;

        if (['battle', 'elite', 'boss'].includes(node.type) && node._preview && bss) {
            const { fighters, terrain } = node._preview;

            // Mini-map only — no per-fighter rows
            const mapCanvas = bss._buildMiniMap(fighters, terrain);
            mapCanvas.style.cssText = 'width:100%;height:auto;display:block;';
            wrapper.appendChild(mapCanvas);

            // Compact summary stats row
            const n        = fighters.length;
            const totalHp  = fighters.reduce((s, f) => s + f.stats.maxHp,        0);
            const totalDmg = fighters.reduce((s, f) => s + (f.stats.damage || 1), 0);
            const itemCt   = fighters.reduce((s, f) => s + (f.items?.length || 0), 0);
            const rangedCt = fighters.filter(f => f.skills?.rangedAttack && !f.skills?.meleeAttack).length;

            const pill = (lbl, val, col = '#aaa') =>
                `<div style="display:flex;flex-direction:column;align-items:center;background:rgba(255,255,255,0.03);border:1px solid #1e2228;border-radius:2px;padding:2px 4px;flex:1;min-width:0;">` +
                `<span style="font-size:6px;color:#555;text-transform:uppercase;white-space:nowrap;">${lbl}</span>` +
                `<span style="font-size:9px;font-weight:700;color:${col};">${val}</span></div>`;

            const statsEl = document.createElement('div');
            statsEl.style.cssText = 'padding:3px 5px 5px;border-top:1px solid #1a1d24;display:flex;gap:2px;';
            statsEl.insertAdjacentHTML('beforeend',
                pill('FIGHTERS', n,                   '#ccc') +
                pill('HP',       totalHp,             '#cc4444') +
                pill('DMG',      totalDmg,            '#ff8c44') +
                pill('ITEMS',    itemCt,              itemCt > 0 ? '#ffe066' : '#555')
            );
            wrapper.appendChild(statsEl);

            if (rangedCt > 0) {
                const tagEl = document.createElement('div');
                tagEl.style.cssText = 'padding:0 5px 4px;';
                tagEl.insertAdjacentHTML('beforeend',
                    `<span style="font-size:7px;color:#7cf3ff;background:rgba(124,243,255,0.08);border:1px solid rgba(124,243,255,0.2);border-radius:2px;padding:1px 4px;">${rangedCt} ranged</span>`
                );
                wrapper.appendChild(tagEl);
            }

        } else if (node.type === 'shop') {
            const coins = rs?.coins ?? rs?.spendablePoints ?? 0;
            wrapper.insertAdjacentHTML('beforeend',
                `<div style="padding:8px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:6px;">` +
                `<div style="font-size:28px;line-height:1;">🛒</div>` +
                `<div style="font-size:9px;color:${MUTED};">Buy fighters & items</div>` +
                `<div style="font-family:'VT323',monospace;font-size:13px;color:#ffe066;">🪙 ${coins} coins</div>` +
                `</div>`
            );
        } else if (node.type === 'rest') {
            const roster   = rs?.permanentRoster ?? [];
            const healable = roster.filter(f => f.stats.hp < f.stats.maxHp).length;
            wrapper.insertAdjacentHTML('beforeend',
                `<div style="padding:8px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:5px;">` +
                `<div style="font-size:28px;line-height:1;">🏕️</div>` +
                `<div style="font-size:9px;color:${healable > 0 ? '#2aaccc' : '#555'};">${healable > 0 ? `+2 HP × ${healable}` : 'Full health'}</div>` +
                `</div>`
            );
        } else {
            wrapper.insertAdjacentHTML('beforeend',
                `<div style="padding:8px;text-align:center;font-size:9px;color:${MUTED};">Enter to find out.</div>`
            );
        }

        viewport.appendChild(wrapper);
        return wrapper;
    }

    hide() {
        for (const { gfx, labelContainer, hitZone } of this._portals) {
            this._scene.tweens.killTweensOf(gfx);
            this._scene.tweens.killTweensOf(labelContainer);
            gfx.destroy();
            labelContainer.destroy();
            hitZone?.destroy();
        }
        // Remove DOM preview cards
        for (const card of this._domCards) card.remove();
        this._domCards = [];
        this._portals  = [];
        this._active   = false;
    }

    // â”€â”€ Build one corridor exit â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    _buildCorridor(idx, def, node, style, onChosen) {
        const scene    = this._scene;
        const gridSize = scene.gridSize ?? GRID_SIZE;
        const n        = gridSize - 1;
        const S        = CELL_SIZE_SCALE;
        const oX       = scene._lastGridOriginX ?? 0;
        const oY       = scene._lastGridOriginY ?? 0;
        const tileH = (CELL_SIZE / 2) * S;
        const hw    = (CELL_SIZE / 2) * S;

        // Nominal grid-boundary tile (e.g. (8,4)) and actual outermost solid tile.
        // If the boundary tile is a hole or wall, scan inward so the corridor mouth
        // is always anchored to a visible floor tile; bridge tiles fill any gap.
        const nomBoundary = def.getEdgeTile(n);
        const edgeTile    = this._findEdgeTile(def, n);
        const gap = Math.round(
            Math.abs(nomBoundary.x - edgeTile.x) + Math.abs(nomBoundary.y - edgeTile.y)
        );

        // â”€â”€ Graphics object (corridor floor + wall gap + arrow) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        const gfx = scene.add.graphics();
        gfx.setDepth(4900);
        gfx.setAlpha(0);

        // Helpers — in _buildCorridor scope so drawCorridor closure can reuse them.
        // sc(gx,gy) → screen-space tile visual centre {cx,cy}.
        const sc = (gx, gy) => {
            const iso = toIsometric(gx, gy);
            return { cx: oX + iso.x * S, cy: oY + iso.y * S + tileH / 2 };
        };
        // dt(…) — draw one iso floor diamond (fill + optional stroke in one call).
        const dt = (cx, cy, fillColor, fillAlpha, lineColor, lineAlpha, lineW) => {
            if (fillAlpha > 0) {
                gfx.fillStyle(fillColor, fillAlpha);
                gfx.beginPath();
                gfx.moveTo(cx,      cy - tileH / 2);
                gfx.lineTo(cx + hw, cy);
                gfx.lineTo(cx,      cy + tileH / 2);
                gfx.lineTo(cx - hw, cy);
                gfx.closePath();
                gfx.fillPath();
            }
            if (lineAlpha > 0) {
                gfx.lineStyle(lineW, lineColor, lineAlpha);
                gfx.beginPath();
                gfx.moveTo(cx,      cy - tileH / 2);
                gfx.lineTo(cx + hw, cy);
                gfx.lineTo(cx,      cy + tileH / 2);
                gfx.lineTo(cx - hw, cy);
                gfx.closePath();
                gfx.strokePath();
            }
        };

        const drawCorridor = (accentAlpha) => {
            gfx.clear();

            // â”€â”€ Corridor floor tiles â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
            // Bridge: paint any hole/wall tiles between edgeTile and nomBoundary,
            // ensuring the corridor visually connects to the solid grid floor.
            for (let g = 1; g <= gap; g++) {
                const { cx, cy } = sc(
                    edgeTile.x + def.dir.dx * g,
                    edgeTile.y + def.dir.dy * g
                );
                dt(cx, cy, COLORS.NEUTRAL_TILE, 0.4,  COLORS.GRID_LINE, 0.25, 1);
                dt(cx, cy, style.color,          accentAlpha * 0.5, 0, 0, 0);
            }

            // Outside corridor tiles: always anchored to nomBoundary + dir * d
            // so they are guaranteed to be outside the grid.
            for (let d = 1; d <= CORRIDOR_DEPTH; d++) {
                const { cx, cy } = sc(
                    nomBoundary.x + def.dir.dx * d,
                    nomBoundary.y + def.dir.dy * d
                );
                const darkAlpha = 0.55 - d * 0.1;
                const lineAlpha = Math.max(0, 0.5 - d * 0.1);
                dt(cx, cy, COLORS.NEUTRAL_TILE, darkAlpha, COLORS.GRID_LINE, lineAlpha, 1);
                dt(cx, cy, style.color, accentAlpha * (1 - d * 0.2), 0, 0, 0);

                // Side wall face perpendicular to travel direction
                const wallH = tileH * 0.38;
                gfx.fillStyle(def.dir.dx === 1 ? 0x222222 : 0x2a2a2a, 0.75);
                gfx.beginPath();
                if (def.dir.dx === 1) {
                    gfx.moveTo(cx - hw, cy - wallH);
                    gfx.lineTo(cx,      cy - tileH / 2 - wallH);
                    gfx.lineTo(cx,      cy - tileH / 2);
                    gfx.lineTo(cx - hw, cy);
                } else {
                    gfx.moveTo(cx + hw, cy - wallH);
                    gfx.lineTo(cx,      cy - tileH / 2 - wallH);
                    gfx.lineTo(cx,      cy - tileH / 2);
                    gfx.lineTo(cx + hw, cy);
                }
                gfx.closePath();
                gfx.fillPath();
            }

            // â”€â”€ Opening gap in the boundary wall â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
            // Re-draw the mouth tile with a bright highlight to show the wall
            // has "opened" there.
            // Mouth tile highlight at edgeTile (the solid grid anchor)
            const { cx: mcx, cy: mcy } = sc(edgeTile.x, edgeTile.y);
            dt(mcx, mcy, style.color, accentAlpha * 0.45, style.color, accentAlpha, 2);

            // â”€â”€ Chevron arrow on the innermost corridor tile â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
            // Arrow on first outside tile (one step past the grid boundary)
            const { cx: ax, cy: ay } = sc(
                nomBoundary.x + def.dir.dx,
                nomBoundary.y + def.dir.dy
            );
            this._drawFootprintArrow(gfx, ax, ay, def.dir, tileH, hw, style.color, accentAlpha);
        };

        drawCorridor(0.30);

        // â”€â”€ Floating label above the corridor mouth â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        // Label floats above the first outside tile (one step past the grid boundary)
        const lIso = toIsometric(nomBoundary.x + def.dir.dx, nomBoundary.y + def.dir.dy);
        const lsx  = oX + lIso.x * S;
        const lsy  = oY + lIso.y * S - tileH * 0.5;

        const labelContainer = scene.add.container(lsx, lsy);
        labelContainer.setDepth(5100);
        labelContainer.setAlpha(0);

        // Icon rendered separately with emoji-capable fonts so it doesn't appear as garbage
        const iconText = scene.add.text(-2, -2,
            style.icon,
            {
                fontFamily: "'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', Arial, sans-serif",
                fontSize:   '14px',
                align:      'center',
            }
        ).setOrigin(1.0, 1.0);
        labelContainer.add(iconText);

        const titleText = scene.add.text(2, 0,
            style.label,
            {
                fontFamily: "'VT323', 'Inter', monospace",
                fontSize:   '16px',
                color:      '#ffffff',
                stroke:     '#000000',
                strokeThickness: 4,
                align:      'center',
            }
        ).setOrigin(0.0, 1.0);
        labelContainer.add(titleText);

        const hintStr = this._buildHint(node);
        if (hintStr) {
            const hintText = scene.add.text(0, 4,
                hintStr,
                {
                    fontFamily: "'VT323', 'Inter', monospace",
                    fontSize:   '12px',
                    color:      '#aaaaaa',
                    stroke:     '#000000',
                    strokeThickness: 3,
                    align:      'center',
                }
            ).setOrigin(0.5, 0.0);
            labelContainer.add(hintText);
        }

        // â”€â”€ Invisible hit zone over the corridor (for click/hover) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        // Covers the mouth tile + corridor strip
        // Hit zone: from the solid edgeTile anchor to the last outside corridor tile
        const firstIso  = toIsometric(edgeTile.x, edgeTile.y);
        const lastIso   = toIsometric(
            nomBoundary.x + def.dir.dx * CORRIDOR_DEPTH,
            nomBoundary.y + def.dir.dy * CORRIDOR_DEPTH
        );
        const minSX = Math.min(oX + firstIso.x * S, oX + lastIso.x * S) - hw;
        const minSY = Math.min(oY + firstIso.y * S, oY + lastIso.y * S) - tileH;
        const spanX = Math.abs((oX + lastIso.x * S) - (oX + firstIso.x * S)) + hw * 2;
        const spanY = Math.abs((oY + lastIso.y * S) - (oY + firstIso.y * S)) + tileH * 2;

        const hitZone = scene.add.zone(
            minSX + spanX / 2,
            minSY + spanY / 2,
            spanX,
            spanY
        ).setInteractive().setDepth(5050);

        hitZone.on('pointerover',  () => { drawCorridor(0.60); labelContainer.setScale(1.05); });
        hitZone.on('pointerout',   () => { drawCorridor(0.30); labelContainer.setScale(1.0);  });
        hitZone.on('pointerdown',  () => {
            if (this._chosen) return;
            this._chosen = true;
            this._onExitChosen(node, edgeTile, onChosen);
        });

        // â”€â”€ Fade in â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        const delay = idx * 250;
        scene.tweens.add({ targets: gfx,            alpha: 1, duration: 550, delay, ease: 'Sine.easeOut' });
        scene.tweens.add({ targets: labelContainer, alpha: 1, duration: 550, delay: delay + 100, ease: 'Sine.easeOut' });

        // â”€â”€ Float label up/down gently â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
        scene.tweens.add({
            targets:  labelContainer,
            y:        lsy - 6,
            duration: 1400,
            delay:    delay + 600,
            yoyo:     true,
            repeat:   -1,
            ease:     'Sine.easeInOut',
        });

        // Position cards by exit direction rather than trying to anchor to the
        // corridor tile (both exits land near screen-bottom so geometry anchoring
        // is unreliable). Right exit → right side; left/bottom exit → left side.
        const vpEl   = document.getElementById('game-viewport') || document.body;
        const vpW2   = vpEl.clientWidth  || 1366;
        const CARD_W = 180;
        const BOTTOM = 200; // px from screen bottom — lifts card above the corridor mouth
        const domLeft   = idx === 0
            ? vpW2 - CARD_W - 12          // right side
            : 12;                          // left side
        const domBottom = BOTTOM;
        const domCard = this._buildDOMPreviewCard(idx, node, style, () => {
            if (this._chosen) return;
            this._chosen = true;
            this._onExitChosen(node, edgeTile, onChosen);
        }, domLeft, domBottom);
        this._domCards.push(domCard);

        this._portals.push({ gfx, labelContainer, hitZone, node, edgeTile });
    }

    // â”€â”€ Footprint arrow â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    // Draws a small isometric-style footprint chevron on a floor tile.
    _findEdgeTile(def, n) {
        const holes = window.gameState?.holeTiles ?? new Set();
        const walls = window.gameState?.wallTiles ?? new Set();
        const base  = def.getEdgeTile(n);
        for (let inward = 0; inward <= n; inward++) {
            const tx = Math.round(base.x - def.dir.dx * inward);
            const ty = Math.round(base.y - def.dir.dy * inward);
            if (tx < 0 || ty < 0 || tx > n || ty > n) break;
            const key = `${tx},${ty}`;
            if (!holes.has(key) && !walls.has(key)) return { x: tx, y: ty };
        }
        return base;
    }

    _drawFootprintArrow(gfx, cx, cy, dir, tileH, hw, color, alpha) {
        // The chevron is drawn relative to the tile centre.
        // It points in the grid travel direction projected onto iso screen space.
        const S    = CELL_SIZE_SCALE;
        const size = tileH * 0.45;

        // Two iso screen-space unit vectors:
        //  +x grid dir â†’ screen (+hw, +tileH/2) normalised
        //  +y grid dir â†’ screen (-hw, +tileH/2) normalised
        const ux = dir.dx * hw  + dir.dy * (-hw);
        const uy = dir.dx * (tileH / 2) + dir.dy * (tileH / 2);
        const ulen = Math.hypot(ux, uy) || 1;
        const nx   = ux / ulen, ny = uy / ulen;   // normalised travel direction
        const px   = -ny,       py = nx;           // perpendicular (right)

        const tip   = { x: cx + nx * size,         y: cy + ny * size         };
        const baseL = { x: cx - nx * size * 0.3 - px * size * 0.5,
                        y: cy - ny * size * 0.3 - py * size * 0.5 };
        const baseR = { x: cx - nx * size * 0.3 + px * size * 0.5,
                        y: cy - ny * size * 0.3 + py * size * 0.5 };

        gfx.fillStyle(color, alpha * 0.85);
        gfx.lineStyle(1, 0x000000, alpha * 0.5);
        gfx.beginPath();
        gfx.moveTo(baseL.x, baseL.y);
        gfx.lineTo(tip.x,   tip.y  );
        gfx.lineTo(baseR.x, baseR.y);
        gfx.closePath();
        gfx.fillPath();
        gfx.strokePath();
    }

    // â”€â”€ Info hint â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    _buildHint(node) {
        const rs        = window.runState;
        const round     = rs?.round ?? 1;
        const nextRound = round + 1;
        const coins     = rs?.coins ?? rs?.spendablePoints ?? 0;

        if (Array.isArray(node.enemyFighters) && node.enemyFighters.length > 0) {
            const n    = node.enemyFighters.length;
            const diff = node.budget
                ? (node.budget <= 18 ? 'Easy' : node.budget <= 27 ? 'Normal' : 'Hard')
                : 'Normal';
            return `Round ${nextRound}  ·  ${n} fighters  ·  ${diff}`;
        }
        if (node.budget) {
            const diff = node.budget <= 18 ? 'Easy' : node.budget <= 27 ? 'Normal' : 'Hard';
            return `Round ${nextRound}  ·  ${diff}`;
        }
        if (node.type === 'shop')  return `Round ${nextRound}  ·  ${coins} coins to spend`;
        if (node.type === 'rest')  return `Round ${nextRound}  ·  Heal your team`;
        if (node.type === 'boss')  return `Round ${nextRound}  ·  Final encounter`;
        if (node.type === 'elite') return `Round ${nextRound}  ·  Elite: bonus rewards`;
        if (node.type === 'battle') return `Round ${nextRound}  ·  Combat encounter`;
        if (node.type === 'event') return `Round ${nextRound}  ·  Unknown fate`;
        return `Round ${nextRound}`;
    }

    // â”€â”€ Walk-through animation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    async _onExitChosen(node, edgeTile, callback) {
        const scene     = this._scene;
        const gameState = window.gameState ?? {};
        const S         = CELL_SIZE_SCALE;

        // Disable all hit zones during animation
        for (const { hitZone } of this._portals) hitZone?.disableInteractive();

        // Walk fighters to the edge tile
        const oX   = scene._lastGridOriginX ?? 0;
        const oY   = scene._lastGridOriginY ?? 0;
        const eIso = toIsometric(edgeTile.x, edgeTile.y);
        const targetX = Math.round(oX + eIso.x * S);
        const targetY = Math.round(oY + eIso.y * S);

        const alivePlayers = (gameState.playerTeam ?? []).filter(f => f.isAlive);
        await Promise.all(
            alivePlayers.map((fighter, i) => new Promise(resolve => {
                const sd = scene.fighterSprites?.[fighter.id];
                if (!sd?.container) { resolve(); return; }
                scene.tweens.add({
                    targets:  sd.container,
                    x:        targetX,
                    y:        targetY,
                    duration: 500,
                    delay:    i * 80,
                    ease:     'Sine.easeInOut',
                    onComplete: resolve,
                });
            }))
        );

        // Fade fighters out into the corridor
        const sprites = alivePlayers
            .map(f => scene.fighterSprites?.[f.id]?.container)
            .filter(Boolean);
        await new Promise(resolve => {
            if (!sprites.length) { resolve(); return; }
            scene.tweens.add({
                targets:  sprites,
                alpha:    0,
                duration: 300,
                ease:     'Sine.easeIn',
                onComplete: resolve,
            });
        });

        // Fade everything out
        for (const { gfx, labelContainer } of this._portals) {
            scene.tweens.add({ targets: gfx,            alpha: 0, duration: 200 });
            scene.tweens.add({ targets: labelContainer, alpha: 0, duration: 200 });
        }
        await new Promise(r => setTimeout(r, 230));

        // Commit preview data so PostBattleScreen can start the battle directly
        if (node._preview && window.runState) {
            window.runState.chosenBattle = node._preview;
            const { terrain } = node._preview;
            if (window.gameState && terrain) {
                window.gameState.holeTiles         = terrain.holeTiles;
                window.gameState.wallTiles         = terrain.wallTiles;
                window.gameState.spawnZones        = terrain.spawnZones;
                window.gameState._terrainGridSize  = terrain.gridSize;
                window.gameState._terrainPreloaded = true;
                if (terrain.terrainTiles instanceof Map) {
                    window.gameState.terrainTiles = terrain.terrainTiles;
                }
            }
        }

        this.hide();
        callback(node);
    }
}
