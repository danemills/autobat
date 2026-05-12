/**
 * OverworldMapGenerator
 * Generates a procedural free-form 2D node graph for the Overworld Campaign.
 *
 * Layout rules:
 * - START and BOSS placed at randomly-selected opposite anchor points
 *   (4 corners + 4 edge midpoints, 4 opposite pairs).
 * - ~20 regular nodes scattered in a jittered 5×4 grid between them.
 * - Node difficulty scales by "progress score" (0–1 projection along START→BOSS axis).
 * - Forward-directed edges only; max 3 out-edges per node.
 * - BFS connectivity pass ensures every node is reachable from START.
 * - Enemy teams + terrain snapshots baked at generation time for instant previews.
 */

import Fighter from '../entities/Fighter.js';
import { generateTeam } from './TeamGenerator.js';
import { getRandomEvent } from './OverworldEventResolver.js';
import {
    OVERWORLD_BASE_BUDGET,
    OVERWORLD_BUDGET_RANGE,
    OVERWORLD_ELITE_MULTIPLIER,
    OVERWORLD_BOSS_MULTIPLIER,
    OVERWORLD_MAX_FORWARD_EDGES,
    ITEM_UNLOCK_ROUNDS,
} from '../config/gameConfig.js';

// ── Anchor definitions ────────────────────────────────────────────────────────
// Normalised [nx, ny] coordinates (0–1).
const ANCHORS = [
    [0,   0  ], // 0 top-left
    [1,   0  ], // 1 top-right
    [0,   1  ], // 2 bottom-left
    [1,   1  ], // 3 bottom-right
    [0.5, 0  ], // 4 top-mid
    [0.5, 1  ], // 5 bottom-mid
    [0,   0.5], // 6 left-mid
    [1,   0.5], // 7 right-mid
];

// Each pair: [startIdx, bossIdx] — always placed at opposite ends.
const OPPOSITE_PAIRS = [[0, 3], [1, 2], [4, 5], [6, 7]];

// ── Type weight tables by progress zone ──────────────────────────────────────
// No shops in the early zone — the player has no coins yet.
const WEIGHTS_NEAR = { battle: 7, event: 1 };
const WEIGHTS_MID  = { battle: 3, elite: 2, shop: 3, event: 1 };
const WEIGHTS_FAR  = { battle: 2, elite: 3, shop: 1 };

// ── Helpers ───────────────────────────────────────────────────────────────────

function weightedRandom(table) {
    const total = Object.values(table).reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (const [type, w] of Object.entries(table)) {
        r -= w;
        if (r <= 0) return type;
    }
    return Object.keys(table)[0];
}

