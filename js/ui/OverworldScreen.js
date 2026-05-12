/**
 * OverworldScreen
 * Full-screen DOM overlay for the Overworld Campaign map.
 *
 * Layout:
 *   Left (≈70%)  — <canvas> map with nodes, edges, and fighter icon.
 *   Right (≈30%) — Node preview panel + mini roster display.
 *
 * Node types rendered on the map canvas:
 *   start    🚩  #336633
 *   battle   ⚔️  #3a6fd8
 *   elite    💀  #c46f18
 *   shop     🛒  #2a8a2a
 *   itemCache📦  #aa9922
 *   rest     🏕️  #2a8aaa
 *   event    ❓  #8a2aaa
 *   boss     👑  #8a1a1a
 */

import { generateMap }          from '../systems/OverworldMapGenerator.js';
import { OVERWORLD_EVENTS }     from '../systems/OverworldEventResolver.js';
import { ITEM_DEFS }            from '../config/itemDatabase.js';
import { TERRAIN_TYPES }        from '../config/gameConfig.js';

const OVERLAY_ID = 'overworld-screen';
const FONT       = "'Inter','Segoe UI',Arial,sans-serif";
const PANEL_BG   = '#090909';
const MUTED      = '#52555c';
const GOLD       = '#ffe066';

// ── Node visual config ────────────────────────────────────────────────────────
const NODE_STYLES = {
    start:     { color: '#33aa55', icon: '🚩', radius: 20, label: 'START' },
    battle:    { color: '#3a7fd8', icon: '⚔️',  radius: 22, label: 'BATTLE' },
    elite:     { color: '#d4751a', icon: '💀',  radius: 24, label: 'ELITE' },
    shop:      { color: '#2aaa3a', icon: '🛒',  radius: 22, label: 'SHOP' },
    itemCache: { color: '#aa9922', icon: '📦',  radius: 22, label: 'CACHE' },
    rest:      { color: '#2a8aaa', icon: '🏕️',  radius: 22, label: 'REST' },
    event:     { color: '#9a2aaa', icon: '❓',  radius: 22, label: 'EVENT' },
    boss:      { color: '#cc3333', icon: '👑',  radius: 28, label: 'BOSS' },
};

export class OverworldScreen {
    constructor() {
        this._el           = null;
        this._canvas       = null;
        this._ctx          = null;
        this._rightPanel   = null;
        this._animFrame    = null;
        this._animTick     = 0;
        this._hoveredId    = null;
        this._selectedNode = null;
        this._canvasW      = 940;
        this._canvasH      = 700;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    show() {
        const ors = window.overworldRunState;
        // Generate a fresh map each new run (mapData is null after initOverworldRun)
        if (!ors.mapData) {
            const map = generateMap(this._canvasW, this._canvasH);
            ors.setMap(map);
        }

        this._build();
        this._renderMap();
        this._startAnimation();
    }

    hide() {
        this._stopAnimation();
        if (this._el) {
            this._el.remove();
            this._el = null;
        }
    }

    /**
     * Generate the run map (if needed) and immediately enter the first available room.
     * Called at run start instead of show() so the map canvas is never displayed.
     */
    initAndEnterFirstRoom() {
        const ors = window.overworldRunState;
        if (!ors.mapData) {
            const map = generateMap(this._canvasW, this._canvasH);
            ors.setMap(map);
        }
        const supported  = new Set(['battle', 'elite', 'boss', 'shop', 'rest']);
        const nextNodes  = ors.getAvailableNextNodes();
        const first = nextNodes.find(n => supported.has(n.type)) ?? nextNodes[0];
        if (first) {
            this.enterNode(first);
        } else {
            window.battleSelectScreen?.show();
        }
    }

    // ── DOM Construction ──────────────────────────────────────────────────────

    _build() {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:absolute', 'inset:0', 'z-index:22000',
            `background:${PANEL_BG}`,
            'display:flex', 'flex-direction:row',
            `font-family:${FONT}`,
            'overflow:hidden',
        ].join(';');
        this._el = backdrop;
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        // ── Left: map canvas ──────────────────────────────────────────
        const leftPanel = document.createElement('div');
        leftPanel.style.cssText = [
            'flex:1', 'min-width:0',
            'display:flex', 'flex-direction:column',
            'position:relative',
            'background:#0a0c10',
        ].join(';');
        backdrop.appendChild(leftPanel);

        // Header bar
        const header = document.createElement('div');
        header.style.cssText = [
            'display:flex', 'align-items:center', 'justify-content:space-between',
            'padding:8px 18px',
            'background:#0a0c10',
            'border-bottom:1px solid #353a44',
            'flex-shrink:0',
        ].join(';');
        header.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:center;gap:10px;">
                <div style="width:3px;height:22px;background:#44aa66;border-radius:1px;"></div>
                <div style="font-family:'VT323',monospace;font-size:22px;color:#c4c8d0;letter-spacing:4px;">OVERWORLD — CAMPAIGN</div>
            </div>
            <div id="ow-header-info" style="font-size:10px;color:${MUTED};letter-spacing:1px;"></div>
        `);
        leftPanel.appendChild(header);

        // Canvas wrapper (fills remaining height)
        const canvasWrap = document.createElement('div');
        canvasWrap.style.cssText = 'flex:1;display:flex;align-items:center;justify-content:center;overflow:hidden;';
        leftPanel.appendChild(canvasWrap);

        const canvas = document.createElement('canvas');
        canvas.width  = this._canvasW;
        canvas.height = this._canvasH;
        canvas.style.cssText = 'max-width:100%;max-height:100%;cursor:default;';
        this._canvas = canvas;
        this._ctx    = canvas.getContext('2d');
        canvasWrap.appendChild(canvas);

        canvas.addEventListener('mousemove', e => this._onMouseMove(e));
        canvas.addEventListener('click',     e => this._onCanvasClick(e));
        canvas.addEventListener('mouseleave', () => { this._hoveredId = null; this._renderMap(); canvas.style.cursor = 'default'; });

        // ── Right: info panel ─────────────────────────────────────────
        const rightPanel = document.createElement('div');
        rightPanel.style.cssText = [
            'width:390px', 'flex-shrink:0',
            'display:flex', 'flex-direction:column',
            'border-left:1px solid #353a44',
            'background:#090909',
            'overflow:hidden',
        ].join(';');
        backdrop.appendChild(rightPanel);
        this._rightPanel = rightPanel;

        this._renderRightPanel(null);
        this._updateHeaderInfo();
    }

    _updateHeaderInfo() {
        const el = document.getElementById('ow-header-info');
        if (!el) return;
        const ors  = window.overworldRunState;
        const coins = ors.coins ?? 0;
        const done  = ors.completedNodeIds.size;
        const total = (ors.mapData?.nodes?.length ?? 0) - 2; // exclude start + boss
        el.innerHTML = `<span style="color:${GOLD};">🪙 ${coins}</span> &nbsp;·&nbsp; <span style="color:#aaa;">${done} / ${total} nodes explored</span>`;
    }

    // ── Canvas Rendering ──────────────────────────────────────────────────────

    _renderMap() {
        const ctx    = this._ctx;
        const ors    = window.overworldRunState;
        const map    = ors.mapData;
        if (!ctx || !map) return;

        const W = this._canvasW;
        const H = this._canvasH;

        // Background
        ctx.fillStyle = '#0a0c10';
        ctx.fillRect(0, 0, W, H);

        // Tactical grid background
        ctx.strokeStyle = 'rgba(255,255,255,0.022)';
        ctx.lineWidth   = 1;
        for (let gx = 0; gx < W; gx += 28) {
            ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
        }
        for (let gy = 0; gy < H; gy += 28) {
            ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
        }
        // Edge vignette
        const vgGrad = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.72);
        vgGrad.addColorStop(0, 'rgba(0,0,0,0)');
        vgGrad.addColorStop(1, 'rgba(0,0,0,0.45)');
        ctx.fillStyle = vgGrad;
        ctx.fillRect(0, 0, W, H);

        const nodeMap = new Map(map.nodes.map(n => [n.id, n]));

        // Available next node IDs
        const availableIds = new Set(
            ors.getAvailableNextNodes().map(n => n.id)
        );

        // ── Draw edges ────────────────────────────────────────────────
        for (const edge of map.edges) {
            const fromNode = nodeMap.get(edge.from);
            const toNode   = nodeMap.get(edge.to);
            if (!fromNode || !toNode) continue;

            const isCompleted = ors.completedNodeIds.has(edge.from);
            const isActive    = edge.from === ors.currentNodeId;
            const isAvailable = availableIds.has(edge.to) && isActive;

            let lineColor = '#1a1c22';  // default locked
            let lineWidth = 1;

            if (isCompleted) {
                lineColor = '#2a3030';
                lineWidth = 1.5;
            } else if (isAvailable) {
                lineColor = '#44aa66';
                lineWidth = 2;
            } else if (isActive) {
                lineColor = '#3a4a40';
                lineWidth = 1.5;
            }

            ctx.beginPath();
            ctx.strokeStyle = lineColor;
            ctx.lineWidth   = lineWidth;
            ctx.setLineDash(isAvailable ? [] : [4, 4]);
            ctx.moveTo(fromNode.x, fromNode.y);
            ctx.lineTo(toNode.x,   toNode.y);
            ctx.stroke();
            ctx.setLineDash([]);

            // Arrowhead near destination for available paths
            if (isAvailable) {
                const toStyle  = NODE_STYLES[toNode.type] ?? NODE_STYLES.battle;
                const totalD   = Math.hypot(toNode.x - fromNode.x, toNode.y - fromNode.y);
                if (totalD > 0) {
                    const t  = Math.max(0, (totalD - toStyle.radius - 5)) / totalD;
                    const ax = fromNode.x + t * (toNode.x - fromNode.x);
                    const ay = fromNode.y + t * (toNode.y - fromNode.y);
                    const ang = Math.atan2(toNode.y - fromNode.y, toNode.x - fromNode.x);
                    ctx.save();
                    ctx.translate(ax, ay);
                    ctx.rotate(ang);
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    ctx.lineTo(-9, -4);
                    ctx.lineTo(-9,  4);
                    ctx.closePath();
                    ctx.fillStyle = '#44aa66';
                    ctx.fill();
                    ctx.restore();
                }
            }
        }

        // ── Draw nodes ────────────────────────────────────────────────
        const pulse = 0.5 + 0.5 * Math.sin(this._animTick * 0.08);

        for (const node of map.nodes) {
            const style    = NODE_STYLES[node.type] ?? NODE_STYLES.battle;
            const r        = style.radius;
            const isCur    = node.id === ors.currentNodeId;
            const isDone   = ors.completedNodeIds.has(node.id);
            const isAvail  = availableIds.has(node.id);
            const isHover  = node.id === this._hoveredId;
            const isSel    = this._selectedNode?.id === node.id;

            // Pulsing ring for available-next nodes
            if (isAvail && !isDone) {
                const ringR = r + 8 + pulse * 5;
                ctx.beginPath();
                ctx.arc(node.x, node.y, ringR, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(68,170,102,${0.3 + pulse * 0.4})`;
                ctx.lineWidth   = 2;
                ctx.stroke();
            }

            // Selection ring
            if (isSel) {
                ctx.beginPath();
                ctx.arc(node.x, node.y, r + 5, 0, Math.PI * 2);
                ctx.strokeStyle = '#ffe066';
                ctx.lineWidth   = 2;
                ctx.stroke();
            }

            // Hover ring
            if (isHover && isAvail && !isDone) {
                ctx.beginPath();
                ctx.arc(node.x, node.y, r + 3, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255,255,255,0.5)';
                ctx.lineWidth   = 1.5;
                ctx.stroke();
            }