function dist(a, b) {
    return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

/**
 * Scalar progress of pos along the start→boss axis (0 at start, 1 at boss).
 * Values outside [0,1] are possible for nodes off-axis and are clamped later.
 */
function progressScore(pos, start, bossDir, bossDirLenSq) {
    const dx = pos.x - start.x;
    const dy = pos.y - start.y;
    return (dx * bossDir.x + dy * bossDir.y) / bossDirLenSq;
}

/** Items available at round≤2 for pre-populating caches. */
function earlyItemPool() {
    return Object.entries(ITEM_UNLOCK_ROUNDS)
        .filter(([, r]) => r <= 2)
        .map(([id]) => id);
}

function pickCacheItems(count = 3) {
    const rs = window.runState;
    const pool = rs?.unlockedItems?.() ?? earlyItemPool();
    return pool.slice().sort(() => Math.random() - 0.5).slice(0, count);
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Generate an overworld map.
 * @param {number} canvasW  Pixel width of the map canvas.
 * @param {number} canvasH  Pixel height of the map canvas.
 * @returns {{ nodes, edges, startId, bossId }}
 */
export function generateMap(canvasW, canvasH) {
    const MARGIN = 70; // pixel padding from canvas edge for start/boss anchors

    // ── 1. Pick random START / BOSS anchor pair ───────────────────────────────
    const pairIdx          = Math.floor(Math.random() * OPPOSITE_PAIRS.length);
    const pair             = OPPOSITE_PAIRS[pairIdx];
    const [sAnchor, bAnchor] = Math.random() < 0.5 ? pair : [pair[1], pair[0]];

    const toPixel = ([nx, ny]) => ({
        x: MARGIN + nx * (canvasW - MARGIN * 2),
        y: MARGIN + ny * (canvasH - MARGIN * 2),
    });

    const startPos = toPixel(ANCHORS[sAnchor]);
    const bossPos  = toPixel(ANCHORS[bAnchor]);
    const bossDir  = { x: bossPos.x - startPos.x, y: bossPos.y - startPos.y };
    const bossDirLenSq = bossDir.x ** 2 + bossDir.y ** 2;

    // ── 2. Scatter mid-nodes in a jittered 5×4 grid ───────────────────────────
    const COLS  = 5;
    const ROWS  = 4;
    const cellW = (canvasW - MARGIN * 2) / COLS;
    const cellH = (canvasH - MARGIN * 2) / ROWS;

    let idN = 1;
    const midNodes = [];

    for (let col = 0; col < COLS; col++) {
        for (let row = 0; row < ROWS; row++) {
            const cx = MARGIN + col * cellW + cellW * 0.5;
            const cy = MARGIN + row * cellH + cellH * 0.5;
            const jx = (Math.random() - 0.5) * 2 * cellW * 0.28;
            const jy = (Math.random() - 0.5) * 2 * cellH * 0.28;
            const x  = Math.max(MARGIN + 10, Math.min(canvasW - MARGIN - 10, cx + jx));
            const y  = Math.max(MARGIN + 10, Math.min(canvasH - MARGIN - 10, cy + jy));
            const pos = { x, y };

            // Discard cells too close to START or BOSS anchors
            if (dist(pos, startPos) < 90 || dist(pos, bossPos) < 90) continue;

            const prog = Math.max(0.02, Math.min(0.98, progressScore(pos, startPos, bossDir, bossDirLenSq)));

            midNodes.push({
                id:            `n${idN++}`,
                x, y,
                progress:      prog,
                type:          null,
                enemyFighters: null,
                terrain:       null,
                budget:        0,
                items:         [],
                eventId:       null,
                label:         '',
            });
        }
    }

    // ── 3. Assign node types by progress zone ────────────────────────────────
    for (const node of midNodes) {
        const p = node.progress;
        node.type = weightedRandom(
            p < 0.35 ? WEIGHTS_NEAR :
            p < 0.65 ? WEIGHTS_MID  :
                       WEIGHTS_FAR
        );
    }

    // ── 4. Enforce minimum guaranteed types ──────────────────────────────────
    const MINIMUMS = { shop: 2, event: 1 };
    const counts   = {};
    for (const n of midNodes) counts[n.type] = (counts[n.type] ?? 0) + 1;

    for (const [type, minCount] of Object.entries(MINIMUMS)) {
        let needed = minCount - (counts[type] ?? 0);
        if (needed <= 0) continue;

        // Convert the most-appropriately-placed battle/elite nodes.
        // Shops are forced into mid-late progress so they're useful (player has coins).
        const IDEAL_PROGRESS = { shop: 0.55, event: 0.45 };
        const ideal      = IDEAL_PROGRESS[type] ?? 0.4;
        const candidates = midNodes
            .filter(n => n.type === 'battle' || n.type === 'elite')
            .sort((a, b) => Math.abs(a.progress - ideal) - Math.abs(b.progress - ideal));

        for (let i = 0; i < needed && i < candidates.length; i++) {
            const n = candidates[i];
            counts[n.type] = (counts[n.type] ?? 1) - 1;
            n.type = type;
            counts[type]   = (counts[type] ?? 0) + 1;
        }
    }

    // ── 5. Build START and BOSS nodes ─────────────────────────────────────────
    const startNode = {
        id: 'start', x: startPos.x, y: startPos.y, progress: 0,
        type: 'start', enemyFighters: null, terrain: null, budget: 0,
        items: [], eventId: null, label: 'START',
    };
    const bossNode = {
        id: 'boss', x: bossPos.x, y: bossPos.y, progress: 1,
        type: 'boss', enemyFighters: null, terrain: null, budget: 0,
        items: [], eventId: null, label: 'BOSS',
    };
    const allNodes = [startNode, ...midNodes, bossNode];

    // ── 6. Assign event IDs and item caches ──────────────────────────────────
    const usedEventIds = [];
    for (const n of midNodes) {
        if (n.type === 'event') {
            const ev   = getRandomEvent(usedEventIds);
            n.eventId  = ev.id;
            n.label    = ev.title;
            usedEventIds.push(ev.id);
        } else if (n.type === 'itemCache') {
            n.items = pickCacheItems(3);
            n.label = 'Item Cache';
        } else if (n.type === 'rest') {
            n.label = 'Rest Site';
        } else if (n.type === 'shop') {
            n.label = 'Shop';
        } else if (n.type === 'battle') {
            n.label = 'Battle';
        } else if (n.type === 'elite') {
            n.label = 'Elite';
        }
    }

    // ── 7. Generate forward-directed edges ───────────────────────────────────
    const edges    = [];
    const outEdges = {};   // id → Set<id>
    const inEdges  = {};   // id → Set<id>
    for (const n of allNodes) { outEdges[n.id] = new Set(); inEdges[n.id] = new Set(); }

    const sortedByProg = [...allNodes].sort((a, b) => a.progress - b.progress);

    for (const node of sortedByProg) {
        if (node.type === 'boss') continue;
        if (outEdges[node.id].size >= OVERWORLD_MAX_FORWARD_EDGES) continue;

        // Candidates: higher progress, not already connected, incoming cap not exceeded
        const candidates = sortedByProg
            .filter(other =>
                other.id !== node.id &&
                other.progress > node.progress + 0.02 &&
                !outEdges[node.id].has(other.id) &&
                inEdges[other.id].size < OVERWORLD_MAX_FORWARD_EDGES * 2
            )
            .sort((a, b) => dist(node, a) - dist(node, b));

        const take = Math.min(
            2 + (Math.random() < 0.4 ? 1 : 0),
            candidates.length,
            OVERWORLD_MAX_FORWARD_EDGES - outEdges[node.id].size
        );
        for (let i = 0; i < take; i++) {
            const tgt = candidates[i];
            if (!tgt) break;
            outEdges[node.id].add(tgt.id);
            inEdges[tgt.id].add(node.id);
            edges.push({ from: node.id, to: tgt.id });
        }
    }

    // ── 8. BFS connectivity repair ────────────────────────────────────────────
    const reachable = new Set(['start']);
    const bfsQueue  = ['start'];
    while (bfsQueue.length) {
        const cur = bfsQueue.shift();
        for (const nbr of outEdges[cur]) {
            if (!reachable.has(nbr)) { reachable.add(nbr); bfsQueue.push(nbr); }
        }
    }

    for (const node of allNodes) {
        if (reachable.has(node.id)) continue;
        // Connect from the nearest already-reachable node with lower progress
        const donors = allNodes
            .filter(n => reachable.has(n.id) && n.progress < node.progress)
            .sort((a, b) => dist(node, a) - dist(node, b));
        const donor = donors[0];
        if (!donor) continue;
        outEdges[donor.id].add(node.id);
        inEdges[node.id].add(donor.id);
        edges.push({ from: donor.id, to: node.id });
        // BFS forward from newly-connected node
        const q2 = [node.id];
        while (q2.length) {
            const cur = q2.shift();
            if (reachable.has(cur)) continue;
            reachable.add(cur);
            for (const nbr of (outEdges[cur] ?? new Set())) q2.push(nbr);
        }
    }

    // ── 9. Ensure boss is reachable; connect terminal nodes ──────────────────
    if (!reachable.has('boss')) {
        const best = allNodes
            .filter(n => n.id !== 'boss' && reachable.has(n.id))
            .sort((a, b) => b.progress - a.progress)[0];
        if (best) {
            outEdges[best.id].add('boss');
            inEdges['boss'].add(best.id);
            edges.push({ from: best.id, to: 'boss' });
        }
    }

    // Nodes with progress > 0.7 and no outgoing edges → connect directly to boss
    for (const n of allNodes) {
        if (n.id === 'boss' || n.id === 'start') continue;
        if (n.progress > 0.7 && outEdges[n.id].size === 0) {
            outEdges[n.id].add('boss');
            inEdges['boss'].add(n.id);
            edges.push({ from: n.id, to: 'boss' });
        }
    }

    // ── 9.5. Prevent all-shop forward options ────────────────────────────────
    // If every non-boss successor of a node is a shop, convert the earliest one
    // to a battle so the player always has a non-shop option available.
    for (const node of allNodes) {
        if (node.type === 'boss' || node.type === 'start') continue;
        const sucIds = Array.from(outEdges[node.id]);
        if (sucIds.length < 2) continue;
        const nonBoss = sucIds
            .map(id => allNodes.find(n => n.id === id))
            .filter(n => n && n.type !== 'boss' && n.type !== 'start');
        if (nonBoss.length >= 2 && nonBoss.every(n => n.type === 'shop')) {
            nonBoss.sort((a, b) => a.progress - b.progress);
            nonBoss[0].type  = 'battle';
            nonBoss[0].label = 'Battle';
        }
    }

    // ── 10. Pre-generate enemies for fight nodes ──────────────────────────────
    const scene   = window.game?.scene?.getScene('BattleScene');
    let   seedOff = 0;

    for (const node of allNodes) {
        if (!['battle', 'elite', 'boss'].includes(node.type)) continue;

        const multiplier =
            node.type === 'boss'  ? OVERWORLD_BOSS_MULTIPLIER  :
            node.type === 'elite' ? OVERWORLD_ELITE_MULTIPLIER : 1.0;
        node.budget = Math.round(
            (OVERWORLD_BASE_BUDGET + node.progress * OVERWORLD_BUDGET_RANGE) * multiplier
        );

        const raw      = generateTeam('enemy', node.budget, 300 + idN * 7 + seedOff++);
        const fighters = raw.fighters.map(data => {
            const f = new Fighter(data.id, 'enemy', data.x, data.y);
            data.items.forEach(id => f.addItem(id));
            return f;
        });

        const terrain = scene ? scene.generateTerrainSnapshot(fighters.length) : null;

        if (terrain?.spawnZones?.enemy) {
            const allPos   = Array.from(terrain.spawnZones.enemy).map(k => {
                const [x, y] = k.split(',').map(Number);
                return { x, y };
            });
            const remaining = allPos.slice();
            const spread    = [];
            for (let k = 0; k < fighters.length && remaining.length > 0; k++) {
                let pick;
                if (spread.length === 0) {
                    pick = remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0];
                } else {
                    let bestIdx = 0, bestDist = -1;
                    for (let j = 0; j < remaining.length; j++) {
                        const minD = Math.min(
                            ...spread.map(p => Math.abs(p.x - remaining[j].x) + Math.abs(p.y - remaining[j].y))
                        );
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

        node.enemyFighters = fighters;
        node.terrain       = terrain;
    }

    return { nodes: allNodes, edges, startId: 'start', bossId: 'boss' };
}