            // Node fill — dark base with colored ring and tinted inner glow
            const [fr, fg, fb] = hexToRgb(style.color);
            // Dark backing circle
            ctx.beginPath();
            ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
            ctx.fillStyle = isDone ? 'rgba(6,8,12,0.8)' : 'rgba(8,10,16,0.93)';
            ctx.fill();
            // Colored outer ring
            ctx.strokeStyle = isDone ? '#2a2c30' : (isAvail ? '#44aa66' : `rgba(${fr},${fg},${fb},0.75)`);
            ctx.lineWidth   = isCur ? 3 : (isAvail ? 2.5 : 1.5);
            ctx.stroke();
            // Inner color tint for active nodes
            if (!isDone) {
                ctx.beginPath();
                ctx.arc(node.x, node.y, r - 3, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(${fr},${fg},${fb},0.13)`;
                ctx.fill();
            }

            // Completed tick + dimmed label
            if (isDone) {
                ctx.fillStyle    = 'rgba(255,255,255,0.5)';
                ctx.font         = `${r * 0.9}px sans-serif`;
                ctx.textAlign    = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('✓', node.x, node.y);
                ctx.font         = `13px 'VT323',monospace`;
                ctx.fillStyle    = 'rgba(255,255,255,0.18)';
                ctx.textBaseline = 'top';
                ctx.fillText((style.label || node.type).toUpperCase(), node.x, node.y + r + 4);
                continue;
            }

            // Current node: draw roster leader face (then fall through to label)
            let drewFace = false;
            if (isCur && window.overworldRunState.permanentRoster.length > 0) {
                const leader = window.overworldRunState.permanentRoster[0];
                if (leader?.faceCanvas) {
                    const faceSize = r * 1.6;
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(node.x, node.y, r - 1, 0, Math.PI * 2);
                    ctx.clip();
                    ctx.drawImage(leader.faceCanvas,
                        node.x - faceSize / 2,
                        node.y - faceSize / 2,
                        faceSize, faceSize);
                    ctx.restore();
                    drewFace = true;
                }
            }

            // Node icon (only if face not drawn)
            if (!drewFace) {
                ctx.font         = `${Math.round(r * 0.85)}px sans-serif`;
                ctx.textAlign    = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(style.icon, node.x, node.y + 1);
            }

            // ── Type label below node ─────────────────────────────────────────
            const labelText = (style.label || node.label || node.type).toUpperCase();
            ctx.font         = `13px 'VT323',monospace`;
            ctx.textAlign    = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle    = isAvail ? '#44aa66' : (isCur ? `rgba(${fr},${fg},${fb},1)` : '#4a4f60');
            ctx.fillText(labelText, node.x, node.y + r + 4);

            // ── Enemy count pips for combat nodes ─────────────────────────────
            if (['battle', 'elite', 'boss'].includes(node.type) && node.enemyFighters?.length) {
                const count  = node.enemyFighters.length;
                const pipR   = 2.5;
                const gap    = 7;
                const startX = node.x - (count - 1) * gap / 2;
                const pipY   = node.y + r + 20;
                const pcol   = node.type === 'boss'  ? '#cc3333' :
                               node.type === 'elite' ? '#d4751a' : '#3a7fd8';
                for (let i = 0; i < count; i++) {
                    ctx.beginPath();
                    ctx.arc(startX + i * gap, pipY, pipR, 0, Math.PI * 2);
                    ctx.fillStyle = isAvail ? pcol : `${pcol}88`;
                    ctx.fill();
                }
            }
        }
    }

    _startAnimation() {
        const step = () => {
            this._animTick++;
            // Only re-render for pulsing ring (every 2 frames is fine at 60fps)
            if (this._animTick % 2 === 0) this._renderMap();
            this._animFrame = requestAnimationFrame(step);
        };
        this._animFrame = requestAnimationFrame(step);
    }

    _stopAnimation() {
        if (this._animFrame) {
            cancelAnimationFrame(this._animFrame);
            this._animFrame = null;
        }
    }

    // ── Mouse interactions ────────────────────────────────────────────────────

    _canvasCoords(e) {
        const rect = this._canvas.getBoundingClientRect();
        const scaleX = this._canvasW / rect.width;
        const scaleY = this._canvasH / rect.height;
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top)  * scaleY,
        };
    }

    _getNodeAt(cx, cy) {
        const ors = window.overworldRunState;
        if (!ors.mapData) return null;
        for (const node of ors.mapData.nodes) {
            const style = NODE_STYLES[node.type] ?? NODE_STYLES.battle;
            const dx = cx - node.x;
            const dy = cy - node.y;
            if (dx * dx + dy * dy <= (style.radius + 6) ** 2) return node;
        }
        return null;
    }

    _isNodeAvailable(node) {
        const ors = window.overworldRunState;
        return ors.getAvailableNextNodes().some(n => n.id === node.id);
    }

    _onMouseMove(e) {
        const { x, y } = this._canvasCoords(e);
        const node = this._getNodeAt(x, y);
        const newHover = node ? node.id : null;
        if (newHover !== this._hoveredId) {
            this._hoveredId = newHover;
            this._canvas.style.cursor = (node && this._isNodeAvailable(node)) ? 'pointer' : 'default';
        }
    }

    _onCanvasClick(e) {
        const { x, y } = this._canvasCoords(e);
        const node = this._getNodeAt(x, y);
        if (!node) return;

        this._selectedNode = node;
        this._renderMap();
        this._renderRightPanel(node);
    }

    // ── Right Panel ───────────────────────────────────────────────────────────

    _renderRightPanel(node) {
        const rp = this._rightPanel;
        if (!rp) return;
        rp.innerHTML = '';

        // Top: node preview (fills remaining space)
        const previewArea = document.createElement('div');
        previewArea.style.cssText = 'flex:1;overflow-y:auto;padding:14px 14px 0;display:flex;flex-direction:column;gap:10px;';
        rp.appendChild(previewArea);

        if (!node || node.type === 'start') {
            previewArea.insertAdjacentHTML('beforeend', `
                <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:14px;opacity:0.35;">
                    <div style="font-size:44px;">🗺️</div>
                    <div style="font-family:'VT323',monospace;font-size:20px;color:#c4c8d0;letter-spacing:3px;">SELECT A NODE</div>
                    <div style="font-size:10px;color:${MUTED};text-align:center;line-height:1.9;">
                        Click a <span style="color:#44aa66;">highlighted node</span><br>to preview and enter it.
                    </div>
                </div>
            `);
        } else {
            this._buildNodePreview(previewArea, node);
        }

        // Bottom: roster mini-cards (always visible)
        const rosterSection = document.createElement('div');
        rosterSection.style.cssText = 'flex-shrink:0;border-top:1px solid #1e2228;padding:8px 10px;display:flex;flex-direction:column;gap:5px;background:#0d0f14;';
        rosterSection.insertAdjacentHTML('beforeend', `
            <div style="font-size:8px;color:${MUTED};text-transform:uppercase;letter-spacing:1px;margin-bottom:2px;">Your Team</div>
        `);
        const ors = window.overworldRunState;
        if (ors.permanentRoster.length === 0) {
            rosterSection.insertAdjacentHTML('beforeend', `<div style="font-size:10px;color:#444;">No fighters yet.</div>`);
        } else {
            for (const f of ors.permanentRoster) {
                rosterSection.appendChild(this._makeMiniRosterCard(f));
            }
        }
        rp.appendChild(rosterSection);
    }

    _buildNodePreview(container, node) {
        const style    = NODE_STYLES[node.type] ?? NODE_STYLES.battle;
        const isAvail  = this._isNodeAvailable(node);
        const isDone   = window.overworldRunState.completedNodeIds.has(node.id);

        // Top color accent bar
        container.insertAdjacentHTML('beforeend', `
            <div style="width:100%;height:3px;background:${style.color};border-radius:1px;opacity:${isDone ? 0.3 : 0.85};flex-shrink:0;"></div>
        `);

        // Node header
        container.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:center;gap:10px;">
                <span style="font-size:28px;line-height:1;">${style.icon}</span>
                <div>
                    <div style="font-family:'VT323',monospace;font-size:22px;color:${style.color};letter-spacing:1px;">${node.label || node.type.toUpperCase()}</div>
                    ${isDone ? `<div style="font-size:9px;color:#55aa66;letter-spacing:1px;">✓ COMPLETED</div>` : ''}
                    ${!isDone && !isAvail ? `<div style="font-size:9px;color:${MUTED};letter-spacing:1px;">Not yet reachable</div>` : ''}
                </div>
            </div>
            <div style="width:100%;height:1px;background:#1e2228;"></div>
        `);

        if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') {
            this._buildFightPreview(container, node, isAvail, isDone);
        } else if (node.type === 'shop') {
            this._buildShopPreview(container, node, isAvail, isDone);
        } else if (node.type === 'itemCache') {
            this._buildCachePreview(container, node, isAvail, isDone);
        } else if (node.type === 'rest') {
            this._buildRestPreview(container, node, isAvail, isDone);
        } else if (node.type === 'event') {
            this._buildEventPreview(container, node, isAvail, isDone);
        }
    }

    // ── Preview builders ──────────────────────────────────────────────────────

    _buildFightPreview(container, node, isAvail, isDone) {
        // Difficulty rating
        const diffStars = Math.max(1, Math.min(5, Math.round(node.progress * 5)));
        const starColor = node.type === 'boss' ? '#cc4444' : node.type === 'elite' ? '#d4751a' : '#3a7fd8';
        const enemyCount = node.enemyFighters?.length ?? 0;
        container.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:center;gap:8px;padding:2px 0 4px;">
                <span style="font-size:15px;color:${starColor};letter-spacing:1px;">${'★'.repeat(diffStars)}${'☆'.repeat(5 - diffStars)}</span>
                <span style="font-size:9px;color:#52555c;letter-spacing:1px;">THREAT ${diffStars}/5</span>
                ${enemyCount ? `<span style="margin-left:auto;font-size:9px;color:#ff9988;letter-spacing:1px;">${enemyCount} ENEMIES</span>` : ''}
            </div>
        `);
        if (node.enemyFighters?.length) {
            // Mini-map
            const bss = window.battleSelectScreen;
            if (bss?._buildMiniMap) {
                const mapCanvas = bss._buildMiniMap(node.enemyFighters, node.terrain);
                mapCanvas.style.cssText = 'width:100%;height:auto;display:block;border:1px solid #2a2c34;border-radius:2px;';
                container.appendChild(mapCanvas);
            }

            // Enemy roster cards
            const rosterWrap = document.createElement('div');
            rosterWrap.style.cssText = 'display:flex;flex-direction:column;gap:3px;';
            for (const f of node.enemyFighters) {
                if (bss?._makeFighterCard) {
                    rosterWrap.appendChild(bss._makeFighterCard(f));
                }
            }
            container.appendChild(rosterWrap);

            // Budget pill
            container.insertAdjacentHTML('beforeend', `
                <div style="font-size:9px;color:${MUTED};text-align:right;">Enemy budget: <span style="color:#ff9988;">${node.budget}</span></div>
            `);
        }

        if (!isDone && isAvail) {
            const label = node.type === 'boss' ? '👑  FIGHT THE BOSS' : '⚔️  ENTER BATTLE';
            container.appendChild(this._makeActionButton(label, '#cc4444', () => this._enterBattle(node)));
        }
    }

    _buildShopPreview(container, node, isAvail, isDone) {
        const ors   = window.overworldRunState;
        const coins = ors.coins;
        const numUnlocked = ors.unlockedItems?.()?.length ?? 0;
        container.insertAdjacentHTML('beforeend', `
            <div style="text-align:center;padding:14px 0 8px;">
                <div style="font-size:48px;line-height:1;">🛒</div>
                <div style="font-size:11px;color:#aaa;margin-top:8px;line-height:1.9;">
                    Buy fighters, items, and upgrades.<br>
                    <span style="color:${GOLD};">🪙 ${coins} coins</span>
                    <span style="color:#52555c;"> · ${numUnlocked} items available</span>
                </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:4px;padding:0 4px;">
                <div style="display:flex;gap:6px;align-items:center;font-size:9px;color:#52555c;letter-spacing:1px;">
                    <span style="color:#3a7fd8;">⚔</span> Fighters &amp; weapons
                    &nbsp;·&nbsp;
                    <span style="color:#2aaa3a;">🛡</span> Gear &amp; upgrades
                </div>
            </div>
        `);
        if (!isDone && isAvail) {
            container.appendChild(this._makeActionButton('🛒  VISIT SHOP', '#2aaa3a', () => this._enterShop(node)));
        }
    }

    _buildCachePreview(container, node, isAvail, isDone) {
        container.insertAdjacentHTML('beforeend', `
            <div style="font-size:10px;color:#bbb;line-height:1.7;margin-bottom:4px;">
                Three items found in the stash — pick one for free.
            </div>
        `);
        const itemIds = node.items?.length ? node.items : [];
        const itemWrap = document.createElement('div');
        itemWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
        itemIds.forEach((itemId, idx) => {
            const def = ITEM_DEFS[itemId];
            if (!def) return;
            const row = document.createElement('div');
            row.style.cssText = [
                'display:flex', 'align-items:center', 'gap:12px',
                'background:rgba(20,20,10,0.95)',
                'border:1px solid #3a3010',
                'border-radius:2px', 'padding:8px 12px',
                isDone || !isAvail ? '' : 'cursor:pointer;transition:border-color 0.12s,background 0.12s;',
            ].join(';');
            if (!isDone && isAvail) {
                row.addEventListener('mouseenter', () => { row.style.borderColor='#ffe066'; row.style.background='rgba(30,24,0,0.97)'; });
                row.addEventListener('mouseleave', () => { row.style.borderColor='#3a3010'; row.style.background='rgba(20,20,10,0.95)'; });
                row.addEventListener('click', () => this._resolveItemCachePick(node, itemId));
            }
            row.insertAdjacentHTML('beforeend', `
                <span style="font-size:28px;line-height:1;">${def.icon}</span>
                <div>
                    <div style="font-family:'VT323',monospace;font-size:16px;color:#c4c8d0;">${def.name}</div>
                    <div style="font-size:9px;color:${MUTED};line-height:1.5;">${def.description}</div>
                </div>
                ${!isDone && isAvail ? `<span style="margin-left:auto;font-size:9px;color:${GOLD};font-weight:700;">FREE</span>` : ''}
            `);
            itemWrap.appendChild(row);
        });
        container.appendChild(itemWrap);
    }

    _buildRestPreview(container, node, isAvail, isDone) {
        const ors = window.overworldRunState;
        container.insertAdjacentHTML('beforeend', `
            <div style="text-align:center;padding:14px 0 8px;">
                <div style="font-size:48px;line-height:1;">🏕️</div>
                <div style="font-size:11px;color:#aaa;margin-top:10px;line-height:1.8;">
                    Rest here to restore all shields<br>and heal every fighter by <span style="color:#ff8888;">+2 HP</span>.
                </div>
            </div>
        `);
        // Show current HP for each fighter
        if (ors.permanentRoster.length) {
            const rows = document.createElement('div');
            rows.style.cssText = 'display:flex;flex-direction:column;gap:3px;margin-top:4px;';
            for (const f of ors.permanentRoster) {
                const healed = Math.min(f.stats.maxHp, f.stats.hp + 2);
                rows.insertAdjacentHTML('beforeend', `
                    <div style="display:flex;align-items:center;gap:8px;font-size:10px;color:#aaa;">
                        <span style="color:#ff8888;">${f.name}</span>
                        <span>HP: ${f.stats.hp} → <span style="color:#88ff88;">${healed}</span></span>
                    </div>
                `);
            }
            container.appendChild(rows);
        }
        if (!isDone && isAvail) {
            container.appendChild(this._makeActionButton('🏕️  REST', '#2a8aaa', () => this._resolveRest(node)));
        }
    }

    _buildEventPreview(container, node, isAvail, isDone) {
        const ev = node.eventId ? OVERWORLD_EVENTS[node.eventId] : null;
        if (!ev) { container.insertAdjacentHTML('beforeend', `<div style="color:${MUTED};">Unknown event.</div>`); return; }

        container.insertAdjacentHTML('beforeend', `
            <div style="font-size:10px;color:#bbb;line-height:1.75;">${ev.description}</div>
        `);

        if (!isDone && isAvail) {
            ['A', 'B'].forEach(key => {
                const choice = ev[`choice${key}`];
                const btn = document.createElement('div');
                btn.style.cssText = [
                    'background:rgba(16,10,24,0.97)',
                    'border:1px solid #4a2a6a',
                    'border-radius:2px', 'padding:10px 14px',
                    'cursor:pointer',
                    'transition:border-color 0.12s,background 0.12s',
                ].join(';');
                btn.addEventListener('mouseenter', () => { btn.style.borderColor='#8a2aaa'; btn.style.background='rgba(24,10,36,0.97)'; });
                btn.addEventListener('mouseleave', () => { btn.style.borderColor='#4a2a6a'; btn.style.background='rgba(16,10,24,0.97)'; });
                btn.insertAdjacentHTML('beforeend', `
                    <div style="font-family:'VT323',monospace;font-size:17px;color:#c07aef;letter-spacing:0.5px;">${key}: ${choice.label}</div>
                    <div style="font-size:9px;color:${MUTED};margin-top:3px;line-height:1.5;">${choice.description}</div>
                `);
                btn.addEventListener('click', () => this._resolveEvent(node, key));
                container.appendChild(btn);
            });
        } else if (isDone) {
            container.insertAdjacentHTML('beforeend', `<div style="font-size:10px;color:#55aa66;">✓ Decision made.</div>`);
        }
    }

    // ── Node enter / resolution ───────────────────────────────────────────────

    /**
     * Navigate to a node directly, bypassing the overworld map.
     * Called from PostBattleScreen when the player chose an exit portal.
     * Routes to the correct handler based on node type.
     */
    enterNode(node) {
        if (!node) { window.battleSelectScreen?.show(); return; }
        const type = node.type;
        if (type === 'battle' || type === 'elite' || type === 'boss') {
            this._enterBattle(node);
        } else if (type === 'shop') {
            this._enterShop(node);
        } else if (type === 'rest') {
            // Apply rest effect without touching map canvas DOM (avoids _resolveRest's map calls)
            const ors = window.overworldRunState;
            if (!ors.completedNodeIds.has(node.id)) {
                for (const f of ors.permanentRoster) {
                    f.stats.hp = Math.min(f.stats.maxHp, f.stats.hp + 2);
                    f.resetShield?.(3);
                }
                ors.moveToNode(node.id);
                ors.completeNode(node.id);
            }
            window.battleSelectScreen?.show();
        } else {
            // itemCache, event, unknown: advance the node and proceed to next battle
            const ors = window.overworldRunState;
            ors.moveToNode(node.id);
            window._currentOverworldNodeId = node.id;
            window.battleSelectScreen?.show();
        }
    }

    _enterBattle(node) {
        const ors   = window.overworldRunState;
        const scene = window.game?.scene?.getScene('BattleScene');
        if (!scene) return;

        ors.moveToNode(node.id);
        window._currentOverworldNodeId = node.id;

        // Read the live DOM roster cards and build the pending-deployment list,
        // exactly as BattleSelectScreen._chooseBattle does.  Without this,
        // prepareBattleRound has no players to auto-deploy and startBattle()
        // finds playerTeam empty and returns early.
        const players = [];
        document.querySelectorAll('#roster-slots .roster-player-card').forEach((card, i) => {
            const nameLabel = card.querySelector('.name-label');
            const statBars  = card.querySelectorAll('.stat-bar');
            const invSlots  = card.querySelectorAll('.inventory-slot');
            const cnv       = card.querySelector('canvas');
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

        // Preload terrain exactly as BattleSelectScreen._chooseBattle does,
        // including _terrainGridSize so prepareBattleRound restores the correct grid.
        const terrain = node.terrain;
        if (terrain && window.gameState) {
            window.gameState.holeTiles         = terrain.holeTiles;
            window.gameState.wallTiles         = terrain.wallTiles;
            window.gameState.spawnZones        = terrain.spawnZones;
            window.gameState.terrainTiles      = terrain.terrainTiles;
            window.gameState._terrainGridSize  = terrain.gridSize;
            window.gameState._terrainPreloaded = true;
        }

        // Also set roundBudget for PostBattleScreen compatibility
        ors.roundBudget = node.budget;

        this.hide();
        scene.prepareBattleRound(node.enemyFighters);
    }

    _enterShop(node) {
        const ors = window.overworldRunState;
        ors.moveToNode(node.id);
        window._currentOverworldNodeId = node.id;
        this.hide();
        window.shopScreen?.show();
    }

    _resolveItemCachePick(node, itemId) {
        // Prevent double-trigger
        if (window.overworldRunState.completedNodeIds.has(node.id)) return;

        const rs  = window.overworldRunState;
        const def = ITEM_DEFS[itemId];
        rs.addItem(itemId);
        rs.moveToNode(node.id);
        rs.completeNode(node.id);
        window.refreshItemsContainer?.();

        this._showFeedback(`You picked up ${def?.name ?? itemId}!`, '#ffe066');
        this._updateHeaderInfo();
        this._renderMap();
        this._renderRightPanel(null);
    }

    _resolveRest(node) {
        if (window.overworldRunState.completedNodeIds.has(node.id)) return;

        const rs = window.overworldRunState;
        for (const f of rs.permanentRoster) {
            f.stats.hp = Math.min(f.stats.maxHp, f.stats.hp + 2);
            f.resetShield?.(3);
        }
        rs.moveToNode(node.id);
        rs.completeNode(node.id);

        this._showFeedback('Your team rested. HP +2 and shields restored.', '#2a8aaa');
        this._updateHeaderInfo();
        this._renderMap();
        this._renderRightPanel(null);
    }

    _resolveEvent(node, choice) {
        if (window.overworldRunState.completedNodeIds.has(node.id)) return;

        const ev  = node.eventId ? OVERWORLD_EVENTS[node.eventId] : null;
        if (!ev) return;

        const rs     = window.overworldRunState;
        const result = ev.resolve(choice, rs);

        rs.moveToNode(node.id);

        if (result.type === 'message') {
            if (result.damage) {
                for (const f of rs.permanentRoster) {
                    f.stats.hp    = Math.max(1, f.stats.hp    - result.damage);
                    f.stats.maxHp = Math.max(1, f.stats.maxHp - result.damage);
                }
            }
            rs.completeNode(node.id);
            this._showFeedback(result.text, '#8a2aaa');
            this._updateHeaderInfo();
            this._renderMap();
            this._renderRightPanel(null);

        } else if (result.type === 'itemPick') {
            rs.completeNode(node.id);
            // Build a temporary item-pick inline overlay within the right panel
            this._showInlineItemPick(result.count, result.message, node);

        } else if (result.type === 'halfPriceBuy') {
            rs.completeNode(node.id);
            this._showInlineHalfPriceBuy(result.message, node);

        } else if (result.type === 'miniFight') {
            rs.completeNode(node.id);
            // Launch a mini fight — build a temporary enemy team for it
            this._launchMiniFight(result, node);
        }
    }

    _launchMiniFight(result, node) {
        const { generateTeam } = window._owGetTeamFn ?? {};
        const scene = window.game?.scene?.getScene('BattleScene');
        if (!scene) { this._showFeedback('Fight skipped (scene not ready).', '#cc4444'); return; }

        const rs  = window.overworldRunState;
        const raw = (window.generateTeam ?? window._generateTeam ?? (() => null))(
            'enemy', result.budget, 999
        );
        if (!raw) { this._showFeedback('Opponents fled.', '#aaa'); return; }

        const Fighter = window._FighterClass;
        if (!Fighter) { this._showFeedback('Fight skipped.', '#aaa'); return; }

        const fighters = raw.fighters.map(data => {
            const f = new Fighter(data.id, 'enemy', data.x, data.y);
            data.items.forEach(id => f.addItem(id));
            return f;
        });

        // Store reward so PostBattleScreen can pick it up
        window._miniFightReward = result.reward;
        window._currentOverworldNodeId = node.id;

        const terrain = scene.generateTerrainSnapshot(fighters.length);
        if (terrain && window.gameState) {
            window.gameState.holeTiles         = terrain.holeTiles;
            window.gameState.wallTiles         = terrain.wallTiles;
            window.gameState.spawnZones        = terrain.spawnZones;
            window.gameState.terrainTiles      = terrain.terrainTiles;
            window.gameState._terrainGridSize  = terrain.gridSize;
            window.gameState._terrainPreloaded = true;
        }

        // Build the pending-deployment list from the live DOM roster cards so
        // prepareBattleRound auto-places the player's fighters on the grid.
        const players = [];
        document.querySelectorAll('#roster-slots .roster-player-card').forEach((card, i) => {
            const nameLabel = card.querySelector('.name-label');
            const statBars  = card.querySelectorAll('.stat-bar');
            const invSlots  = card.querySelectorAll('.inventory-slot');
            const cnv       = card.querySelector('canvas');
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

        this.hide();
        scene.prepareBattleRound(fighters);
    }

    _showInlineItemPick(count, message, sourceNode) {
        const rp = this._rightPanel;
        if (!rp) return;
        rp.innerHTML = '';

        const container = document.createElement('div');
        container.style.cssText = 'flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;';
        rp.appendChild(container);

        container.insertAdjacentHTML('beforeend', `
            <div style="font-family:'VT323',monospace;font-size:20px;color:#ffe066;letter-spacing:2px;">FREE ITEM PICK</div>
            <div style="font-size:10px;color:#bbb;">${message} Pick ${count} item${count > 1 ? 's' : ''}.</div>
            <div style="width:100%;height:1px;background:#1e2228;"></div>
        `);

        const rs       = window.overworldRunState;
        const poolBase = rs.unlockedItems?.() ?? [];
        const pool     = poolBase.slice().sort(() => Math.random() - 0.5).slice(0, 3);
        let   picked   = 0;

        pool.forEach(itemId => {
            const def = ITEM_DEFS[itemId];
            if (!def) return;
            const row = document.createElement('div');
            row.style.cssText = [
                'display:flex', 'align-items:center', 'gap:12px',
                'background:rgba(20,20,10,0.95)',
                'border:1px solid #3a3010',
                'border-radius:2px', 'padding:8px 12px',
                'cursor:pointer', 'transition:border-color 0.12s,background 0.12s;',
            ].join(';');
            row.addEventListener('mouseenter', () => { row.style.borderColor='#ffe066'; row.style.background='rgba(30,24,0,0.97)'; });
            row.addEventListener('mouseleave', () => { row.style.borderColor='#3a3010'; row.style.background='rgba(20,20,10,0.95)'; });
            row.addEventListener('click', () => {
                if (picked >= count) return;
                picked++;
                rs.addItem(itemId);
                window.refreshItemsContainer?.();
                row.style.borderColor = '#ffe066';
                row.style.background  = 'rgba(40,32,0,0.99)';
                row.style.cursor      = 'default';
                row.style.pointerEvents = 'none';
                row.insertAdjacentHTML('beforeend', `<span style="margin-left:auto;font-size:12px;color:#ffe066;">✓</span>`);
                if (picked >= count) {
                    this._updateHeaderInfo();
                    this._renderMap();
                    this._renderRightPanel(null);
                }
            });
            row.insertAdjacentHTML('beforeend', `
                <span style="font-size:28px;line-height:1;">${def.icon}</span>
                <div>
                    <div style="font-family:'VT323',monospace;font-size:16px;color:#c4c8d0;">${def.name}</div>
                    <div style="font-size:9px;color:${MUTED};line-height:1.5;">${def.description}</div>
                </div>
                <span style="margin-left:auto;font-size:9px;color:${GOLD};font-weight:700;">FREE</span>
            `);
            container.appendChild(row);
        });
    }

    _showInlineHalfPriceBuy(message, sourceNode) {
        const rp = this._rightPanel;
        if (!rp) return;
        rp.innerHTML = '';

        const container = document.createElement('div');
        container.style.cssText = 'flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;';
        rp.appendChild(container);

        const rs    = window.overworldRunState;
        const coins = rs.coins;
        container.insertAdjacentHTML('beforeend', `
            <div style="font-family:'VT323',monospace;font-size:20px;color:#aa9922;letter-spacing:2px;">MERCHANT</div>
            <div style="font-size:10px;color:#bbb;">${message}</div>
            <div style="font-size:10px;color:${GOLD};">🪙 ${coins} coins available</div>
            <div style="width:100%;height:1px;background:#1e2228;"></div>
        `);

        const pool = rs.unlockedItems?.() ?? [];
        const items = pool.slice().sort(() => Math.random() - 0.5).slice(0, 4);

        items.forEach(itemId => {
            const def   = ITEM_DEFS[itemId];
            if (!def) return;
            const price = Math.max(1, Math.floor(def.cost / 2));
            const canAfford = rs.coins >= price;

            const row = document.createElement('div');
            row.style.cssText = [
                'display:flex', 'align-items:center', 'gap:12px',
                'background:rgba(12,16,10,0.98)',
                'border:1px solid #2a3a22',
                'border-radius:2px', 'padding:8px 12px',
                canAfford ? 'cursor:pointer;transition:border-color 0.12s,background 0.12s;' : 'opacity:0.5;',
            ].join(';');
            if (canAfford) {
                row.addEventListener('mouseenter', () => { row.style.borderColor='#44aa66'; row.style.background='rgba(16,24,14,0.98)'; });
                row.addEventListener('mouseleave', () => { row.style.borderColor='#2a3a22'; row.style.background='rgba(12,16,10,0.98)'; });
                row.addEventListener('click', () => {
                    if (!rs.spendCoins(price)) return;
                    rs.addItem(itemId);
                    window.refreshItemsContainer?.();
                    this._updateHeaderInfo();
                    this._showFeedback(`Bought ${def.name} for ${price} coins.`, '#44aa66');
                    this._renderRightPanel(null);
                });
            }
            row.insertAdjacentHTML('beforeend', `
                <span style="font-size:28px;line-height:1;">${def.icon}</span>
                <div style="flex:1;min-width:0;">
                    <div style="font-family:'VT323',monospace;font-size:16px;color:#c4c8d0;">${def.name}</div>
                    <div style="font-size:9px;color:${MUTED};line-height:1.4;">${def.description}</div>
                </div>
                <div style="font-size:11px;color:${GOLD};white-space:nowrap;">🪙 ${price}</div>
            `);
            container.appendChild(row);
        });
    }

    // ── Feedback toast ────────────────────────────────────────────────────────

    _showFeedback(text, color = '#55aa88') {
        const existing = document.getElementById('ow-feedback');
        if (existing) existing.remove();

        const toast = document.createElement('div');
        toast.id = 'ow-feedback';
        toast.style.cssText = [
            'position:absolute', 'bottom:60px', 'left:50%',
            'transform:translateX(-50%)',
            `background:#0d0f14`,
            `border:1px solid ${color}`,
            'border-radius:2px',
            'padding:10px 22px',
            `font-family:${FONT}`,
            'font-size:11px',
            `color:${color}`,
            'z-index:23000',
            'pointer-events:none',
            'white-space:pre-line',
            'text-align:center',
            'opacity:1',
            'transition:opacity 0.4s',
        ].join(';');
        toast.textContent = text;

        const leftPanel = this._el?.firstElementChild;
        if (leftPanel) leftPanel.appendChild(toast);

        setTimeout(() => { toast.style.opacity = '0'; }, 2200);
        setTimeout(() => { toast.remove(); }, 2700);
    }

    // ── Roster mini cards ──────────────────────────────────────────────────────

    _makeMiniRosterCard(fighter) {
        const card = document.createElement('div');
        card.style.cssText = [
            'display:flex', 'align-items:center', 'gap:8px',
            'background:rgba(14,18,28,0.9)',
            'border:1px solid #1e2a40',
            'border-radius:2px', 'padding:4px 8px',
            'box-sizing:border-box',
        ].join(';');

        // Face
        const face = document.createElement('canvas');
        face.width = 26; face.height = 26;
        face.style.cssText = 'border-radius:2px;width:26px;height:26px;image-rendering:pixelated;background:#111;';
        if (fighter.faceCanvas) face.getContext('2d').drawImage(fighter.faceCanvas, 0, 0, 26, 26);
        card.appendChild(face);

        // Name + HP
        const info = document.createElement('div');
        info.style.cssText = 'display:flex;flex-direction:column;gap:1px;flex:1;min-width:0;';
        const nameEl = document.createElement('div');
        nameEl.style.cssText = 'font-size:9px;color:#c4c8d0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        nameEl.textContent = fighter.name;
        const hpBar = document.createElement('div');
        hpBar.style.cssText = 'display:flex;gap:1px;';
        const maxSeg = Math.min(10, fighter.stats.maxHp);
        const curSeg = Math.max(0, Math.min(maxSeg, Math.round(fighter.stats.hp)));
        for (let i = 0; i < maxSeg; i++) {
            const seg = document.createElement('div');
            seg.style.cssText = `width:5px;height:4px;border-radius:1px;background:${i < curSeg ? 'rgba(255,60,60,0.8)' : 'rgba(20,24,32,0.9)'};`;
            hpBar.appendChild(seg);
        }
        info.appendChild(nameEl);
        info.appendChild(hpBar);
        card.appendChild(info);

        // Items (up to 2)
        const items = (fighter.items ?? []).slice(0, 2);
        const itemRow = document.createElement('div');
        itemRow.style.cssText = 'display:flex;gap:2px;';
        items.forEach(id => {
            const def = ITEM_DEFS[id];
            if (!def) return;
            const s = document.createElement('div');
            s.style.cssText = 'width:18px;height:18px;background:rgba(16,18,24,0.95);border:1px solid #2a2a40;border-radius:2px;display:flex;align-items:center;justify-content:center;font-size:11px;';
            s.textContent = def.icon;
            itemRow.appendChild(s);
        });
        card.appendChild(itemRow);

        return card;
    }

    // ── Action button helper ──────────────────────────────────────────────────

    _makeActionButton(label, color, onClick) {
        const btn = document.createElement('div');
        const [r, g, b] = hexToRgb(color);
        btn.style.cssText = [
            `background:rgba(${r},${g},${b},0.12)`,
            `border:1px solid ${color}`,
            'border-radius:2px',
            'padding:11px 0',
            'text-align:center',
            `font-family:'VT323',monospace`,
            'font-size:22px',
            `color:${color}`,
            'letter-spacing:2px',
            'cursor:pointer',
            'margin-top:4px',
            'transition:background 0.12s',
        ].join(';');
        btn.addEventListener('mouseenter', () => { btn.style.background = `rgba(${r},${g},${b},0.25)`; });
        btn.addEventListener('mouseleave', () => { btn.style.background = `rgba(${r},${g},${b},0.12)`; });
        btn.addEventListener('click', onClick);
        btn.textContent = label;
        return btn;
    }
}

// ── Utility ───────────────────────────────────────────────────────────────────

function hexToRgb(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const overworldScreen = new OverworldScreen();
window.overworldScreen = overworldScreen;
