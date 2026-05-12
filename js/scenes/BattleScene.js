/**
 * BattleScene - Main game scene for the autobattler
 * Handles grid rendering, fighter management, and battle logic
 */

import Fighter from '../entities/Fighter.js';
import { computeAction, selectBestTarget, logAttack, clearAttackLog } from '../systems/AISystem.js';
import { resolveAttack, applyDamage, checkBattleEnd, getAttackType, resolveKnockback } from '../systems/CombatSystem.js';
import { generateBothTeams, generateTeam, generateFighterStats } from '../systems/TeamGenerator.js';
import { toIsometric, fromIsometric, getEnemiesInRange } from '../utils/geometry.js';
import { 
    GRID_SIZE, 
    CELL_SIZE, 
    CAMERA_ZOOM, 
    CELL_SIZE_SCALE,
    FIGHTER_COST,
    STARTING_POINTS,
    ENEMY_BUDGET,
    PLAYER_STARTING_SHIELD,
    COLORS,
    FIGHTER_FACE_SIZE_MULTIPLIER,
    HAND_RADIUS_MULTIPLIER,
    HAND_OFFSET_MULTIPLIER,
    HAND_Y_OFFSET_MULTIPLIER,
    ELITE_BUDGET_BONUS,
    BOSS_BUDGET_BONUS,
    TERRAIN_TYPES
} from '../config/gameConfig.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';
import EffectsManager from './EffectsManager.js';
import { PlacementManager } from '../systems/PlacementManager.js';
import { drawGrid, highlightHoveredTile } from './GridRenderer.js';
import { drawPlacedPlayers, setupDragAndDrop, addPlacedPlayerContainer } from './PlacementRenderer.js';
import { ExitPortalManager } from './ExitPortalManager.js';

/**
 * Compute hole-cluster parameters based on expected fighters per side.
 * More fighters → fewer/smaller holes → more playable space.
 */
function getHoleParams(perSide) {
    const p = Math.max(2, Math.min(9, perSide));
    // More clusters and larger sizes → irregular interior voids that give maps distinct shapes
    const maxClusters = Math.max(2, Math.round(4 - p * 0.25));
    const minClusters = 1;
    const maxCluster  = Math.max(3, Math.round(5 - p * 0.25));
    const minCluster  = Math.max(1, maxCluster - 1);
    return { minClusters, maxClusters, minCluster, maxCluster };
}

/**
 * BFS flood-fill from a seed tile, skipping hole tiles, collecting exactly ZONE_SIZE
 * non-hole tiles. Returns { player, enemy } each as a Set of 'x,y' strings.
 *
 * Four possible layout types, each equally likely:
 *   1. Diagonal corners: TL+BR
 *   2. Diagonal corners: TR+BL
 *   3. Center of opposite sides: left-mid + right-mid
 *   4. Center of opposite sides: top-mid + bottom-mid
 */

/**
 * Remove floor tiles that lie outside the tactical ellipse between the two spawn zones.
 * For each floor tile, compute its BFS distance to the nearest player-zone tile (dp)
 * and nearest enemy-zone tile (de). A tile is kept only if:
 *   dp + de  <=  shortest_path_between_zones + slack
 * Tiles in distant corners or off to the side fail this test and become holes.
 * Mutates holeTiles in-place.
 */
function trimFringeTiles(holeTiles, wallTiles, spawnZones, gridSize, slack = 4) {
    const DIRS = [[0,1],[0,-1],[1,0],[-1,0]];
    const isBlocked = (x, y) =>
        x < 0 || y < 0 || x >= gridSize || y >= gridSize ||
        holeTiles.has(`${x},${y}`) || wallTiles.has(`${x},${y}`);

    // BFS from a set of seed tiles; returns a Map<"x,y", distance>
    function bfsDistances(seeds) {
        const dist = new Map();
        const queue = [];
        for (const key of seeds) {
            const [x, y] = key.split(',').map(Number);
            if (!isBlocked(x, y)) { dist.set(key, 0); queue.push({ x, y, d: 0 }); }
        }
        let head = 0;
        while (head < queue.length) {
            const { x, y, d } = queue[head++];
            for (const [dx, dy] of DIRS) {
                const nx = x + dx, ny = y + dy;
                const nk = `${nx},${ny}`;
                if (!isBlocked(nx, ny) && !dist.has(nk)) {
                    dist.set(nk, d + 1);
                    queue.push({ x: nx, y: ny, d: d + 1 });
                }
            }
        }
        return dist;
    }

    const dp = bfsDistances(spawnZones.player);
    const de = bfsDistances(spawnZones.enemy);

    // Shortest path between the two zones = min(dp[t] + de[t]) over all reachable tiles
    let minSum = Infinity;
    for (const [key, dPlayer] of dp) {
        const dEnemy = de.get(key);
        if (dEnemy !== undefined) minSum = Math.min(minSum, dPlayer + dEnemy);
    }
    if (minSum === Infinity) return; // zones unreachable from each other — skip

    const threshold = minSum + slack;

    // Any floor tile whose combined distance exceeds the threshold becomes a hole.
    // Spawn zone tiles are always protected so fighters always have space to stand.
    const pZone = spawnZones.player ?? new Set();
    const eZone = spawnZones.enemy  ?? new Set();
    let trimmed = 0;
    for (let x = 0; x < gridSize; x++) {
        for (let y = 0; y < gridSize; y++) {
            const key = `${x},${y}`;
            if (isBlocked(x, y)) continue;
            if (pZone.has(key) || eZone.has(key)) continue; // never holify spawn zones
            const dPlayer = dp.get(key) ?? Infinity;
            const dEnemy  = de.get(key) ?? Infinity;
            if (dPlayer + dEnemy > threshold) {
                holeTiles.add(key);
                trimmed++;
            }
        }
    }
    if (trimmed > 0) console.log(`[trimFringeTiles] Removed ${trimmed} fringe tiles (threshold=${threshold})`);

    // Re-run connectivity repair: trimming may have created new isolated islands.
    // BFS-tunnel through the newly-created holes to reconnect any orphaned floor tiles.
    let safety = 0;
    while (safety++ < 200) {
        // Find all connected components of remaining floor (holes+walls = impassable)
        const visited2 = new Set();
        const comps2 = [];
        for (let x = 0; x < gridSize; x++) {
            for (let y = 0; y < gridSize; y++) {
                const key = `${x},${y}`;
                if (isBlocked(x, y) || visited2.has(key)) continue;
                const comp = new Set();
                const q = [{ x, y }];
                comp.add(key); visited2.add(key);
                while (q.length > 0) {
                    const { x: cx, y: cy } = q.shift();
                    for (const [dx, dy] of DIRS) {
                        const nx = cx + dx, ny = cy + dy;
                        if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
                        const nk = `${nx},${ny}`;
                        if (isBlocked(nx, ny) || visited2.has(nk)) continue;
                        visited2.add(nk); comp.add(nk); q.push({ x: nx, y: ny });
                    }
                }
                comps2.push(comp);
            }
        }
        if (comps2.length <= 1) break;

        // Connect the smallest isolated component to the largest by clearing holes
        comps2.sort((a, b) => b.size - a.size);
        const main2 = comps2[0];
        const isolated2 = comps2[comps2.length - 1];

        const parent2 = new Map();
        const vis2 = new Set(isolated2);
        const q2 = [...isolated2].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; });
        let found2 = null;
        // Walk through holes (but not walls) to find a corridor to the main component
        const wallOnly = (x, y) =>
            x < 0 || y < 0 || x >= gridSize || y >= gridSize ||
            wallTiles.has(`${x},${y}`);
        outer2: while (q2.length > 0) {
            const { x, y } = q2.shift();
            for (const [dx, dy] of DIRS) {
                const nx = x + dx, ny = y + dy;
                if (wallOnly(nx, ny)) continue;
                const nk = `${nx},${ny}`;
                if (vis2.has(nk)) continue;
                vis2.add(nk);
                parent2.set(nk, `${x},${y}`);
                if (main2.has(nk)) { found2 = nk; break outer2; }
                q2.push({ x: nx, y: ny });
            }
        }
        if (!found2) break;
        let cur2 = found2;
        while (parent2.has(cur2)) {
            cur2 = parent2.get(cur2);
            if (holeTiles.has(cur2)) { holeTiles.delete(cur2); trimmed--; }
        }
    }
}

/**
 * Returns dynamic grid and spawn-zone sizes based on fighters per side.
 * grid: 7 for 2 fighters, scaling up to 11 at 6+ fighters.
 * zone: 3 minimum, scaling as teamSize+2 up to 9.
 */
function computeSizes(teamSize) {
    const t = Math.max(1, teamSize);
    // Base grid is tied to team count so small teams never fight in huge open arenas.
    // A ±1 random variance means the same team size still produces visibly different maps.
    const baseGrid = Math.min(10, Math.max(7, 4 + t)); // 3f→7, 4f→8, 5f→9, 6f→10
    const gridSize = Math.min(10, Math.max(7, baseGrid + Math.floor(Math.random() * 3) - 1));
    const zoneSize = Math.min(12, Math.max(5, t + 5));
    return { gridSize, zoneSize };
}

/**
 * Final connectivity guarantee: BFS from spawn zones treating holes+walls as blockers.
 * Any unreachable floor tile is an island; punch a corridor through walls (never holes)
 * from that island to the reachable region, removing the wall tiles on the corridor.
 * Repeat until all floor is fully connected.
 */
function _ensureFullConnectivity(gridSize, holeTiles, wallTiles, spawnZones) {
    const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];
    let passes = 0;
    while (passes++ < 50) {
        // BFS seed: all spawn zone floor tiles (plus any floor tile as fallback)
        const reachable = new Set();
        const queue = [];
        for (const side of ['player', 'enemy']) {
            for (const k of (spawnZones?.[side] ?? [])) {
                if (!holeTiles.has(k) && !wallTiles.has(k) && !reachable.has(k)) {
                    reachable.add(k);
                    const [x, y] = k.split(',').map(Number);
                    queue.push({ x, y });
                }
            }
        }
        if (reachable.size === 0) {
            outerSeed: for (let x = 0; x < gridSize; x++) {
                for (let y = 0; y < gridSize; y++) {
                    const k = `${x},${y}`;
                    if (!holeTiles.has(k) && !wallTiles.has(k)) {
                        reachable.add(k); queue.push({ x, y }); break outerSeed;
                    }
                }
            }
        }
        let head = 0;
        while (head < queue.length) {
            const { x, y } = queue[head++];
            for (const [dx, dy] of DIRS) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
                const nk = `${nx},${ny}`;
                if (reachable.has(nk) || holeTiles.has(nk) || wallTiles.has(nk)) continue;
                reachable.add(nk);
                queue.push({ x: nx, y: ny });
            }
        }
        // Collect unreachable floor tiles
        const unreachable = [];
        for (let x = 0; x < gridSize; x++) {
            for (let y = 0; y < gridSize; y++) {
                const k = `${x},${y}`;
                if (!holeTiles.has(k) && !wallTiles.has(k) && !reachable.has(k))
                    unreachable.push({ x, y, k });
            }
        }
        if (unreachable.length === 0) break;
        // BFS from unreachable tiles allowing traversal through walls (not holes)
        const vis = new Set(unreachable.map(t => t.k));
        const bq = unreachable.map(t => ({ x: t.x, y: t.y }));
        const parent = new Map();
        let found = null;
        outerBFS: while (bq.length > 0) {
            const { x, y } = bq.shift();
            for (const [dx, dy] of DIRS) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
                const nk = `${nx},${ny}`;
                if (vis.has(nk) || holeTiles.has(nk)) continue; // holes are true voids
                vis.add(nk);
                parent.set(nk, `${x},${y}`);
                if (reachable.has(nk)) { found = nk; break outerBFS; }
                bq.push({ x: nx, y: ny }); // can traverse wall tiles
            }
        }
        if (!found) break; // can't connect even through walls — leave as-is
        // Punch out any wall tiles on the corridor path
        let cur = found;
        while (parent.has(cur)) {
            cur = parent.get(cur);
            if (wallTiles.has(cur)) wallTiles.delete(cur);
        }
    }
}

function generateSpawnZones(gridSize, holeTiles, wallTiles = new Set(), zoneSize = 9) {
    const ZONE_SIZE = zoneSize;
    const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];
    const mid = Math.floor((gridSize - 1) / 2);

    function growZone(startX, startY) {
        const zone = new Set();
        const queue = [];
        const visited = new Set();
        const seed = `${startX},${startY}`;
        visited.add(seed);
        if (!holeTiles.has(seed) && !wallTiles.has(seed)) {
            zone.add(seed);
        }
        // Seed always enters the queue so BFS can expand from its neighbours
        queue.push([startX, startY]);
        while (queue.length > 0 && zone.size < ZONE_SIZE) {
            const [cx, cy] = queue.shift();
            for (const [dx, dy] of DIRS) {
                const nx = cx + dx, ny = cy + dy;
                if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
                const nk = `${nx},${ny}`;
                if (visited.has(nk)) continue;
                visited.add(nk);
                if (!holeTiles.has(nk) && !wallTiles.has(nk)) zone.add(nk);
                if (zone.size < ZONE_SIZE) queue.push([nx, ny]);
            }
        }
        return zone;
    }

    // Seed pairs for each layout type
    const q1 = Math.floor(gridSize * 0.25);
    const q3 = Math.floor(gridSize * 0.75);
    const layouts = [
        [{ x: 0,          y: 0          }, { x: gridSize-1, y: gridSize-1 }], // TL + BR
        [{ x: gridSize-1, y: 0          }, { x: 0,          y: gridSize-1 }], // TR + BL
        [{ x: 0,          y: mid        }, { x: gridSize-1, y: mid        }], // left-mid + right-mid
        [{ x: mid,        y: 0          }, { x: mid,        y: gridSize-1 }], // top-mid + bottom-mid
        [{ x: 0,          y: q1         }, { x: gridSize-1, y: q3         }], // left-high + right-low
        [{ x: q1,         y: 0          }, { x: q3,         y: gridSize-1 }], // top-left-quarter + bottom-right-quarter
        [{ x: 1,          y: 1          }, { x: gridSize-2, y: gridSize-2 }], // inner-TL + inner-BR
    ];

    const pair = layouts[Math.floor(Math.random() * layouts.length)];
    const flip = Math.random() < 0.5;
    return {
        player: growZone(flip ? pair[0].x : pair[1].x, flip ? pair[0].y : pair[1].y),
        enemy:  growZone(flip ? pair[1].x : pair[0].x, flip ? pair[1].y : pair[0].y),
    };
}

/**
 * Ensure both spawn zones have exactly targetSize non-hole non-wall tiles.
 * BFS-expands any zone that shrunk below targetSize after trimming/cleanup.
 * Optional excludeSets: { player: Set, enemy: Set } — tiles that the respective
 * zone must never claim while expanding (used to keep zones disjoint).
 */
function repairZones(spawnZones, holeTiles, wallTiles, targetSize, gridSize, excludeSets = {}) {
    const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];
    for (const side of ['player', 'enemy']) {
        const zone = spawnZones[side];
        const exclude = excludeSets[side] ?? null;
        if (zone.size >= targetSize) continue;
        const visited = new Set(zone);
        const queue = [...zone].map(k => { const [x, y] = k.split(',').map(Number); return {x, y}; });
        while (queue.length > 0 && zone.size < targetSize) {
            const {x, y} = queue.shift();
            for (const [dx, dy] of DIRS) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
                const nk = `${nx},${ny}`;
                if (visited.has(nk)) continue;
                visited.add(nk);
                if (!holeTiles.has(nk) && !wallTiles.has(nk) && (!exclude || !exclude.has(nk))) {
                    zone.add(nk);
                    queue.push({x: nx, y: ny});
                }
            }
        }
    }
}

export default class BattleScene extends Phaser.Scene {
    constructor() {
        super({ key: 'BattleScene' });
        this.gridSize = GRID_SIZE;
        this.cellSize = CELL_SIZE;
        this.fighterSprites = {};
        this.battleRunning = false;
        this.placementManager = null;
        this.hoveredGridPos = null;
    }
    
    preload() {
        // Load background image
        this.load.image('bg', 'assets/backgrounds/bg-lisboa.png');
    }
    
    create() {
                // Allow HTML roster to spawn a draggable Phaser player container
                window.spawnPhaserDragPlayer = (playerData) => {
                    const pointer = this.input.activePointer;
                    const x = pointer.worldX || this.cameras.main.centerX;
                    const y = pointer.worldY || this.cameras.main.centerY;
                    // Create a container for the player
                    const container = this.add.container(x, y);
                    container.setSize(60, 90);
                    container.setDepth(10000);
                    container.setInteractive(new Phaser.Geom.Rectangle(-30, -45, 60, 90), Phaser.Geom.Rectangle.Contains);
                    if (this.input.setDraggable) {
                        this.input.setDraggable(container, true);
                    } else if (container.input) {
                        container.input.draggable = true;
                    }
                    // Do NOT add face sprite here. Only add visuals in drawFighters and roster canvas.
                    // ...existing code...
                    // Drag events
                    container.on('drag', (pointer, dragX, dragY) => {
                        container.x = dragX;
                        container.y = dragY;
                    });
                    container.on('dragstart', () => {
                        container.setAlpha(0.5);
                    });
                    container.on('dragend', () => {
                        container.setAlpha(1);
                        // Optionally: Snap to grid or trigger placement logic here
                    });
                };
        console.log('[BattleScene] create() called');
        // DEBUG: Add a red square and make it draggable to test Phaser drag system
        // ...existing code...
        
        // Input listeners (debug logs removed for performance)
        
        // Restore normal scene logic below
        // No need to install Drag plugin; Phaser Input handles drag-and-drop natively
        // Log camera info
        console.log('[BattleScene] Camera info:', this.cameras.main);
        // Set up camera and background
        this.cameras.main.setBackgroundColor(0x080808);
        this.cameras.main.setZoom(CAMERA_ZOOM);
        this.cameras.main.setScroll(0, 0);
        this.cameras.main.roundPixels = true;
        console.log('[BattleScene] Camera configured');

        // Background image — fixed to screen (scrollFactor 0 renders in screen space, unaffected by zoom)
        if (this.textures.exists('bg')) {
            this._bgImage = this.add.image(683, 384, 'bg')
                .setDisplaySize(1366, 768)
                .setDepth(-1000)
                .setScrollFactor(0);
        }
        
        // Initialize effects manager
        this.effects = new EffectsManager(this);
        
        // Initialize placement manager
        this.placementManager = new PlacementManager(this);

        // Initialize exit portal manager (overworld mode: shows portals after victory)
        this.exitPortalManager = new ExitPortalManager(this);
        
        // Auto-enter placement mode (since battle hasn't started yet)
        this.placementManager.enterPlacementMode();
        console.log('[BattleScene] Auto-entered placement mode on scene create');
        
        // Auto-show roster panel at start (suppressed in roguelike mode — RunStartScreen handles entry)
        setTimeout(() => {
            if (window.runState?.isRunActive) return; // roguelike overlay takes over
            const rosterSlots = document.getElementById('roster-slots');
            const itemsContainer = document.getElementById('items-container');
            const placementBtn = document.getElementById('placementModeBtn');
            if (rosterSlots) {
                rosterSlots.style.display = 'flex';
            }
            if (itemsContainer) itemsContainer.style.display = 'block';
            if (placementBtn) {
                placementBtn.textContent = 'Hide Roster';
                placementBtn.style.background = 'rgba(255, 68, 68, 0.3)';
            }
        }, 100);
        
        // Draw the isometric grid
        if (this.gridGraphics) this.gridGraphics.destroy();
        this.gridGraphics = drawGrid(this);
        console.log('[BattleScene] Grid drawn');

        // Add a persistent debug rectangle as a property of the scene
        // ...existing code...
        
        // Initialize empty teams
        window.gameState = window.gameState || {
            phase: 'setup',
            availablePoints: STARTING_POINTS,
            playerTeam: [],
            enemyTeam: [],
            turnNumber: 0,
            nextFighterId: 1,
            battleSpeed: 300,
            terrainTiles: new Map()
        };

        // Dynamically size the grid and spawn zones to fit the expected team count
        {
            const rosterCards = document.querySelectorAll('#roster-slots .roster-player-card');
            const rosterCount = rosterCards.length > 0 ? rosterCards.length : 3;
            const _rs = window.runState;
            const _budget = _rs?.isRunActive ? (_rs.roundBudget ?? ENEMY_BUDGET) : ENEMY_BUDGET;
            const enemyEst = Math.max(1, Math.ceil(_budget / FIGHTER_COST));
            const teamSize = Math.max(rosterCount, enemyEst);
            const { gridSize: _gs, zoneSize: _zs } = computeSizes(teamSize);
            this.gridSize = _gs;
            this._zoneSize = _zs;
        }

        // Generate hole tiles for this level (random connected blobs across the full grid)
        // Must run after gameState is initialized so we only add holeTiles, not replace the whole object
        window.gameState.holeTiles = (function generateHoles(gridSize, holeParams) {
            const { minClusters, maxClusters, minCluster, maxCluster } = holeParams;
            const holes = new Set();
            const numClusters = minClusters + Math.floor(Math.random() * (maxClusters - minClusters + 1));
            for (let c = 0; c < numClusters; c++) {
                const startX = Math.floor(Math.random() * gridSize);
                const startY = Math.floor(Math.random() * gridSize);
                const clusterSize = minCluster + Math.floor(Math.random() * (maxCluster - minCluster + 1));
                const cluster = new Set();
                cluster.add(`${startX},${startY}`);
                const frontier = [{ x: startX, y: startY }];
                while (cluster.size < clusterSize && frontier.length > 0) {
                    const idx = Math.floor(Math.random() * frontier.length);
                    const { x, y } = frontier.splice(idx, 1)[0];
                    const dirs = [[0,1],[1,0],[0,-1],[-1,0]].sort(() => Math.random() - 0.5);
                    for (const [dx, dy] of dirs) {
                        const nx = x + dx, ny = y + dy;
                        if (nx < 0 || nx >= gridSize) continue; // any column, just stay in bounds
                        if (ny < 0 || ny >= gridSize) continue;
                        if (!cluster.has(`${nx},${ny}`)) {
                            cluster.add(`${nx},${ny}`);
                            frontier.push({ x: nx, y: ny });
                            if (cluster.size >= clusterSize) break;
                        }
                    }
                }
                cluster.forEach(k => holes.add(k));
            }
            return holes;
        })(this.gridSize, (() => {
            const rs = window.runState;
            const budget = rs?.isRunActive ? (rs.roundBudget ?? ENEMY_BUDGET) : ENEMY_BUDGET;
            return getHoleParams(Math.max(2, Math.ceil(budget / FIGHTER_COST)));
        })());

        // Ensure full connectivity — no non-hole tile should be unreachable from any other.
        // Finds all disconnected components, then BFS-tunnels through holes to connect each
        // isolated component to the largest one, removing the minimum number of holes.
        (function repairConnectivity(gridSize, holes) {
            const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];

            function getComponents() {
                const visited = new Set();
                const components = [];
                for (let x = 0; x < gridSize; x++) {
                    for (let y = 0; y < gridSize; y++) {
                        const key = `${x},${y}`;
                        if (holes.has(key) || visited.has(key)) continue;
                        const comp = new Set();
                        const q = [{ x, y }];
                        comp.add(key);
                        visited.add(key);
                        while (q.length > 0) {
                            const { x: cx, y: cy } = q.shift();
                            for (const [dx, dy] of DIRS) {
                                const nx = cx + dx, ny = cy + dy;
                                if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
                                const nk = `${nx},${ny}`;
                                if (holes.has(nk) || visited.has(nk)) continue;
                                visited.add(nk); comp.add(nk); q.push({ x: nx, y: ny });
                            }
                        }
                        components.push(comp);
                    }
                }
                return components;
            }

            let safety = 0;
            while (safety++ < 500) {
                const components = getComponents();
                if (components.length <= 1) break;

                // Largest component = main; connect smallest to it first
                components.sort((a, b) => b.size - a.size);
                const main = components[0];
                const isolated = components[components.length - 1];

                // Multi-source BFS from all isolated tiles, walking through holes,
                // until we reach any tile in the main component.
                const parent = new Map();
                const visited = new Set(isolated);
                const q = [...isolated].map(k => {
                    const [x, y] = k.split(',').map(Number); return { x, y };
                });

                let found = null;
                outer: while (q.length > 0) {
                    const { x, y } = q.shift();
                    for (const [dx, dy] of DIRS) {
                        const nx = x + dx, ny = y + dy;
                        if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
                        const nk = `${nx},${ny}`;
                        if (visited.has(nk)) continue;
                        visited.add(nk);
                        parent.set(nk, `${x},${y}`);
                        if (main.has(nk)) { found = nk; break outer; }
                        q.push({ x: nx, y: ny });
                    }
                }

                if (!found) break; // unreachable on a finite grid

                // Trace path from main back to isolated, removing holes along the corridor
                let cur = found;
                while (parent.has(cur)) {
                    cur = parent.get(cur);
                    if (holes.has(cur)) holes.delete(cur);
                }
            }
        })(this.gridSize, window.gameState.holeTiles);

        // Generate wall tiles (elevated blocks that block movement and ranged line-of-sight)
        window.gameState.wallTiles = (function generateWalls(gridSize, holes) {
            const walls = new Set();
            // Small grids: more clusters, larger, center-seeded → natural corridors/rooms
            const _sm = gridSize <= 8;
            const numClusters = _sm ? (3 + Math.floor(Math.random() * 3))
                                    : (2 + Math.floor(Math.random() * 3));
            for (let c = 0; c < numClusters; c++) {
                // Bias seeds to the centre region on small maps — walls form chokepoints
                const [_lo, _hi] = _sm ? [Math.floor(gridSize * 0.2), Math.floor(gridSize * 0.78)]
                                       : [1, gridSize - 1];
                const startX = _lo + Math.floor(Math.random() * Math.max(1, _hi - _lo));
                const startY = _lo + Math.floor(Math.random() * Math.max(1, _hi - _lo));
                const sk = `${startX},${startY}`;
                if (holes.has(sk) || walls.has(sk)) continue;
                const clusterSize = _sm ? (2 + Math.floor(Math.random() * 2))
                                        : (1 + Math.floor(Math.random() * 3));
                const cluster = new Set([sk]);
                const frontier = [{ x: startX, y: startY }];
                while (cluster.size < clusterSize && frontier.length > 0) {
                    const idx = Math.floor(Math.random() * frontier.length);
                    const { x, y } = frontier.splice(idx, 1)[0];
                    const dirs = [[0,1],[1,0],[0,-1],[-1,0]].sort(() => Math.random() - 0.5);
                    for (const [dx, dy] of dirs) {
                        const nx = x + dx, ny = y + dy;
                        if (nx < 1 || nx >= gridSize - 1) continue;
                        if (ny < 1 || ny >= gridSize - 1) continue;
                        const nk = `${nx},${ny}`;
                        if (cluster.has(nk) || holes.has(nk) || walls.has(nk)) continue;
                        cluster.add(nk);
                        frontier.push({ x: nx, y: ny });
                        if (cluster.size >= clusterSize) break;
                    }
                }
                cluster.forEach(k => walls.add(k));
            }

            // Repair connectivity: remove any wall that would disconnect the navigable floor.
            // Treat holes+walls as impassable; all non-hole, non-wall tiles must stay connected.
            const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];
            function floorComponents(w) {
                const visited = new Set();
                const comps = [];
                for (let x = 0; x < gridSize; x++) for (let y = 0; y < gridSize; y++) {
                    const k = `${x},${y}`;
                    if (holes.has(k) || w.has(k) || visited.has(k)) continue;
                    const comp = new Set();
                    const q = [{ x, y }];
                    comp.add(k); visited.add(k);
                    while (q.length) {
                        const { x: cx, y: cy } = q.shift();
                        for (const [dx, dy] of DIRS) {
                            const nx = cx+dx, ny = cy+dy;
                            if (nx<0||nx>=gridSize||ny<0||ny>=gridSize) continue;
                            const nk = `${nx},${ny}`;
                            if (holes.has(nk)||w.has(nk)||visited.has(nk)) continue;
                            visited.add(nk); comp.add(nk); q.push({x:nx,y:ny});
                        }
                    }
                    comps.push(comp);
                }
                return comps;
            }
            // Remove walls one-by-one (smallest cluster first) until map is fully connected
            const wallList = [...walls];
            for (const k of wallList) {
                if (floorComponents(walls).length > 1) {
                    walls.delete(k);
                } else break;
            }

            return walls;
        })(this.gridSize, window.gameState.holeTiles);

        // Generate random corner spawn zones (scaled to team size)
        window.gameState.spawnZones = generateSpawnZones(this.gridSize, window.gameState.holeTiles, window.gameState.wallTiles, this._zoneSize);
        // Trim tiles outside the tactical ellipse — smaller grids get tighter slack → compact arena
        { const _sr = this.gridSize <= 8 ? 4 : 7;
          window.gameState._mapSlack = 1 + Math.floor(Math.random() * _sr); }
        trimFringeTiles(window.gameState.holeTiles, window.gameState.wallTiles, window.gameState.spawnZones, this.gridSize, window.gameState._mapSlack);
        // Remove any spawn zone tiles that were holified during trimming
        for (const side of ['player', 'enemy']) {
            for (const k of [...window.gameState.spawnZones[side]]) {
                if (window.gameState.holeTiles.has(k)) window.gameState.spawnZones[side].delete(k);
            }
        }
        // Guarantee exactly zoneSize tiles in each zone
        repairZones(window.gameState.spawnZones, window.gameState.holeTiles, window.gameState.wallTiles, this._zoneSize, this.gridSize);
        // Ensure enemy zone never overlaps player spawn zone (blue tiles)
        for (const k of [...window.gameState.spawnZones.enemy]) {
            if (window.gameState.spawnZones.player.has(k)) window.gameState.spawnZones.enemy.delete(k);
        }
        // Re-expand enemy zone using player zone as exclusion so it can never reclaim blue tiles
        repairZones(window.gameState.spawnZones, window.gameState.holeTiles, window.gameState.wallTiles, this._zoneSize, this.gridSize,
            { enemy: window.gameState.spawnZones.player });
        // Remove wall tiles that became isolated islands (no adjacent floor tile) after trimming
        for (const k of [...window.gameState.wallTiles]) {
            const [wx, wy] = k.split(',').map(Number);
            const hasFloorNeighbor = [[0,1],[0,-1],[1,0],[-1,0]].some(([dx, dy]) => {
                const nx = wx + dx, ny = wy + dy;
                const nk = `${nx},${ny}`;
                return nx >= 0 && ny >= 0 && nx < this.gridSize && ny < this.gridSize
                    && !window.gameState.holeTiles.has(nk) && !window.gameState.wallTiles.has(nk);
            });
            if (!hasFloorNeighbor) window.gameState.wallTiles.delete(k);
        }
        // Final connectivity pass: if any floor tile is unreachable from the spawn zones
        // (due to walls surviving trimFringeTiles), punch the minimum corridor through walls.
        _ensureFullConnectivity(this.gridSize, window.gameState.holeTiles, window.gameState.wallTiles, window.gameState.spawnZones);
        // Redraw grid now that holes and zones are known
        if (this.gridGraphics) this.gridGraphics.destroy();
        this.gridGraphics = drawGrid(this);

        // Setup placed-player helpers (using PlacementRenderer implementations)
        this.drawPlacedPlayers = () => drawPlacedPlayers(this);
        this.addPlacedPlayerContainer = (playerIndex, x, y, data) => addPlacedPlayerContainer(this, playerIndex, x, y, data);
        
        // Add keyboard controls
        this.input.keyboard.on('keydown-SPACE', () => {
            this.toggleBattle();
        });

        // Tab: step one turn while paused (prevent default tab-focus behaviour)
        this.input.keyboard.on('keydown-TAB', (event) => {
            event.preventDefault();
            if (window.gameState?.phase === 'battle' && !this.battleRunning) {
                // Run exactly one turn without re-enabling the auto-loop
                this._stepTurn = true;
                this.battleRunning = true;
                this.runBattleTurn();
            }
        });
        
        this.input.keyboard.on('keydown-F', () => {
            this.toggleFullscreen();
        });
        
        // Setup UI button handlers
        this.setupUIHandlers();
        
        // Setup HTML drag-and-drop from roster to Phaser canvas
        this.setupDragAndDrop();
        
        // Update UI initially
        this.updateUI();
        
        // Expose ITEM_DEFS globally for static tooltip methods
        window._itemDefsRef = ITEM_DEFS;

        // Expose populateRosterFromFighters for roguelike screens
        window.populateRosterFromFighters = (fighters) => this.populateRosterFromFighters(fighters);

        // Track mouse position globally for tooltip positioning
        if (!BattleScene._mouseTracking) {
            BattleScene._mouseTracking = true;
            BattleScene._mousePos = { x: 0, y: 0 };
            window.addEventListener('mousemove', e => {
                BattleScene._mousePos = { x: e.clientX, y: e.clientY };
                BattleScene._positionFighterTooltip();
            });
        }

        // Pre-place the enemy team so the player can see what they're up against.
        // Skip in roguelike mode — BattleSelectScreen + prepareBattleRound handle setup there.
        setTimeout(() => {
            if (window.runState?.isRunActive) return;
            this.initEnemyTeam();
        }, 150);
    }
    
    update(time, delta) {
        // Update placement zone highlights if in placement mode
        if (this.placementManager && this.placementManager.isPlacementMode) {
            this.updatePlacementHighlights();
        } else if (this.placementHighlights) {
            // Clear highlights when not in placement mode
            this.placementHighlights.forEach(h => h.destroy());
            this.placementHighlights = [];
            
            // Clear hover highlight too
            if (this.hoverHighlight) {
                this.hoverHighlight.destroy();
                this.hoverHighlight = null;
            }
        }
    }
    
    /**
     * Update visual highlights for valid placement zones
     */
    updatePlacementHighlights() {
        // Only draw grid once during placement mode
        if (this.gridGraphics && this.placementManager && this.placementManager.isPlacementMode) {
            return;
        }
        // Remove previous grid graphics if any
        if (this.gridGraphics) {
            this.gridGraphics.destroy();
            this.gridGraphics = null;
        }
        // Draw the grid and keep reference
        this.gridGraphics = drawGrid(this);
    }
    
    /**
     * Draw the isometric grid
     */
    drawGrid() {
        if (this.gridGraphics) this.gridGraphics.destroy();
        this.gridGraphics = drawGrid(this);
    }
    
    /**
     * Generate and pre-place the enemy team on the board.
     * Called at game start and after each reset so the player always sees
     * a ready enemy before battle begins.
     */
    initEnemyTeam() {
        const gameState = window.gameState;
        const rs = window.runState;

        // In roguelike mode use escalating enemy budget (player cost + round bonus);
        // expose it globally so the roster card UI enforces the same cap.
        let budget = (rs?.isRunActive)
            ? Math.max(FIGHTER_COST, rs.enemyBudget())
            : ENEMY_BUDGET;
        // Elite & boss milestone rounds get a further difficulty bump
        if (rs?.isRunActive) {
            if (rs.isBossRound?.())  budget += BOSS_BUDGET_BONUS;
            if (rs.isEliteRound?.()) budget += ELITE_BUDGET_BONUS;
        }
        window.ENEMY_BUDGET = budget;

        if (window._roguelikeTeam) {
            gameState.enemyTeam = window._roguelikeTeam;
            window._roguelikeTeam = null;
        } else {
            const enemyData = generateTeam('enemy', budget, 100);
            gameState.enemyTeam = enemyData.fighters.map(data => {
                const fighter = new Fighter(data.id, data.team, data.x, data.y);
                data.items.forEach(itemId => fighter.addItem(itemId));
                return fighter;
            });
        }

        // Boss round: buff the strongest enemy fighter into a boss
        if (rs?.isRunActive && rs.isBossRound?.() && gameState.enemyTeam.length > 0) {
            const boss = gameState.enemyTeam.reduce((a, b) =>
                b.stats.damage > a.stats.damage ? b : a);
            boss.stats.hp     = boss.stats.maxHp = boss.stats.hp * 2;
            boss.stats.damage = Math.ceil(boss.stats.damage * 1.5);
            boss.isBoss       = true;
        }

        this.drawFighters();
        this.updateTeamHPBars();
        console.log(`[BattleScene] Enemy team ready: ${gameState.enemyTeam.length} fighters (budget: ${budget} pts)`);
    }
    
    /**
     * Setup UI button handlers
     */
    setupUIHandlers() {
        const gameState = window.gameState;
        
        // Team Points slider removed — enemy budget is derived from player spend at battle start
        
        // Placement Mode button
        const placementBtn = document.getElementById('placementModeBtn');
        const clearPlacementsBtn = document.getElementById('clearPlacementsBtn');
        
        if (placementBtn) {
            // Change button to just toggle roster visibility (placement mode always on when battle not running)
            placementBtn.onclick = () => {
                const rosterSlots = document.getElementById('roster-slots');
                const itemsContainer = document.getElementById('items-container');
                
                // Toggle roster visibility
                if (rosterSlots && rosterSlots.style.display !== 'none') {
                    // Hide roster
                    if (rosterSlots) rosterSlots.style.display = 'none';
                    placementBtn.textContent = 'Show Roster';
                    placementBtn.style.background = 'rgba(0, 255, 136, 0.3)';
                    console.log('[BattleScene] Hid roster panel');
                } else {
                    // Show roster
                    if (rosterSlots) rosterSlots.style.display = 'flex';
                    placementBtn.textContent = 'Hide Roster';
                    placementBtn.style.background = 'rgba(255, 68, 68, 0.3)';
                    console.log('[BattleScene] Opened roster panel');
                    // Regenerate faces when roster becomes visible
                    if (window.regenerateRosterFaces) {
                        setTimeout(() => window.regenerateRosterFaces(), 50);
                    }
                }
                
                // Ensure placement mode is on if battle not running
                if (this.placementManager && !this.battleRunning && !this.placementManager.isPlacementMode) {
                    this.placementManager.enterPlacementMode();
                }
            };
        }
        
        if (clearPlacementsBtn) {
            clearPlacementsBtn.onclick = () => {
                if (this.placementManager) {
                    this.placementManager.clearAllPlacements();
                    this.drawPlacedPlayers(); // Redraw to clear visual indicators
                    this.updateUI(); // re-enable generate button
                }
            };
        }
        
        // Start Battle button
        const startBtn = document.getElementById('startBattleBtn');
        if (startBtn) {
            startBtn.onclick = () => {
                this.startBattle();
            };
        }

        // Find Battle button (shown between rounds in roguelike mode)
        const findBattleBtn = document.getElementById('findBattleBtn');
        if (findBattleBtn) {
            findBattleBtn.onclick = () => {
                findBattleBtn.style.display = 'none';
                window.battleSelectScreen?.show();
            };
        }
        
        // Reset button
        const resetBtn = document.getElementById('resetBtn');
        if (resetBtn) {
            resetBtn.onclick = () => {
                this.resetGame();
            };
        }
        
        // Fullscreen button
        const fullscreenBtn = document.getElementById('fullscreenBtn');
        if (fullscreenBtn) {
            fullscreenBtn.onclick = () => {
                this.toggleFullscreen();
            };
        }
        
        // Speed slider (inverted: right = faster = lower ms)
        // Slider 100-300, formula: 400 - value → 100=300ms (slow), 200=200ms (default), 300=100ms (fast)
        const speedSlider = document.getElementById('speedSlider');
        
        if (speedSlider) {
            speedSlider.oninput = () => {
                const invertedSpeed = 400 - parseInt(speedSlider.value, 10);
                this.setBattleSpeed(invertedSpeed);
            };
            
            // Default: slider at 200 → 200ms per turn
            this.setBattleSpeed(400 - 200);
        }
    }
    
    /**
     * Generate both player and enemy teams
     */
    generateBothTeams() {
        const gameState = window.gameState;
        const TEAM_POINTS = window.STARTING_POINTS || STARTING_POINTS;
        
        // Clear existing sprites
        this.clearAllSprites();
        
        // Generate team data
        const teamsData = generateBothTeams(TEAM_POINTS);
        
        // Create Fighter instances from team data
        // HP+speed are set by the Fighter constructor (total = 15)
        gameState.playerTeam = teamsData.playerTeam.map(data => {
            const fighter = new Fighter(data.id, data.team, data.x, data.y);
            data.items.forEach(itemId => fighter.addItem(itemId));
            return fighter;
        });
        
        gameState.enemyTeam = teamsData.enemyTeam.map(data => {
            const fighter = new Fighter(data.id, data.team, data.x, data.y);
            data.items.forEach(itemId => fighter.addItem(itemId));
            return fighter;
        });
        
        gameState.nextFighter = teamsData.nextId;
        gameState.availablePoints = TEAM_POINTS;
        gameState.phase = 'setup';
        gameState.turnNumber = 0;
        
        this.redrawAllFighters();
        this.updateUI();
    }
    
    /**
     * Draw all fighters on the grid
     */
    drawFighters() {
        const gameState = window.gameState;
        this.fighterSprites = {};
        
        const gridOriginX = this._lastGridOriginX || 0;
        const gridOriginY = this._lastGridOriginY || 0;
        
        const faceSize = this.cellSize * FIGHTER_FACE_SIZE_MULTIPLIER * CELL_SIZE_SCALE;
        const handXOffset = this.cellSize * HAND_OFFSET_MULTIPLIER * CELL_SIZE_SCALE;
        const handYOffset = this.cellSize * HAND_Y_OFFSET_MULTIPLIER * CELL_SIZE_SCALE;
        const handRadius = this.cellSize * HAND_RADIUS_MULTIPLIER * CELL_SIZE_SCALE;
        
        // Sort fighters by isometric Y for proper layering
        [...gameState.playerTeam, ...gameState.enemyTeam]
            .filter(f => f.isAlive)
            .sort((a, b) => (a.animX + a.animY) - (b.animX + b.animY))
            .forEach(fighter => {
                const iso = toIsometric(fighter.animX, fighter.animY);
                const x = Math.round(gridOriginX + iso.x * CELL_SIZE_SCALE);
                const tileHDraw = (this.cellSize / 2) * CELL_SIZE_SCALE;
                const elevOff = (fighter._isElevated && fighter.skills?.canClimb) ? -(tileHDraw * 0.37) : 0;
                const y = Math.round(gridOriginY + iso.y * CELL_SIZE_SCALE) + elevOff;
                
                const container = this.add.container(x, y);
                // Depth-sort fighters against wall blocks (depth (gx+gy)*100+50).
                // Elevated fighters get +75 so they render on top of their wall block
                // but still behind any ground-level fighter one iso-step closer (+100).
                const isElevatedDraw = !!(fighter._isElevated && fighter.skills?.canClimb);
                container.setDepth((fighter.animX + fighter.animY) * 100 + (isElevatedDraw ? 75 : 0));
                this.fighterSprites[fighter.id] = { container, fighter };
                
                // Draw colored underlay
                const hpPercent = fighter.getHPRatio();
                const baseColor = fighter.team === 'player' ? COLORS.PLAYER_TEAM : COLORS.ENEMY_TEAM;
                const alpha = 0.7 * Math.max(0.2, hpPercent);
                
                const tileW = this.cellSize * CELL_SIZE_SCALE;
                const tileH = (this.cellSize / 2) * CELL_SIZE_SCALE;
                const underlay = this.add.graphics();
                underlay.fillStyle(baseColor, alpha);
                underlay.lineStyle(2, 0x222222, 0.7);
                underlay.y += tileH / 2;
                
                underlay.beginPath();
                underlay.moveTo(0, -tileH / 2);
                underlay.lineTo(tileW / 2, 0);
                underlay.lineTo(0, tileH / 2);
                underlay.lineTo(-tileW / 2, 0);
                underlay.closePath();
                underlay.fillPath();
                underlay.strokePath();
                container.add(underlay);
                
                // Draw face — reuse placement texture if available, else fall back to faceCanvas/faceData
                const faceKey = 'face_' + fighter.id;
                const placementFaceKey = fighter.placementIndex != null ? `face_p${fighter.placementIndex}` : null;
                const addFaceSprite = (texKey) => {
                    this.textures.get(texKey).setFilter(Phaser.Textures.FilterMode.NEAREST);
                    const sprite = this.add.image(0, faceSize / 2, texKey);
                    sprite.setDisplaySize(faceSize, faceSize);
                    sprite.setOrigin(0.5, 1.0);
                    container.add(sprite);
                    this.fighterSprites[fighter.id].faceImage = sprite;
                };
                // 1. Reuse already-loaded placement texture (no pop/flash)
                if (placementFaceKey && this.textures.exists(placementFaceKey)) {
                    addFaceSprite(placementFaceKey);
                } else if (fighter.faceCanvas) {
                    if (this.textures.exists(faceKey)) this.textures.remove(faceKey);
                    this.textures.addCanvas(faceKey, fighter.faceCanvas);
                    addFaceSprite(faceKey);
                } else if (fighter.faceData && !this.textures.exists(faceKey)) {
                    const img = new window.Image();
                    img.src = fighter.faceData;
                    const onLoaded = () => {
                        if (this.textures.exists(faceKey)) this.textures.remove(faceKey);
                        const ct = this.textures.createCanvas(faceKey, img.width, img.height);
                        if (ct && ct.context) { ct.context.drawImage(img, 0, 0); ct.refresh(); }
                        addFaceSprite(faceKey);
                    };
                    if (img.complete) onLoaded(); else img.onload = onLoaded;
                } else if (this.textures.exists(faceKey)) {
                    addFaceSprite(faceKey);
                }
                
                // Draw hands
                const handsGraphics = this.add.graphics();
                handsGraphics.fillStyle(COLORS.HAND_COLOR, 1);
                handsGraphics.lineStyle(1.5, 0x000000, 1);
                handsGraphics.fillCircle(-handXOffset, handYOffset, handRadius);
                handsGraphics.strokeCircle(-handXOffset, handYOffset, handRadius);
                handsGraphics.fillCircle(handXOffset, handYOffset, handRadius);
                handsGraphics.strokeCircle(handXOffset, handYOffset, handRadius);
                container.add(handsGraphics);
                this.fighterSprites[fighter.id].handsGraphics = handsGraphics;
                
                // Draw item icons
                if (fighter.items && fighter.items.length > 0) {
                    // Weapon on left hand (first hand weapon found)
                    const handWeapons = { basicGun: '🔫', brassKnuckles: '👊', longSword: true };
                    const handWeaponId = fighter.items.find(id => handWeapons[id]);
                    if (handWeaponId === 'basicGun') {
                        const gunText = this.add.text(-handXOffset, handYOffset, '🔫', {
                            fontSize: '16px', stroke: '#000000', strokeThickness: 2
                        });
                        gunText.setOrigin(0.5);
                        container.add(gunText);
                        this.fighterSprites[fighter.id].gunText = gunText;
                        this.fighterSprites[fighter.id].gunLocalX = -handXOffset;
                        this.fighterSprites[fighter.id].gunLocalY = handYOffset;
                    } else if (handWeaponId === 'brassKnuckles') {
                        const kSize = Math.round(handRadius * 2.2) + 'px';
                        [[-handXOffset, handYOffset], [handXOffset, handYOffset]].forEach(([x, y]) => {
                            const k = this.add.text(x, y, '👊', { fontSize: kSize, stroke: '#000000', strokeThickness: 1.2 });
                            k.setOrigin(0.5);
                            container.add(k);
                        });
                    } else if (handWeaponId === 'longSword') {
                        // Draw a sword as a rotatable Graphics object held in the right hand
                        const sword = this.add.graphics();
                        // Blade — silver narrow rectangle pointing upward from origin
                        sword.fillStyle(0xd0d0d0, 1);
                        sword.fillRect(-1.5, -16, 3, 16);
                        // Tip — slightly brighter triangle
                        sword.fillStyle(0xffffff, 1);
                        sword.fillTriangle(-1.5, -16, 1.5, -16, 0, -22);
                        // Guard — wider crosspiece
                        sword.fillStyle(0xaa8800, 1);
                        sword.fillRect(-5, -1, 10, 2.5);
                        // Grip
                        sword.fillStyle(0x5a2a00, 1);
                        sword.fillRect(-1.5, 1, 3, 8);
                        // Pommel
                        sword.fillStyle(0xaa8800, 1);
                        sword.fillCircle(0, 10, 2.5);
                        sword.setPosition(handXOffset, handYOffset);
                        // Resting angle: blade points right/outward away from body
                        sword.setAngle(90);
                        container.add(sword);
                        this.fighterSprites[fighter.id].swordGraphics = sword;
                        this.fighterSprites[fighter.id].swordLocalX = handXOffset;
                        this.fighterSprites[fighter.id].swordLocalY = handYOffset;
                    }
                    // Badge row: all non-hand items shown as small icons below the face
                    const badgeItems = fighter.items.filter(id => !handWeapons[id]);
                    badgeItems.forEach((itemId, i) => {
                        const icon = ITEM_DEFS[itemId] ? ITEM_DEFS[itemId].icon : '';
                        if (!icon) return;
                        const bx = (i - (badgeItems.length - 1) / 2) * 10;
                        const badge = this.add.text(bx, -faceSize / 2 - 4, icon, {
                            fontSize: '8px', stroke: '#000000', strokeThickness: 1
                        });
                        badge.setOrigin(0.5);
                        container.add(badge);
                    });
                }
                
                // Draw name
                const nameText = this.add.text(0, faceSize / 2 + 5, fighter.name, {
                    fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
                    fontSize: '7px',
                    fontStyle: '',
                    fontWeight: '300',
                    color: '#ffffff',
                    stroke: '',
                    strokeThickness: 0,
                    resolution: 4,
                    padding: { left: 0, right: 0, top: 0, bottom: 0 },
                    shadow: null
                });
                nameText.setOrigin(0.5);
                container.add(nameText);
                
                // Draw HP bar
                const barWidth = faceSize * 0.5;
                const barHeight = 1.5;
                const barY = faceSize / 2 + 10;
                
                const barGraphics = this.add.graphics();
                barGraphics.fillStyle(0x1a1a1a, 1);
                barGraphics.fillRect(-barWidth / 2, barY, barWidth, barHeight);
                
                const color = hpPercent > 0.5 ? 0x00ff00 : hpPercent > 0.25 ? 0xffaa00 : 0xff0000;
                barGraphics.fillStyle(color, 1);
                barGraphics.fillRect(-barWidth / 2, barY, barWidth * hpPercent, barHeight);
                container.add(barGraphics);
                this.fighterSprites[fighter.id].barGraphics = barGraphics;
                this.fighterSprites[fighter.id].barWidth = barWidth;
                this.fighterSprites[fighter.id].barHeight = barHeight;
                this.fighterSprites[fighter.id].barY = barY;

                // Status overlay: poison/burning glow on the fighter body
                this._buildStatusOverlay(fighter, container, faceSize);

                // Fighter hover tooltip — polygon matching face + isometric diamond
                // Face is ~faceSize wide sitting above the diamond; diamond spans tileW × tileH
                const hitPoly = new Phaser.Geom.Polygon([
                    -faceSize / 2, -faceSize / 2,   // top-left of face
                     faceSize / 2, -faceSize / 2,   // top-right of face
                     tileW / 2,    tileH / 2,        // right of diamond
                     0,            tileH,             // bottom of diamond
                    -tileW / 2,    tileH / 2          // left of diamond
                ]);
                container.setInteractive(hitPoly, Phaser.Geom.Polygon.Contains);
                container.on('pointerover', () => {
                    BattleScene._showFighterTooltip(fighter);
                });
                container.on('pointerout', () => {
                    BattleScene._hideFighterTooltip();
                });
            });
    }
    
    redrawAllFighters() {
        this.clearAllSprites();
        this.drawFighters();
        this.updateTeamHPBars();
    }

    /** Immediately redraw the HP bar on a single fighter's sprite without a full redraw. */
    _updateFighterHPBar(fighter) {
        const spriteData = this.fighterSprites[fighter.id];
        if (!spriteData?.barGraphics) return;
        const { barGraphics, barWidth, barHeight, barY } = spriteData;
        const hpPercent = fighter.getHPRatio();
        barGraphics.clear();
        barGraphics.fillStyle(0x1a1a1a, 1);
        barGraphics.fillRect(-barWidth / 2, barY, barWidth, barHeight);
        const color = hpPercent > 0.5 ? 0x00ff00 : hpPercent > 0.25 ? 0xffaa00 : 0xff0000;
        barGraphics.fillStyle(color, 1);
        barGraphics.fillRect(-barWidth / 2, barY, barWidth * hpPercent, barHeight);
    }

    /**
     * Build (or rebuild) animated status overlays (poison/burning) inside a fighter's container.
     * Existing overlay graphics are killed and destroyed first so it's safe to call repeatedly.
     */
    _buildStatusOverlay(fighter, container, faceSize) {
        const spriteData = this.fighterSprites[fighter.id];
        if (!spriteData) return;

        // Destroy any previous overlay
        if (spriteData.statusGfx) {
            for (const g of spriteData.statusGfx) {
                this.tweens.killTweensOf(g);
                g.destroy();
            }
        }
        spriteData.statusGfx = [];
        spriteData.faceSize  = faceSize;

        const effects   = fighter.statusEffects || [];
        const isPoisoned = effects.some(e => e.type === 'poisoned');
        const isBurning  = effects.some(e => e.type === 'burning');

        if (isPoisoned) {
            // 3 tiny bubbles that cycle from the body up past the head
            const defs = [
                { ox: -5, startY:  2,                riseY: -(faceSize + 5), r: 2.0, dur: 800, delay:   0 },
                { ox:  5, startY: -faceSize * 0.35,  riseY: -(faceSize + 7), r: 1.6, dur: 950, delay: 300 },
                { ox:  0, startY: -faceSize * 0.65,  riseY: -(faceSize + 4), r: 1.8, dur: 720, delay: 550 },
            ];
            for (const { ox, startY, riseY, r, dur, delay } of defs) {
                const g = this.add.graphics();
                g.fillStyle(0x33cc33, 0.28);
                g.fillCircle(0, 0, r);
                g.lineStyle(1, 0x88ff66, 0.9);
                g.strokeCircle(0, 0, r);
                // tiny glint
                g.fillStyle(0xffffff, 0.6);
                g.fillCircle(-r * 0.3, -r * 0.35, r * 0.3);
                g.setPosition(ox, startY);
                container.add(g);
                spriteData.statusGfx.push(g);
                this.tweens.add({
                    targets: g,
                    y:     { from: startY, to: riseY },
                    alpha: { from: 0.9,    to: 0     },
                    duration: dur,
                    delay:    delay + Math.random() * 150,
                    ease: 'Sine.easeIn',
                    repeat: -1
                });
            }
        }

        if (isBurning) {
            // 4 small flame sparks that flicker around the fighter body
            const defs = [
                { ox: -6, oy: -faceSize * 0.30, w: 2.5, h: 7,  lean: -0.8, dur: 200, delay:   0 },
                { ox:  6, oy: -faceSize * 0.45, w: 2.0, h: 6,  lean:  0.7, dur: 180, delay:  80 },
                { ox:  1, oy: -faceSize * 0.70, w: 2.8, h: 8,  lean:  0.3, dur: 220, delay:  40 },
                { ox: -3, oy: -faceSize * 0.10, w: 1.6, h: 5,  lean: -0.4, dur: 170, delay: 120 },
            ];
            for (const { ox, oy, w, h, lean, dur, delay } of defs) {
                const g = this.add.graphics();
                g.fillStyle(0xff6600, 0.75);
                g.fillTriangle(-w, 0, w, 0, lean, -h);
                g.fillStyle(0xffcc00, 0.9);
                g.fillTriangle(-w * 0.4, 0, w * 0.4, 0, lean * 0.3, -h * 0.55);
                g.setPosition(ox, oy);
                container.add(g);
                spriteData.statusGfx.push(g);
                this.tweens.add({
                    targets: g,
                    scaleX: { from: 1.0, to: 0.4 },
                    scaleY: { from: 1.0, to: 1.3 },
                    alpha:  { from: 0.85, to: 0.15 },
                    duration: dur,
                    delay:    delay,
                    yoyo: true,
                    repeat: -1
                });
            }
        }
    }

    /**
     * Refresh the status overlay on a fighter already rendered on screen.
     * Call this whenever fighter.statusEffects changes.
     */
    _refreshStatusOverlay(fighter) {
        const spriteData = this.fighterSprites?.[fighter.id];
        if (!spriteData?.container) return;
        const faceSize = spriteData.faceSize
            ?? (this.cellSize * FIGHTER_FACE_SIZE_MULTIPLIER * CELL_SIZE_SCALE);
        this._buildStatusOverlay(fighter, spriteData.container, faceSize);
    }

    /**
     * Update fighter visuals without destroying sprites (for during battle)
     */
    updateFighterVisuals() {
        const gameState = window.gameState;
        
        // Remove dead fighters
        const deadIds = [];
        Object.entries(this.fighterSprites).forEach(([id, spriteData]) => {
            if (!spriteData.fighter.isAlive) {
                deadIds.push(id);
                const faceKey = 'face_' + id;
                if (spriteData.container) {
                    spriteData.container.destroy();
                }
                if (this.textures.exists(faceKey)) {
                    this.textures.remove(faceKey);
                }
            }
        });
        
        deadIds.forEach(id => delete this.fighterSprites[id]);
        
        // Update team HP bars
        this.updateTeamHPBars();
    }
    
    clearAllSprites() {
        if (this.fighterSprites) {
            Object.values(this.fighterSprites).forEach(spriteData => {
                const faceKey = spriteData && spriteData.fighter ? 'face_' + spriteData.fighter.id : null;
                
                if (spriteData && spriteData.container) {
                    spriteData.container.destroy();
                }
                
                if (faceKey && this.textures && this.textures.exists(faceKey)) {
                    this.textures.remove(faceKey);
                }
            });
        }
        this.fighterSprites = {};
    }
    
    /**
     * Start the battle
     */
    startBattle() {
        const gameState = window.gameState;
        this._clearBattleLog();
        
        // Only convert placed players if placement mode is active and players are present
        if (this.placementManager && this.placementManager.isPlacementMode && this.placementManager.placedPlayers.size > 0) {
            this.convertPlacedPlayersToFighters();
            this.placementManager.exitPlacementMode();
        }

        // Generate terrain tiles now that fighter starting positions are known, then redraw grid
        this._generateTerrain();
        if (this.gridGraphics) this.gridGraphics.destroy();
        this.gridGraphics = drawGrid(this);

        // Destroy all placement containers BEFORE redrawAllFighters so they don't ghost
        if (this.placementSprites) {
            this.placementSprites.forEach(s => { try { s.destroy(); } catch(e) {} });
            this.placementSprites = [];
        }
        if (this.placementManager) {
            this.placementManager.placedPlayers.clear();
        }
        
        if (gameState.playerTeam.length === 0) {
            console.warn('[Battle] No player team');
            return;
        }

        // Use the pre-placed enemy team generated at startup / reset.
        // Fall back to generating one if somehow it's missing (safety net).
        if (!gameState.enemyTeam || gameState.enemyTeam.length === 0) {
            console.warn('[BattleScene] Enemy team missing — generating fallback');
            const enemyData = generateTeam('enemy', ENEMY_BUDGET, 100);
            gameState.enemyTeam = enemyData.fighters.map(data => {
                const fighter = new Fighter(data.id, data.team, data.x, data.y);
                data.items.forEach(itemId => fighter.addItem(itemId));
                return fighter;
            });
        }
        // Restore full HP on each enemy fighter so they always start fresh
        gameState.enemyTeam.forEach(f => {
            f.stats.hp = f.stats.maxHp;
            f.isAlive = true;
            f.moveTally   = Math.random() * 8;
            f.attackTally = Math.random() * 8;
        });
        console.log(`[BattleScene] Battle starting — using pre-placed enemy team: ${gameState.enemyTeam.length} fighters`);

        // Roguelike: apply per-battle shield to every player fighter
        if (window.runState?.isRunActive) {
            for (const f of gameState.playerTeam) {
                f.resetShield(PLAYER_STARTING_SHIELD);
            }
        }

        // Initialise per-battle combat statistics
        window.battleStats = {
            totalTurns: 0,
            teamDamageDealt: 0,
            teamDamageReceived: 0,
            enemiesKilled: 0,
            alliesLost: 0,
            startingPlayerCount: gameState.playerTeam.length,
            startingEnemyCount: gameState.enemyTeam.length,
            playerFighters: {}
        };
        for (const _sf of gameState.playerTeam) {
            window.battleStats.playerFighters[_sf.name] = {
                name: _sf.name, attacksAttempted: 0, attacksHit: 0,
                attacksMissed: 0, damageDone: 0, damageReceived: 0,
                kills: 0, terrainDamage: 0, survived: null
            };
        }

        gameState.phase = 'battle';
        this.battleRunning = true;
        this.updateUI();
        // Hide the Start Battle button and Find Battle button when battle begins
        const rogueStartBtn = document.getElementById('roguelike-start-btn');
        if (rogueStartBtn) rogueStartBtn.style.display = 'none';
        const findBattleBtn = document.getElementById('findBattleBtn');
        if (findBattleBtn) findBattleBtn.style.display = 'none';
        const rosterSlots = document.getElementById('roster-slots');
        if (rosterSlots) rosterSlots.style.display = 'none';
        const itemPoolPanel = document.getElementById('item-pool-panel');
        if (itemPoolPanel) itemPoolPanel.style.display = 'none';
        this.redrawAllFighters();
        this.runBattleTurn();
    }
    
    /**
     * Convert placed players from PlacementManager to Fighter instances
     */
    convertPlacedPlayersToFighters() {
        const gameState = window.gameState;
        const placements = this.placementManager.getAllPlacements();

        // Icon → item ID map
        const ICON_TO_ITEM_ID = {
            '🔫': 'basicGun',
            '👊': 'brassKnuckles',
            '🛡️': 'bodyArmor',
            '🗡️': 'bladeGloves',
            '⚔️': 'longSword'
        };
        
        // Clear existing player team
        gameState.playerTeam = [];
        
        // Create Fighter instances from placements
        placements.forEach(placement => {
            const { playerIndex, x, y, data } = placement;
            const fighterId = gameState.nextFighter || 1;
            gameState.nextFighter = (gameState.nextFighter || 1) + 1;
            
            const fighter = new Fighter(fighterId, 'player', x, y);
            
            // Remember which roster slot this came from so drawFighters
            // can reuse the placement texture (face_p<N>) without reloading.
            fighter.placementIndex = playerIndex;
            
            // Apply stats from roster data
            fighter.stats.maxHp        = data.hp || 5;
            fighter.stats.hp           = data.hp || 5;
            fighter.stats.moveSpeed    = data.moveSpeed   || data.speed || 5;
            fighter.stats.attackSpeed  = data.attackSpeed || data.speed || 5;
            fighter.stats.intelligence = data.intelligence || 5;
            fighter.stats.accuracy     = data.accuracy    || 5;
            fighter.name = data.name || `Fighter ${fighterId}`;
            
            // Re-read items from the live DOM card to capture any drag-equip done after placement.
            // (data.items is a snapshot taken at drag-start — stale if items changed since.)
            const _rosterCards = document.querySelectorAll('#roster-slots .roster-player-card');
            const _liveCard = _rosterCards[playerIndex];
            let _itemsToApply = data.items || [];
            if (_liveCard) {
                const _freshItems = [];
                _liveCard.querySelectorAll('.inventory-slot').forEach(slot => {
                    const icon = slot.querySelector('.slot-content')?.textContent?.trim();
                    if (icon) _freshItems.push({ icon });
                });
                _itemsToApply = _freshItems; // always prefer the live card state
            }
            // Apply items — map icon to item ID
            _itemsToApply.forEach(item => {
                const icon = typeof item === 'string' ? item : (item.icon || '');
                const itemId = ICON_TO_ITEM_ID[icon];
                if (itemId) fighter.addItem(itemId);
            });
            
            // Build faceCanvas from faceData synchronously so drawFighters can render it
            if (data.faceData) {
                const offscreen = document.createElement('canvas');
                offscreen.width = 200;
                offscreen.height = 200;
                const ctx = offscreen.getContext('2d');
                const img = new window.Image();
                img.src = data.faceData;
                // If the image is already loaded (data URL loads synchronously in Chrome)
                if (img.complete) {
                    ctx.drawImage(img, 0, 0, 200, 200);
                    fighter.faceCanvas = offscreen;
                } else {
                    img.onload = () => {
                        ctx.drawImage(img, 0, 0, 200, 200);
                        fighter.faceCanvas = offscreen;
                    };
                }
            }
            
            gameState.playerTeam.push(fighter);
        });
        
        console.log(`[BattleScene] Converted ${placements.length} placed players to fighters`);
    }
    
    toggleBattle() {
        if (this.battleRunning) {
            this.stopBattle();
        } else {
            if (window.gameState.phase === 'setup') {
                this.startBattle();
            } else {
                this.resumeBattle();
            }
        }
    }
    
    resumeBattle() {
        this.battleRunning = true;
        this.runBattleTurn();
    }
    
    stopBattle() {
        this.battleRunning = false;
        
        // Re-enter placement mode when battle stops
        if (this.placementManager && !this.placementManager.isPlacementMode) {
            this.placementManager.enterPlacementMode();
            console.log('[BattleScene] Re-entered placement mode after stopping battle');
        }
    }
    
    resetGame() {
        const gameState = window.gameState;
        
        this.stopBattle();
        this.clearAllSprites();
        
        gameState.playerTeam = [];
        gameState.enemyTeam = [];
        gameState.phase = 'setup';
        gameState.turnNumber = 0;
        gameState.availablePoints = window.runState?.isRunActive
            ? (window.ENEMY_BUDGET ?? STARTING_POINTS)
            : (window.STARTING_POINTS || STARTING_POINTS);
        
        // Clear placements when resetting
        if (this.placementManager) {
            this.placementManager.clearAllPlacements();
            this.drawPlacedPlayers();
            // Re-enter placement mode after reset
            if (!this.placementManager.isPlacementMode) {
                this.placementManager.enterPlacementMode();
            }
        }
        
        this.updateUI();
        
        // Recompute dynamic grid/zone size from current roster
        {
            const rosterCards = document.querySelectorAll('#roster-slots .roster-player-card');
            const rosterCount = rosterCards.length > 0 ? rosterCards.length : 3;
            const _rs = window.runState;
            const _budget = _rs?.isRunActive ? (_rs.roundBudget ?? ENEMY_BUDGET) : ENEMY_BUDGET;
            const enemyEst = Math.max(1, Math.ceil(_budget / FIGHTER_COST));
            const teamSize = Math.max(rosterCount, enemyEst);
            const { gridSize: _gs, zoneSize: _zs } = computeSizes(teamSize);
            this.gridSize = _gs;
            this._zoneSize = _zs;
        }

        // Regenerate random spawn zones and a fresh enemy team for the next battle
        window.gameState.spawnZones = generateSpawnZones(this.gridSize, window.gameState.holeTiles, window.gameState.wallTiles, this._zoneSize);
        { const _sr = this.gridSize <= 8 ? 4 : 7;
          window.gameState._mapSlack = 1 + Math.floor(Math.random() * _sr); }
        trimFringeTiles(window.gameState.holeTiles, window.gameState.wallTiles, window.gameState.spawnZones, this.gridSize, window.gameState._mapSlack);
        // Remove any spawn zone tiles that were holified during trimming
        for (const side of ['player', 'enemy']) {
            for (const k of [...window.gameState.spawnZones[side]]) {
                if (window.gameState.holeTiles.has(k)) window.gameState.spawnZones[side].delete(k);
            }
        }
        // Guarantee exactly zoneSize tiles in each zone
        repairZones(window.gameState.spawnZones, window.gameState.holeTiles, window.gameState.wallTiles, this._zoneSize, this.gridSize);
        // Ensure enemy zone never overlaps player spawn zone (blue tiles)
        for (const k of [...window.gameState.spawnZones.enemy]) {
            if (window.gameState.spawnZones.player.has(k)) window.gameState.spawnZones.enemy.delete(k);
        }
        // Re-expand enemy zone using player zone as exclusion so it can never reclaim blue tiles
        repairZones(window.gameState.spawnZones, window.gameState.holeTiles, window.gameState.wallTiles, this._zoneSize, this.gridSize,
            { enemy: window.gameState.spawnZones.player });
        // Remove wall tiles that became isolated islands (no adjacent floor tile) after trimming
        for (const k of [...window.gameState.wallTiles]) {
            const [wx, wy] = k.split(',').map(Number);
            const hasFloorNeighbor = [[0,1],[0,-1],[1,0],[-1,0]].some(([dx, dy]) => {
                const nx = wx + dx, ny = wy + dy;
                const nk = `${nx},${ny}`;
                return nx >= 0 && ny >= 0 && nx < this.gridSize && ny < this.gridSize
                    && !window.gameState.holeTiles.has(nk) && !window.gameState.wallTiles.has(nk);
            });
            if (!hasFloorNeighbor) window.gameState.wallTiles.delete(k);
        }
        // Final connectivity pass: punch minimum corridors through walls to reconnect any islands.
        _ensureFullConnectivity(this.gridSize, window.gameState.holeTiles, window.gameState.wallTiles, window.gameState.spawnZones);
        if (this.gridGraphics) this.gridGraphics.destroy();
        this.gridGraphics = drawGrid(this);
        setTimeout(() => this.initEnemyTeam(), 50);
    }

    /**
     * Roguelike: prepare a new battle round with a pre-chosen enemy team.
     * Does everything resetGame does but replaces the enemy team with the
     * provided fighters (positions remapped to fresh spawn zones).
     */
    prepareBattleRound(enemyFighters) {
        this.stopBattle();
        // Clear any lingering exit portals and DOM preview cards from the previous round.
        if (this.exitPortalManager?._active) this.exitPortalManager.hide();
        this.clearAllSprites();

        const gameState = window.gameState;
        gameState.playerTeam = [];
        gameState.enemyTeam  = [];
        gameState.phase      = 'setup';
        gameState.turnNumber = 0;

        if (this.placementManager) {
            this.placementManager.clearAllPlacements();
            this.drawPlacedPlayers();
            if (!this.placementManager.isPlacementMode) {
                this.placementManager.enterPlacementMode();
            }
        }

        this.updateUI();

        // Capture whether enemy fighter positions were pre-set from the battle-select snapshot
        // BEFORE the terrain block below consumes the flag.
        const positionsPreset = gameState._terrainPreloaded === true;

        // If terrain was pre-loaded from a battle-select snapshot, restore its exact grid size
        // so the drawn grid matches the terrain data.  Otherwise compute from current roster.
        if (positionsPreset && gameState._terrainGridSize) {
            this.gridSize = gameState._terrainGridSize;
            this._zoneSize = computeSizes(enemyFighters?.length || 3).zoneSize;
        } else {
            const rosterCards = document.querySelectorAll('#roster-slots .roster-player-card');
            const rosterCount = rosterCards.length > 0 ? rosterCards.length : (enemyFighters?.length || 3);
            const enemyCount = enemyFighters?.length || rosterCount;
            const teamSize = Math.max(rosterCount, enemyCount);
            const { gridSize: _gs, zoneSize: _zs } = computeSizes(teamSize);
            this.gridSize = _gs;
            this._zoneSize = _zs;
        }

        // If terrain was pre-loaded from a battle-select snapshot, use it as-is so the
        // in-game map matches the mini-map preview exactly.  Otherwise generate fresh terrain.
        if (gameState._terrainPreloaded) {
            gameState._terrainPreloaded = false;  // consume the flag
            gameState._terrainTilesPreloaded = true; // forward to _generateTerrain
            delete gameState._terrainGridSize;
        } else {
            // Fresh map + spawn zones
            gameState.spawnZones = generateSpawnZones(this.gridSize, gameState.holeTiles, gameState.wallTiles, this._zoneSize);
            { const _sr = this.gridSize <= 8 ? 4 : 7;
              gameState._mapSlack = 1 + Math.floor(Math.random() * _sr); }
            trimFringeTiles(gameState.holeTiles, gameState.wallTiles, gameState.spawnZones, this.gridSize, gameState._mapSlack);
            for (const side of ['player', 'enemy']) {
                for (const k of [...gameState.spawnZones[side]]) {
                    if (gameState.holeTiles.has(k)) gameState.spawnZones[side].delete(k);
                }
            }
            // Guarantee exactly zoneSize tiles in each zone
            repairZones(gameState.spawnZones, gameState.holeTiles, gameState.wallTiles, this._zoneSize, this.gridSize);
            // Ensure enemy zone never overlaps player spawn zone (blue tiles)
            for (const k of [...gameState.spawnZones.enemy]) {
                if (gameState.spawnZones.player.has(k)) gameState.spawnZones.enemy.delete(k);
            }
            // Re-expand enemy zone using player zone as exclusion so it can never reclaim blue tiles
            repairZones(gameState.spawnZones, gameState.holeTiles, gameState.wallTiles, this._zoneSize, this.gridSize,
                { enemy: gameState.spawnZones.player });
            for (const k of [...gameState.wallTiles]) {
                const [wx, wy] = k.split(',').map(Number);
                const hasFloor = [[0,1],[0,-1],[1,0],[-1,0]].some(([dx, dy]) => {
                    const nx = wx + dx, ny = wy + dy, nk = `${nx},${ny}`;
                    return nx >= 0 && ny >= 0 && nx < this.gridSize && ny < this.gridSize
                        && !gameState.holeTiles.has(nk) && !gameState.wallTiles.has(nk);
                });
                if (!hasFloor) gameState.wallTiles.delete(k);
            }
            // Final connectivity pass — same as create() and resetGame() paths.
            _ensureFullConnectivity(this.gridSize, gameState.holeTiles, gameState.wallTiles, gameState.spawnZones);
        }
        if (this.gridGraphics) this.gridGraphics.destroy();
        this.gridGraphics = drawGrid(this);

        // Remap enemy fighters to enemy spawn zone positions.
        // If _terrainPreloaded was set, the fighters already have correct positions
        // (set by BattleSelectScreen._generateOptions from the snapshot's spawn zone)
        // so we skip recalculation and just reset combat state.
        setTimeout(() => {
            const enemyZone = gameState.spawnZones?.enemy;

            if (positionsPreset && enemyFighters.every(f => typeof f.x === 'number' && typeof f.y === 'number')) {
                // Positions already correctly set from terrain snapshot — just reset combat state
                // and sync animX/animY so drawFighters renders at the correct positions.
                enemyFighters.forEach(f => {
                    f.isAlive      = true;
                    f.stats.hp     = f.stats.maxHp;
                    f.moveTally    = Math.random() * 8;
                    f.attackTally  = Math.random() * 8;
                    f.animX        = f.x;  // keep sprite position in sync with logical position
                    f.animY        = f.y;
                });
            } else {
                // Recompute positions from the current enemy spawn zone
                const spawnPositions = enemyZone
                    ? Array.from(enemyZone).map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; })
                    : [];

                const allFloor = [];
                for (let x = 0; x < this.gridSize; x++) {
                    for (let y = 0; y < this.gridSize; y++) {
                        const k = `${x},${y}`;
                        if (!gameState.holeTiles.has(k) && !gameState.wallTiles.has(k))
                            allFloor.push({ x, y });
                    }
                }

                const usedPositions = new Set();
                enemyFighters.forEach((f, i) => {
                    f.isAlive      = true;
                    f.stats.hp     = f.stats.maxHp;
                    f.moveTally    = Math.random() * 8;
                    f.attackTally  = Math.random() * 8;

                    let pos = spawnPositions[i];
                    if (!pos || usedPositions.has(`${pos.x},${pos.y}`)) {
                        pos = allFloor.find(t => !usedPositions.has(`${t.x},${t.y}`));
                    }
                    if (pos) {
                        f.x     = pos.x;
                        f.y     = pos.y;
                        f.animX = pos.x;  // sync so drawFighters renders at correct position
                        f.animY = pos.y;
                        usedPositions.add(`${f.x},${f.y}`);
                    }
                });
            }

            gameState.enemyTeam = enemyFighters;
            this.drawFighters();
            this.updateTeamHPBars();
            // Auto-deploy locked-in roster fighters from the Lock In Team button
            if (window._pendingRosterDeployment?.length) {
                const players = window._pendingRosterDeployment;
                window._pendingRosterDeployment = null;
                const pz = gameState?.spawnZones?.player;
                const validSpots = pz
                    ? Array.from(pz).map(k => { const [col, row] = k.split(',').map(Number); return { col, row }; })
                    : [];
                let spotIdx = 0;
                players.forEach(player => {
                    while (spotIdx < validSpots.length) {
                        const { col, row } = validSpots[spotIdx++];
                        if (this.placementManager.isValidPlacement(col, row)) {
                            this.placementManager.draggedPlayerIndex = player.idx;
                            this.placementManager.draggedPlayerData  = player;
                            this.placementManager.dropPlayerOnBoard(col, row);
                            break;
                        }
                    }
                });
            }
            // Keep roster visible so the player can see their deployed fighter
            const rosterSlots = document.getElementById('roster-slots');
            if (rosterSlots) rosterSlots.style.display = 'flex';
            const rogueStartBtn = document.getElementById('roguelike-start-btn');
            if (rogueStartBtn) rogueStartBtn.style.display = 'block';
            // Always refresh the unequipped-item panel so the player can drag items
            // onto fighters before starting.  Unconditional so it works regardless
            // of how isRunActive is set or which mode launched the battle.
            window.refreshItemsContainer?.();
        }, 60);
    }

    /**
     * Generate a fresh terrain snapshot (holeTiles, wallTiles, spawnZones) without
     * touching window.gameState. Used by BattleSelectScreen to preview two different maps.
     */
    generateTerrainSnapshot(perSide = 5) {
        const { gridSize: gs, zoneSize: snapZoneSize } = computeSizes(perSide);

        // 1. Holes — cluster count/size scales with expected fighters per side
        const holeTiles = (function(gs, holeParams) {
            const { minClusters, maxClusters, minCluster, maxCluster } = holeParams;
            const holes = new Set();
            const numClusters = minClusters + Math.floor(Math.random() * (maxClusters - minClusters + 1));
            for (let c = 0; c < numClusters; c++) {
                const startX = Math.floor(Math.random() * gs);
                const startY = Math.floor(Math.random() * gs);
                const clusterSize = minCluster + Math.floor(Math.random() * (maxCluster - minCluster + 1));
                const cluster = new Set([`${startX},${startY}`]);
                const frontier = [{ x: startX, y: startY }];
                while (cluster.size < clusterSize && frontier.length > 0) {
                    const idx = Math.floor(Math.random() * frontier.length);
                    const { x, y } = frontier.splice(idx, 1)[0];
                    for (const [dx, dy] of [[0,1],[1,0],[0,-1],[-1,0]].sort(() => Math.random() - 0.5)) {
                        const nx = x + dx, ny = y + dy;
                        if (nx < 0 || nx >= gs || ny < 0 || ny >= gs) continue;
                        const nk = `${nx},${ny}`;
                        if (!cluster.has(nk)) { cluster.add(nk); frontier.push({ x: nx, y: ny }); if (cluster.size >= clusterSize) break; }
                    }
                }
                cluster.forEach(k => holes.add(k));
            }
            return holes;
        })(gs, getHoleParams(perSide));

        // 2. Repair connectivity
        (function(gs, holes) {
            const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];
            function getComponents() {
                const visited = new Set(), components = [];
                for (let x = 0; x < gs; x++) for (let y = 0; y < gs; y++) {
                    const key = `${x},${y}`;
                    if (holes.has(key) || visited.has(key)) continue;
                    const comp = new Set(), q = [{ x, y }];
                    comp.add(key); visited.add(key);
                    while (q.length) {
                        const { x: cx, y: cy } = q.shift();
                        for (const [dx, dy] of DIRS) {
                            const nx = cx+dx, ny = cy+dy;
                            if (nx<0||nx>=gs||ny<0||ny>=gs) continue;
                            const nk = `${nx},${ny}`;
                            if (!holes.has(nk) && !visited.has(nk)) { visited.add(nk); comp.add(nk); q.push({x:nx,y:ny}); }
                        }
                    }
                    components.push(comp);
                }
                return components;
            }
            let safety = 0;
            while (safety++ < 500) {
                const components = getComponents();
                if (components.length <= 1) break;
                components.sort((a, b) => b.size - a.size);
                const main = components[0], isolated = components[components.length - 1];
                const parent = new Map(), visited = new Set(isolated);
                const q = [...isolated].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; });
                let found = null;
                outer: while (q.length) {
                    const { x, y } = q.shift();
                    for (const [dx, dy] of DIRS) {
                        const nx = x+dx, ny = y+dy;
                        if (nx<0||nx>=gs||ny<0||ny>=gs) continue;
                        const nk = `${nx},${ny}`;
                        if (visited.has(nk)) continue;
                        visited.add(nk); parent.set(nk, `${x},${y}`);
                        if (main.has(nk)) { found = nk; break outer; }
                        q.push({ x: nx, y: ny });
                    }
                }
                if (!found) break;
                let cur = found;
                while (parent.has(cur)) { cur = parent.get(cur); if (holes.has(cur)) holes.delete(cur); }
            }
        })(gs, holeTiles);

        // 3. Walls
        const wallTiles = (function(gs, holes) {
            const walls = new Set();
            const _sm = gs <= 8;
            const numClusters = _sm ? (3 + Math.floor(Math.random() * 3))
                                    : (2 + Math.floor(Math.random() * 3));
            for (let c = 0; c < numClusters; c++) {
                const [_lo, _hi] = _sm ? [Math.floor(gs * 0.2), Math.floor(gs * 0.78)]
                                       : [1, gs - 1];
                const startX = _lo + Math.floor(Math.random() * Math.max(1, _hi - _lo));
                const startY = _lo + Math.floor(Math.random() * Math.max(1, _hi - _lo));
                const sk = `${startX},${startY}`;
                if (holes.has(sk) || walls.has(sk)) continue;
                const clusterSize = _sm ? (2 + Math.floor(Math.random() * 2))
                                        : (1 + Math.floor(Math.random() * 3));
                const cluster = new Set([sk]);
                const frontier = [{ x: startX, y: startY }];
                while (cluster.size < clusterSize && frontier.length > 0) {
                    const idx = Math.floor(Math.random() * frontier.length);
                    const { x, y } = frontier.splice(idx, 1)[0];
                    for (const [dx, dy] of [[0,1],[1,0],[0,-1],[-1,0]].sort(() => Math.random() - 0.5)) {
                        const nx = x+dx, ny = y+dy;
                        if (nx<1||nx>=gs-1||ny<1||ny>=gs-1) continue;
                        const nk = `${nx},${ny}`;
                        if (!cluster.has(nk) && !holes.has(nk) && !walls.has(nk)) { cluster.add(nk); frontier.push({x:nx,y:ny}); if (cluster.size>=clusterSize) break; }
                    }
                }
                cluster.forEach(k => walls.add(k));
            }
            const DIRS = [[0,1],[1,0],[0,-1],[-1,0]];
            function floorComponents(w) {
                const visited = new Set(), comps = [];
                for (let x = 0; x < gs; x++) for (let y = 0; y < gs; y++) {
                    const k = `${x},${y}`;
                    if (holes.has(k)||w.has(k)||visited.has(k)) continue;
                    const comp = new Set(), q = [{x,y}];
                    comp.add(k); visited.add(k);
                    while (q.length) { const {x:cx,y:cy}=q.shift(); for (const [dx,dy] of DIRS) { const nx=cx+dx,ny=cy+dy; if(nx<0||nx>=gs||ny<0||ny>=gs) continue; const nk=`${nx},${ny}`; if(!holes.has(nk)&&!w.has(nk)&&!visited.has(nk)){visited.add(nk);comp.add(nk);q.push({x:nx,y:ny});} } }
                    comps.push(comp);
                }
                return comps;
            }
            for (const k of [...walls]) { if (floorComponents(walls).length > 1) walls.delete(k); else break; }
            return walls;
        })(gs, holeTiles);

        // 4. Spawn zones + trim
        const spawnZones = generateSpawnZones(gs, holeTiles, wallTiles, snapZoneSize);
        const snapSlack = 1 + Math.floor(Math.random() * (gs <= 8 ? 4 : 7));
        trimFringeTiles(holeTiles, wallTiles, spawnZones, gs, snapSlack);
        for (const side of ['player', 'enemy'])
            for (const k of [...spawnZones[side]]) if (holeTiles.has(k)) spawnZones[side].delete(k);
        // Guarantee exactly snapZoneSize tiles in each zone
        repairZones(spawnZones, holeTiles, wallTiles, snapZoneSize, gs);
        // Ensure enemy zone never overlaps player spawn zone
        for (const k of [...spawnZones.enemy]) {
            if (spawnZones.player.has(k)) spawnZones.enemy.delete(k);
        }
        // Re-expand enemy zone using player zone as exclusion so it can never reclaim blue tiles
        repairZones(spawnZones, holeTiles, wallTiles, snapZoneSize, gs, { enemy: spawnZones.player });
        for (const k of [...wallTiles]) {
            const [wx, wy] = k.split(',').map(Number);
            const hasFloor = [[0,1],[0,-1],[1,0],[-1,0]].some(([dx,dy]) => {
                const nx=wx+dx,ny=wy+dy,nk=`${nx},${ny}`;
                return nx>=0&&ny>=0&&nx<gs&&ny<gs&&!holeTiles.has(nk)&&!wallTiles.has(nk);
            });
            if (!hasFloor) wallTiles.delete(k);
        }
        // Final connectivity pass: trimFringeTiles can leave isolated floor islands.
        // Punch corridors through walls (never holes) until every floor tile is reachable.
        _ensureFullConnectivity(gs, holeTiles, wallTiles, spawnZones);

        // 5. Terrain tiles — exclude holes, walls, and enemy spawn positions
        const terrainTilesSnap = new Map();
        {
            // Roll terrain density per snapshot — same distribution as the live game
            // 25% chance: no terrain at all; otherwise 1–2 types, 1 cluster, 1–3 tiles
            const _snapTypes     = Math.random() < 0.25 ? 0 : 1 + Math.floor(Math.random() * 2);
            const _snapClusterCt = 1;
            const _snapClusterSz = 1 + Math.floor(Math.random() * 3);
            const terrainTypes = Object.keys(TERRAIN_TYPES)
                .sort(() => Math.random() - 0.5)
                .slice(0, _snapTypes);
            const floorTiles = [];
            for (let gy = 0; gy < gs; gy++) {
                for (let gx = 0; gx < gs; gx++) {
                    const k = `${gx},${gy}`;
                    if (!holeTiles.has(k) && !wallTiles.has(k)
                        && !spawnZones.player.has(k) && !spawnZones.enemy.has(k)) {
                        floorTiles.push({ x: gx, y: gy });
                    }
                }
            }
            // Midpoint between spawn zone centroids (non-heal tiles are biased toward this)
            const _pArr = [...spawnZones.player].map(k => k.split(',').map(Number));
            const _eArr = [...spawnZones.enemy ].map(k => k.split(',').map(Number));
            const _smx = _pArr.length ? _pArr.reduce((s,t)=>s+t[0],0)/_pArr.length : gs/2;
            const _smy = _pArr.length ? _pArr.reduce((s,t)=>s+t[1],0)/_pArr.length : gs/2;
            const _emx = _eArr.length ? _eArr.reduce((s,t)=>s+t[0],0)/_eArr.length : gs/2;
            const _emy = _eArr.length ? _eArr.reduce((s,t)=>s+t[1],0)/_eArr.length : gs/2;
            const _midX = (_smx+_emx)/2, _midY = (_smy+_emy)/2;
            for (const type of terrainTypes) {
                for (let c = 0; c < _snapClusterCt; c++) {
                    const avail = floorTiles.filter(t => !terrainTilesSnap.has(`${t.x},${t.y}`));
                    if (avail.length === 0) break;
                    // heal tiles can appear anywhere; hazards are biased toward the centre
                    let seed;
                    if (type === 'heal') {
                        seed = avail[Math.floor(Math.random() * avail.length)];
                    } else {
                        let _tw = 0;
                        const _wts = avail.map(t => { const w = 1/((Math.hypot(t.x-_midX,t.y-_midY)+0.5)**2); _tw+=w; return w; });
                        let _r = Math.random()*_tw;
                        seed = avail[avail.length-1];
                        for (let _i=0;_i<avail.length;_i++) { _r-=_wts[_i]; if(_r<=0){seed=avail[_i];break;} }
                    }
                    const cluster = [`${seed.x},${seed.y}`];
                    const frontier = [seed];
                    while (cluster.length < _snapClusterSz && frontier.length > 0) {
                        const idx = Math.floor(Math.random() * frontier.length);
                        const curr = frontier.splice(idx, 1)[0];
                        for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
                            const nx = curr.x + dx, ny = curr.y + dy;
                            const nk = `${nx},${ny}`;
                            if (nx < 0 || ny < 0 || nx >= gs || ny >= gs) continue;
                            if (holeTiles.has(nk) || wallTiles.has(nk)
                                || spawnZones.player.has(nk) || spawnZones.enemy.has(nk)) continue;
                            if (cluster.includes(nk) || terrainTilesSnap.has(nk)) continue;
                            cluster.push(nk); frontier.push({ x: nx, y: ny });
                            if (cluster.length >= _snapClusterSz) break;
                        }
                    }
                    for (const k of cluster) terrainTilesSnap.set(k, type);
                }
            }
        }

        return { holeTiles, wallTiles, spawnZones, gridSize: gs, terrainTiles: terrainTilesSnap };
    }

    setBattleSpeed(ms) {
        // Allow any speed value from slider
        window.gameState.battleSpeed = Math.max(50, Math.min(1000, ms));
    }

    /**
     * Populate the DOM roster panel and auto-deploy from a list of Fighter instances.
     * Used in roguelike mode so the permanent roster re-appears after each battle.
     */
    populateRosterFromFighters(fighters) {
        if (!fighters || fighters.length === 0) return;
        const rosterSlots = document.getElementById('roster-slots');
        if (!rosterSlots) return;

        // Remove old cards (keep deploy-all-btn)
        rosterSlots.querySelectorAll('.roster-player-card').forEach(c => c.remove());

        // Build a minimal card with the structure consumed by convertPlacedPlayersToFighters
        fighters.forEach((fighter, idx) => {
            const card = document.createElement('div');
            card.className = 'roster-player-card permanent-fighter';
            card.faceData  = fighter.faceCanvas ? fighter.faceCanvas.toDataURL() : '';

            // Hidden canvas (legacy compat for face extraction)
            const canvas = document.createElement('canvas');
            canvas.className = 'roster-canvas';
            canvas.width = 40; canvas.height = 40;
            canvas.style.display = 'none';
            if (fighter.faceCanvas) {
                const ctx = canvas.getContext('2d');
                ctx.drawImage(fighter.faceCanvas, 0, 0, 40, 40);
            }
            card.appendChild(canvas);

            // Name label
            const nameEl = document.createElement('div');
            nameEl.className = 'name-label';
            nameEl.textContent = fighter.name;
            card.appendChild(nameEl);

            // Stat bars — ORDER must match Deploy All: HP, MSPD, ASPD, INT, ACC
            // Use maxHp so fighters always start the next battle at their full (upgraded) health.
            const statDefs = [
                { label: 'HP',   value: fighter.stats.maxHp },
                { label: 'MSPD', value: fighter.stats.moveSpeed },
                { label: 'ASPD', value: fighter.stats.attackSpeed },
                { label: 'INT',  value: fighter.stats.intelligence },
                { label: 'ACC',  value: fighter.stats.accuracy ?? 5 },
            ];
            for (const s of statDefs) {
                const bar = document.createElement('div');
                bar.className = 'stat-bar';
                bar.dataset.value = s.value;
                bar.dataset.label = s.label;
                card.appendChild(bar);
            }

            // Inventory slots (fill up to 3)
            const padded = [...fighter.items, null, null, null].slice(0, 3);
            for (const itemId of padded) {
                const slot = document.createElement('div');
                slot.className = 'inventory-slot';
                const iconEl = document.createElement('span');
                iconEl.className = 'slot-content';
                const nameSpan = document.createElement('span');
                nameSpan.className = 'item-name';
                if (itemId) {
                    const def = ITEM_DEFS[itemId];
                    iconEl.textContent  = def?.icon || '';
                    nameSpan.textContent = def?.name || '';
                }
                slot.appendChild(iconEl);
                slot.appendChild(nameSpan);
                card.appendChild(slot);
            }

            rosterSlots.appendChild(card);
        });

        rosterSlots.style.display = 'flex';

        // Auto-deploy each fighter to an available spawn tile
        const pm = this.placementManager;
        if (!pm) return;
        pm.enterPlacementMode();

        const pz = window.gameState?.spawnZones?.player;
        const validSpots = pz
            ? Array.from(pz).map(k => { const [col, row] = k.split(',').map(Number); return { col, row }; })
            : [];

        let spotIdx = 0;
        fighters.forEach((fighter, idx) => {
            while (spotIdx < validSpots.length) {
                const { col, row } = validSpots[spotIdx++];
                if (pm.isValidPlacement(col, row)) {
                    pm.draggedPlayerIndex = idx;
                    pm.draggedPlayerData = {
                        name:          fighter.name,
                        hp:            fighter.stats.hp,
                        moveSpeed:     fighter.stats.moveSpeed,
                        attackSpeed:   fighter.stats.attackSpeed,
                        intelligence:  fighter.stats.intelligence,
                        accuracy:      fighter.stats.accuracy ?? 5,
                        items:         fighter.items.map(id => {
                            const def = ITEM_DEFS[id];
                            return def ? { icon: def.icon, name: def.name } : null;
                        }).filter(Boolean),
                        faceData: fighter.faceCanvas ? fighter.faceCanvas.toDataURL() : '',
                        idx
                    };
                    pm.dropPlayerOnBoard(col, row);
                    break;
                }
            }
        });

        // Expose globally for BattleSelectScreen to call
        window.populateRosterFromFighters = (fs) => this.populateRosterFromFighters(fs);
    }

    /**
     * Overworld mode: show exit portals on the grid after a player victory.
     * Fetches up to 2 next nodes, displays portals, then on player choice stores
     * the selected node in window._chosenExitNode and shows the victory screen.
     */
    _showExitPortals() {
        const nextNodes = this._getNextRoomOptions();
        if (nextNodes.length === 0) {
            window.postBattleScreen?.showVictory();
            return;
        }
        // Pre-generate previews now so they're ready when portals appear after the stats screen.
        this.exitPortalManager._generatePreviewsForNodes(nextNodes);
        // Store pending nodes — PostBattleScreen will show them after the player clicks Continue.
        this._pendingPortalNodes = nextNodes;
        // Show post-battle stats/upgrades first.
        window.postBattleScreen?.showVictory();
    }

    /**
     * Build the list of exit options shown by the portal manager.
     * Overworld mode: reads the actual node graph (filtered to types with dedicated screens).
     * Standard roguelike: generates 2 random room-type choices based on the current round.
     */
    _getNextRoomOptions() {
        const supportedTypes = new Set(['battle', 'elite', 'boss', 'shop', 'rest']);

        // Overworld mode: use the actual node graph
        if (window._overworldMode && window.overworldRunState) {
            const nodes = window.overworldRunState
                .getAvailableNextNodes()
                .filter(n => supportedTypes.has(n.type))
                .slice(0, 2);
            if (nodes.length > 0) return nodes;
        }

        // Standard roguelike (or overworld with no upcoming supported nodes): generate choices
        const rs = window.runState;
        if (!rs?.isRunActive) return [];
        const round  = rs.round ?? 1;
        const type1  = rs.isBossRound?.() ? 'boss' : rs.isEliteRound?.() ? 'elite' : 'battle';
        const alts   = ['shop', 'rest', 'battle'];
        const type2  = alts[round % alts.length];
        return [
            { id: '_exit_a', type: type1 },
            { id: '_exit_b', type: type2 !== type1 ? type2 : 'shop' },
        ];
    }

    /**
     * Main battle turn loop
     */
    async runBattleTurn() {
        const gameState = window.gameState;
        
        if (!this.battleRunning) return;
        
        gameState.turnNumber++;

        // Update turn counter display on the left panel
        const _ltd = document.getElementById('left-turn-display');
        if (_ltd) _ltd.textContent = gameState.turnNumber;
        const _td = document.getElementById('turn-display');
        if (_td) _td.textContent = gameState.turnNumber;

        // Clear last turn's attack log so INT 7+ fighters react only to THIS turn's attacks
        clearAttackLog();
        
        const allFighters = [...gameState.playerTeam, ...gameState.enemyTeam].filter(f => f.isAlive);
        
        // Increment move and attack tallies independently
        allFighters.forEach(f => {
            f.moveTally   = (f.moveTally   || 0) + f.stats.moveSpeed;
            f.attackTally = (f.attackTally || 0) + f.stats.attackSpeed;
        });
        
        // Find fighters ready to move OR attack
        const actingFighters = allFighters.filter(f => f.moveTally >= 10 || f.attackTally >= 10);
        
        if (actingFighters.length === 0) {
            // No one ready, continue
            if (this.battleRunning) {
                setTimeout(() => this.runBattleTurn(), 0);
            }
            return;
        }
        
        // Sort: highest combined tally first, then highest max speed, then by team
        actingFighters.sort((a, b) => {
            const aTally = Math.max(a.moveTally || 0, a.attackTally || 0);
            const bTally = Math.max(b.moveTally || 0, b.attackTally || 0);
            if (bTally !== aTally) return bTally - aTally;
            const aSpd = Math.max(a.stats.moveSpeed || 0, a.stats.attackSpeed || 0);
            const bSpd = Math.max(b.stats.moveSpeed || 0, b.stats.attackSpeed || 0);
            if (bSpd !== aSpd) return bSpd - aSpd;
            return a.team.localeCompare(b.team);
        });
        
        try {
            // Process each fighter sequentially
            for (const fighter of actingFighters) {
                if (!fighter.isAlive) continue;

                // Apply terrain status effects and standing-on effects before acting
                this._processTerrainEffects(fighter);
                if (!fighter.isAlive) continue;
                
                // Compute action with current occupied positions
                const occupiedPositions = new Set(
                    allFighters.filter(f => f.isAlive && f.id !== fighter.id).map(f => `${f.x},${f.y}`)
                );
                const action = computeAction(fighter, allFighters);
                
                const canMove   = (fighter.moveTally   || 0) >= 10;
                const canAttack = (fighter.attackTally || 0) >= 10;

                // Move if move tally is ready
                if (canMove && action && action.move) {
                    const fromX = fighter.animX !== undefined ? fighter.animX : fighter.x;
                    const fromY = fighter.animY !== undefined ? fighter.animY : fighter.y;
                    await this.moveFighter(fighter, action.move.to.x, action.move.to.y);
                    // Position is updated in moveFighter's onComplete callback
                }
                if (canMove) fighter.moveTally -= 10;
                
                // Attack if attack tally is ready
                if (canAttack) {
                    const enemies = allFighters.filter(f => f.team !== fighter.team && f.isAlive);
                    const inRange = getEnemiesInRange(fighter, enemies);
                    
                    if (inRange.length > 0) {
                        const attacksPerTurn = fighter.stats.attacksPerTurn || 1;
                        const alreadyAttacked = new Set();
                        
                        for (let i = 0; i < attacksPerTurn; i++) {
                            const possibleTargets = inRange.filter(e => !alreadyAttacked.has(e.id) && e.isAlive);
                            if (possibleTargets.length === 0) break;
                            
                            // Use AI target selection (considers kill potential, threat, gang-up bonuses)
                            const target = selectBestTarget(fighter, possibleTargets)
                                ?? possibleTargets.reduce((a, b) => a.getHPRatio() < b.getHPRatio() ? a : b);
                            
                            alreadyAttacked.add(target.id);
                            // Log the attack so high-INT allies can gang up on this attacker
                            logAttack(fighter.id, target.id);
                            await this.attackEnemy(fighter, target);
                        }
                    }
                    fighter.attackTally -= 10;
                }
            }
        } catch (e) {
            console.error('Error in runBattleTurn:', e);
        }
        
        // Redraw all fighters to update positions and HP
        this.redrawAllFighters();
        
        // Check win condition
        const battleEnd = checkBattleEnd(gameState.playerTeam, gameState.enemyTeam);
        if (battleEnd.isOver) {
            gameState.phase = 'gameover';
            this.battleRunning = false;

            console.log(`Battle Over! Winner: ${battleEnd.winner}`);

            // Finalise battle statistics before the post-battle overlay
            if (window.battleStats) {
                window.battleStats.totalTurns = gameState.turnNumber;
                for (const _ff of gameState.playerTeam) {
                    if (window.battleStats.playerFighters[_ff.name]) {
                        window.battleStats.playerFighters[_ff.name].survived = _ff.isAlive;
                    }
                }
            }

            const rs = window.runState;
            if (rs?.isRunActive) {
                // Hide roster panel before showing overlay
                const rosterSlots = document.getElementById('roster-slots');
                if (rosterSlots) rosterSlots.style.display = 'none';

                if (battleEnd.winner === 'player') {
                    // Show exit portals in all roguelike modes (overworld and standard).
                    this._showExitPortals();
                } else {
                    window.postBattleScreen?.showDefeat();
                }
            } else {
                // Original non-roguelike flow: re-enter placement mode
                if (this.placementManager && !this.placementManager.isPlacementMode) {
                    this.placementManager.enterPlacementMode();
                    console.log('[BattleScene] Re-entered placement mode after battle end');
                }
            }

            this.updateUI();
            return;
        }
        
        // Continue battle with a delay based on speed setting
        if (this.battleRunning) {
            // If this was a single step (Tab key), pause again after this turn
            if (this._stepTurn) {
                this._stepTurn = false;
                this.battleRunning = false;
                return;
            }
            await new Promise(r => setTimeout(r, Math.max(10, gameState.battleSpeed * 0.3)));
            setTimeout(() => this.runBattleTurn(), 0);
        }
    }
    
    /**
     * Move a fighter with animation
     */
    async moveFighter(fighter, toX, toY) {
        return new Promise(resolve => {
            const spriteData = this.fighterSprites[fighter.id];
            if (!spriteData || !spriteData.container) {
                fighter.animX = toX;
                fighter.animY = toY;
                resolve();
                return;
            }
            
            this.tweens.killTweensOf(spriteData.container);
            
            if (fighter.animX === undefined) fighter.animX = fighter.x;
            if (fighter.animY === undefined) fighter.animY = fighter.y;
            
            const startIso = toIsometric(fighter.animX, fighter.animY);
            const endIso = toIsometric(toX, toY);
            const gridOriginX = this._lastGridOriginX || 0;
            const gridOriginY = this._lastGridOriginY || 0;
            
            // Elevation offset for Climbing Shoes: fighters on wall tiles render higher up
            const tileH = (this.cellSize / 2) * CELL_SIZE_SCALE;
            const wallH = tileH * 0.37;
            const wallTiles = window.gameState?.wallTiles || new Set();
            const isStartOnWall = !!fighter._isElevated && !!fighter.skills?.canClimb;
            const isEndOnWall   = !!fighter.skills?.canClimb && wallTiles.has(`${toX},${toY}`);
            const startElevOff  = isStartOnWall ? -wallH : 0;
            const endElevOff    = isEndOnWall   ? -wallH : 0;
            
            const startX = Math.round(gridOriginX + startIso.x * CELL_SIZE_SCALE);
            const startY = Math.round(gridOriginY + startIso.y * CELL_SIZE_SCALE) + startElevOff;
            const endX   = Math.round(gridOriginX + endIso.x * CELL_SIZE_SCALE);
            const endY   = Math.round(gridOriginY + endIso.y * CELL_SIZE_SCALE) + endElevOff;
            
            spriteData.container.setPosition(startX, startY);
            
            if (startX === endX && startY === endY) {
                fighter.animX = toX;
                fighter.animY = toY;
                fighter._isElevated = isEndOnWall;
                resolve();
                return;
            }
            
            const pixelDist = Math.sqrt((endX - startX) ** 2 + (endY - startY) ** 2);
            const baseSpeed = Math.max(200, pixelDist * 5.5);
            const speedMultiplier = (window.gameState?.battleSpeed || 300) / 300;
            const duration = baseSpeed * speedMultiplier;

            const onLand = () => {
                const fromX = fighter.x;
                const fromY = fighter.y;
                fighter.x = toX;
                fighter.y = toY;
                fighter.animX = toX;
                fighter.animY = toY;
                fighter._isElevated = isEndOnWall;
                // Elevated fighters (+75) sit in front of their wall block (+50) but still
                // behind any ground fighter one iso-step closer to the viewer (+100).
                if (spriteData.container) spriteData.container.setDepth((toX + toY) * 100 + (isEndOnWall ? 75 : 0));
                this._onFighterLand(fighter, toX, toY, fromX, fromY);
                resolve();
            };

            // Jump arc when transitioning between ground and wall (climbing up or down)
            const isClimbTransition = fighter.skills?.canClimb && (isStartOnWall !== isEndOnWall);
            if (isClimbTransition) {
                const jumpPeak = wallH * 2.5; // height of the arc above the linear path
                const prog = { t: 0 };
                this.tweens.add({
                    targets: prog,
                    t: 1,
                    duration: duration,
                    ease: 'Sine.easeInOut',
                    onUpdate: () => {
                        const p = prog.t;
                        const lx = startX + (endX - startX) * p;
                        const ly = startY + (endY - startY) * p;
                        const arc = -jumpPeak * Math.sin(p * Math.PI);
                        spriteData.container.setPosition(lx, ly + arc);
                    },
                    onComplete: () => {
                        spriteData.container.setPosition(endX, endY);
                        onLand();
                    }
                });
            } else {
                this.tweens.add({
                    targets: spriteData.container,
                    x: endX,
                    y: endY,
                    duration: duration,
                    ease: 'Sine.easeInOut',
                    onComplete: onLand
                });
            }
        });
    }
    
    // ── Battle Log Helpers ───────────────────────────────────────────────────

    /** Returns a colored <span> for a fighter's name (blue = player, red = enemy). */
    _nameSpan(fighter) {
        const cls = fighter.team === 'player' ? 'log-player' : 'log-enemy';
        return `<span class="${cls}">${fighter.name}</span>`;
    }

    /** Returns a short weapon label like '🔫 Gun' or '⚔️ Sword' based on equipped items. */
    _weaponLabel(attacker) {
        if (attacker.items?.length) {
            for (const itemId of attacker.items) {
                const def = ITEM_DEFS[itemId];
                if (def?.icon) return `<span class="log-weapon">${def.icon} ${def.name}</span>`;
            }
        }
        return attacker.skills?.rangedAttack
            ? `<span class="log-weapon">🔫 ranged</span>`
            : `<span class="log-weapon">👊 melee</span>`;
    }

    /** Appends one HTML entry to the battle log panel, keeping the last 40 entries. */
    _logBattle(html) {
        const container = document.getElementById('battle-log-entries');
        if (!container) return;
        const entry = document.createElement('div');
        entry.className = 'battle-log-entry';
        entry.innerHTML = html;
        container.appendChild(entry);
        while (container.children.length > 20) container.removeChild(container.firstChild);
    }

    /** Clears all entries from the battle log (call at battle start). */
    _clearBattleLog() {
        const container = document.getElementById('battle-log-entries');
        if (container) container.innerHTML = '';
    }

    // ── Knockback Helper ─────────────────────────────────────────────────────

    /**
     * Resolve and animate knockback of `pushed` away from `pusher`.
     * Handles slide, collision, and wall-pin bonus damage.
     */
    async _applyKnockback(pusher, pushed) {
        const allFighters = [
            ...(window.gameState?.playerTeam || []),
            ...(window.gameState?.enemyTeam  || []),
        ].filter(f => f.isAlive);

        const kb = resolveKnockback(pusher, pushed, allFighters);

        if (kb.moved) {
            // Slide the target into the empty tile behind them
            await this.moveFighter(pushed, kb.toX, kb.toY);
        } else if (kb.collisionFighter) {
            // Collision: both fighters take 1 damage
            const r1 = applyDamage(pushed,              1);
            const r2 = applyDamage(kb.collisionFighter, 1);
            this.effects.showDamage(pushed,              1);
            this.effects.showDamage(kb.collisionFighter, 1);
            this.effects.playHitReaction(pushed,              pusher);
            this.effects.playHitReaction(kb.collisionFighter, pushed);
            this._updateFighterHPBar(pushed);
            this._updateFighterHPBar(kb.collisionFighter);
            this.updateTeamHPBars();
            if (r1.died) await this.effects.playDeathAnimation(pushed);
            if (r2.died) await this.effects.playDeathAnimation(kb.collisionFighter);
        } else if (kb.bonusDamage > 0) {
            // Pinned against wall/edge: bonus damage
            const r = applyDamage(pushed, kb.bonusDamage);
            this.effects.showDamage(pushed, kb.bonusDamage);
            this.effects.playHitReaction(pushed, pusher);
            this._updateFighterHPBar(pushed);
            this.updateTeamHPBars();
            if (r.died) await this.effects.playDeathAnimation(pushed);
        }
    }

    // ── Terrain System ───────────────────────────────────────────────────────

    /**
     * Scatter terrain tiles across the map after fighters are placed.
     * Excludes holes, walls, and fighter starting positions.
     */
    _generateTerrain() {
        const gs = window.gameState;
        if (!gs) return;

        // If terrain was pre-loaded from BattleSelectScreen snapshot, just remove any
        // tile that a placed player fighter is standing on, then keep everything else.
        if (gs._terrainTilesPreloaded && gs.terrainTiles instanceof Map && gs.terrainTiles.size > 0) {
            gs._terrainTilesPreloaded = false;
            for (const f of gs.playerTeam || []) {
                gs.terrainTiles.delete(`${f.x},${f.y}`);
            }
            return;
        }

        gs.terrainTiles = new Map();

        const holeTiles = gs.holeTiles || new Set();
        const wallTiles = gs.wallTiles || new Set();

        // Collect fighter starting positions and both spawn zones to exclude from terrain
        const occupied = new Set();
        [...(gs.playerTeam || []), ...(gs.enemyTeam || [])].forEach(f => {
            occupied.add(`${f.x},${f.y}`);
        });
        const playerZone = gs.spawnZones?.player || new Set();
        const enemyZone  = gs.spawnZones?.enemy  || new Set();

        // All valid floor tiles (never place special tiles on blue/red spawn zones)
        const floorTiles = [];
        for (let y = 0; y < this.gridSize; y++) {
            for (let x = 0; x < this.gridSize; x++) {
                const k = `${x},${y}`;
                if (!holeTiles.has(k) && !wallTiles.has(k) && !occupied.has(k)
                    && !playerZone.has(k) && !enemyZone.has(k)) {
                    floorTiles.push({ x, y });
                }
            }
        }
        if (floorTiles.length === 0) return;

        // Roll terrain density for this map — varies from barren to lightly hazardous
        // 25% chance: no terrain at all; otherwise 1–2 types, 1 cluster, 1–3 tiles
        const _mapTypes     = Math.random() < 0.25 ? 0 : 1 + Math.floor(Math.random() * 2); // 0–2
        const _mapClusterCt = 1;                                                              // always 1 cluster
        const _mapClusterSz = 1 + Math.floor(Math.random() * 3);                             // 1–3 tiles
        const terrainOrder = Object.keys(TERRAIN_TYPES)
            .sort(() => Math.random() - 0.5)
            .slice(0, _mapTypes);
        // Midpoint between spawn zone centroids — hazard tiles are biased toward this
        const _pA = [...(gs.spawnZones?.player ?? [])].map(k => k.split(',').map(Number));
        const _eA = [...(gs.spawnZones?.enemy  ?? [])].map(k => k.split(',').map(Number));
        const _pmx = _pA.length ? _pA.reduce((s,t)=>s+t[0],0)/_pA.length : this.gridSize/2;
        const _pmy = _pA.length ? _pA.reduce((s,t)=>s+t[1],0)/_pA.length : this.gridSize/2;
        const _emx = _eA.length ? _eA.reduce((s,t)=>s+t[0],0)/_eA.length : this.gridSize/2;
        const _emy = _eA.length ? _eA.reduce((s,t)=>s+t[1],0)/_eA.length : this.gridSize/2;
        const _midX = (_pmx+_emx)/2, _midY = (_pmy+_emy)/2;
        for (const type of terrainOrder) {
            for (let c = 0; c < _mapClusterCt; c++) {
                // Pick a seed from tiles not yet assigned terrain
                const available = floorTiles.filter(t => !gs.terrainTiles.has(`${t.x},${t.y}`));
                if (available.length === 0) break;
                // Heal tiles unconstrained; hazards weighted toward the midpoint
                let seed;
                if (type === 'heal') {
                    seed = available[Math.floor(Math.random() * available.length)];
                } else {
                    let _tw = 0;
                    const _wts = available.map(t => { const w = 1/((Math.hypot(t.x-_midX,t.y-_midY)+0.5)**2); _tw+=w; return w; });
                    let _r = Math.random()*_tw;
                    seed = available[available.length-1];
                    for (let _i=0;_i<available.length;_i++) { _r-=_wts[_i]; if(_r<=0){seed=available[_i];break;} }
                }

                // BFS-expand cluster
                const cluster = [`${seed.x},${seed.y}`];
                const frontier = [seed];
                while (cluster.length < _mapClusterSz && frontier.length > 0) {
                    const idx = Math.floor(Math.random() * frontier.length);
                    const curr = frontier.splice(idx, 1)[0];
                    for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
                        const nx = curr.x + dx, ny = curr.y + dy;
                        const nk = `${nx},${ny}`;
                        if (nx < 0 || ny < 0 || nx >= this.gridSize || ny >= this.gridSize) continue;
                        if (holeTiles.has(nk) || wallTiles.has(nk) || occupied.has(nk)
                            || playerZone.has(nk) || enemyZone.has(nk)) continue;
                        if (cluster.includes(nk) || gs.terrainTiles.has(nk)) continue;
                        cluster.push(nk);
                        frontier.push({ x: nx, y: ny });
                        if (cluster.length >= _mapClusterSz) break;
                    }
                }
                for (const k of cluster) gs.terrainTiles.set(k, type);
            }
        }
        console.log(`[Terrain] Generated ${gs.terrainTiles.size} terrain tiles`);
    }

    /**
     * Called when a fighter finishes moving to a new tile.
     * Applies immediate step-landing effects based on terrain type.
     */
    _onFighterLand(fighter, toX, toY, fromX, fromY) {
        if (!fighter.isAlive) return;
        const gs = window.gameState;
        const terrain = gs?.terrainTiles?.get(`${toX},${toY}`);
        if (!terrain) return;

        switch (terrain) {
            case 'spikes': {
                const r = applyDamage(fighter, 2);
                this._updateFighterHPBar(fighter);
                this.effects.showTerrainDamage(fighter, 2, '#aaaaaa');
                this.effects.showTerrainLabel(fighter, 'OUCH!', '#cccccc');
                if (window.battleStats && fighter.team === 'player' && window.battleStats.playerFighters[fighter.name]) {
                    const _tp = window.battleStats.playerFighters[fighter.name];
                    _tp.terrainDamage += 2;
                    _tp.damageReceived += 2;
                    window.battleStats.teamDamageReceived += 2;
                    if (r.died) window.battleStats.alliesLost++;
                }
                if (r.died) this.effects.playDeathAnimation(fighter);
                break;
            }
            case 'fire': {
                const r = applyDamage(fighter, 1);
                this._updateFighterHPBar(fighter);
                this.effects.showTerrainDamage(fighter, 1, '#ff6600');
                this.effects.showTerrainLabel(fighter, 'BURNING!', '#ff8800');
                if (window.battleStats && fighter.team === 'player' && window.battleStats.playerFighters[fighter.name]) {
                    const _tp = window.battleStats.playerFighters[fighter.name];
                    _tp.terrainDamage += 1;
                    _tp.damageReceived += 1;
                    window.battleStats.teamDamageReceived += 1;
                    if (r.died) window.battleStats.alliesLost++;
                }
                if (r.died) { this.effects.playDeathAnimation(fighter); break; }
                if (!fighter.statusEffects) fighter.statusEffects = [];
                // Refresh burning rather than stacking
                fighter.statusEffects = fighter.statusEffects.filter(e => e.type !== 'burning');
                fighter.statusEffects.push({ type: 'burning', duration: 3, value: 1 });
                this._refreshStatusOverlay(fighter);
                break;
            }
            case 'poison': {
                if (!fighter.statusEffects) fighter.statusEffects = [];
                if (!fighter.statusEffects.find(e => e.type === 'poisoned')) {
                    fighter.statusEffects.push({ type: 'poisoned', duration: 4, value: 1 });
                    this.effects.showTerrainLabel(fighter, 'POISONED!', '#66ee66');
                    this._refreshStatusOverlay(fighter);
                }
                break;
            }
            case 'water': {
                // Drain both move and attack tally — waterlogged fighters are sluggish all round
                fighter.moveTally   = Math.max((fighter.moveTally   || 0) - 8, 0);
                fighter.attackTally = Math.max((fighter.attackTally || 0) - 3, 0);
                this.effects.showTerrainLabel(fighter, 'WADING!', '#44aaff');
                break;
            }
            // heal: no step-land effect — handled per-turn below
        }
    }

    /**
     * Tick status effects and apply standing-on terrain effects at the start of a fighter's turn.
     */
    _processTerrainEffects(fighter) {
        if (!fighter.isAlive) return;

        // Tick status effects (burning, poisoned, …)
        if (fighter.statusEffects?.length) {
            for (const effect of [...fighter.statusEffects]) {
                if (effect.duration <= 0) continue;
                const color = effect.type === 'burning' ? '#ff6600' : '#66ff44';
                const r = applyDamage(fighter, effect.value);
                this._updateFighterHPBar(fighter);
                this.updateTeamHPBars();
                this.effects.showTerrainDamage(fighter, effect.value, color);
                {
                    const _lc = effect.type === 'burning' ? 'log-fire' : 'log-poison';
                    const _lv = effect.type === 'burning' ? 'burning' : 'poisoned';
                    this._logBattle(r.died
                        ? `${this._nameSpan(fighter)} <span class="${_lc}">${_lv} to death!</span>`
                        : `${this._nameSpan(fighter)} <span class="${_lc}">${_lv}</span> for <span class="log-dmg">${effect.value}</span>`);
                }
                if (window.battleStats && fighter.team === 'player' && window.battleStats.playerFighters[fighter.name]) {
                    const _tp = window.battleStats.playerFighters[fighter.name];
                    _tp.terrainDamage += effect.value;
                    _tp.damageReceived += effect.value;
                    window.battleStats.teamDamageReceived += effect.value;
                    if (r.died) window.battleStats.alliesLost++;
                }
                effect.duration--;
                if (r.died) {
                    this.effects.playDeathAnimation(fighter);
                    fighter.statusEffects = [];
                    this._refreshStatusOverlay(fighter);
                    return;
                }
            }
            fighter.statusEffects = fighter.statusEffects.filter(e => e.duration > 0);
            // Update body overlay in case an effect just expired
            this._refreshStatusOverlay(fighter);
        }

        // Standing-on effects (fire hurts every turn; heal restores every turn)
        const gs = window.gameState;
        const terrain = gs?.terrainTiles?.get(`${fighter.x},${fighter.y}`);
        if (!terrain) return;

        if (terrain === 'fire') {
            const r = applyDamage(fighter, 1);
            this._updateFighterHPBar(fighter);
            this.updateTeamHPBars();
            this.effects.showTerrainDamage(fighter, 1, '#ff6600');
            this._logBattle(r.died
                ? `${this._nameSpan(fighter)} <span class="log-fire">burned to death!</span>`
                : `${this._nameSpan(fighter)} <span class="log-fire">fire</span> for <span class="log-dmg">1</span>`);
            if (window.battleStats && fighter.team === 'player' && window.battleStats.playerFighters[fighter.name]) {
                const _tp = window.battleStats.playerFighters[fighter.name];
                _tp.terrainDamage += 1;
                _tp.damageReceived += 1;
                window.battleStats.teamDamageReceived += 1;
                if (r.died) window.battleStats.alliesLost++;
            }
            if (r.died) this.effects.playDeathAnimation(fighter);
        } else if (terrain === 'heal' && fighter.stats.hp < fighter.stats.maxHp) {
            fighter.stats.hp = Math.min(fighter.stats.hp + 1, fighter.stats.maxHp);
            this._updateFighterHPBar(fighter);
            this.updateTeamHPBars();
            this.effects.showHeal(fighter, 1);
            this.effects.showTerrainLabel(fighter, 'HEAL', '#00ff88');
            this._logBattle(`${this._nameSpan(fighter)} <span class="log-heal">healed +1</span>`);
        } else if (terrain === 'water') {
            // Persistent tally drain while standing in water each turn
            fighter.moveTally   = Math.max((fighter.moveTally   || 0) - 4, 0);
            fighter.attackTally = Math.max((fighter.attackTally || 0) - 2, 0);
        }
    }

    /**
     * Execute an attack
     */
    async attackEnemy(attacker, target) {
        const attackType = getAttackType(attacker);
        const result = resolveAttack(attacker, target);
        
        if (!result.success) return;
        
        // Play attack effect
        await this.effects.playAttackEffect(attacker, target, attackType);

        // Record battle statistics
        const _bs = window.battleStats;
        if (_bs) {
            if (attacker.team === 'player' && _bs.playerFighters[attacker.name]) {
                const _ps = _bs.playerFighters[attacker.name];
                _ps.attacksAttempted++;
                if (result.missed) {
                    _ps.attacksMissed++;
                } else {
                    _ps.attacksHit++;
                    _ps.damageDone += result.damage;
                    _bs.teamDamageDealt += result.damage;
                    if (result.died) { _ps.kills++; _bs.enemiesKilled++; }
                }
            }
            if (!result.missed && target.team === 'player' && _bs.playerFighters[target.name]) {
                _bs.playerFighters[target.name].damageReceived += result.damage;
                _bs.teamDamageReceived += result.damage;
                if (result.died) _bs.alliesLost++;
            }
        }

        // Miss — show floating MISS text, no damage applied
        if (result.missed) {
            this.effects.showMiss(target);
            this._logBattle(`${this._nameSpan(attacker)} ${this._weaponLabel(attacker)} <span class="log-miss">missed</span> ${this._nameSpan(target)}`);
            return;
        }
        
        // Show damage
        this.effects.showDamage(target, result.damage);
        this.effects.playHitReaction(target, attacker);
        this._updateFighterHPBar(target);
        this.updateTeamHPBars();

        // Battle log — kill supersedes regular hit
        if (result.died) {
            this._logBattle(`${this._nameSpan(attacker)} ${this._weaponLabel(attacker)} <span class="log-kill">killed</span> ${this._nameSpan(target)}!`);
        } else {
            this._logBattle(`${this._nameSpan(attacker)} ${this._weaponLabel(attacker)} hit ${this._nameSpan(target)} <span class="log-dmg">${result.damage}dmg</span>`);
        }

        // ── Knockback (Battering Ram on attacker) ──────────────────────────────
        if (!result.died && attacker.skills?.knockback && attacker.skills?.meleeAttack) {
            await this._applyKnockback(attacker, target);
        }

        // ── Repulsor Vest (knockback the attacker when hit in melee) ──────────
        if (!result.died && target.skills?.repulsorVest && attacker.skills?.meleeAttack) {
            await this._applyKnockback(target, attacker);
        }

        // Handle death
        if (result.died) {
            this.effects.showKillMessage(attacker.name, target.name);
            await this.effects.playDeathAnimation(target);
        }
    }
    
    /**
     * Update DOM UI elements
     */
    updateUI() {
        const gameState = window.gameState;
        
        const pointsDisplay = document.getElementById('points-display');
        const turnDisplay = document.getElementById('turn-display');
        
        if (pointsDisplay) pointsDisplay.textContent = gameState.availablePoints;
        if (turnDisplay) turnDisplay.textContent = gameState.turnNumber;
        const leftTurnDisplay = document.getElementById('left-turn-display');
        if (leftTurnDisplay) leftTurnDisplay.textContent = gameState.turnNumber;
        
        // Button visibility
        const startBtn = document.getElementById('startBattleBtn');
        const resetBtn = document.getElementById('resetBtn');
        const generateBtn = document.getElementById('randomTeamBtn');
        
        if (startBtn && resetBtn) {
            if (gameState.phase === 'setup') {
                startBtn.style.display = 'none';
                resetBtn.style.display = 'none';
                // Disabled state during setup is managed by PlacementManager.updatePlacementUI().
                // Only force-disable here if nothing at all has been placed yet.
                if (!this.placementManager || this.placementManager.placedPlayers.size === 0) {
                    startBtn.disabled = true;
                }
                // (if some players are placed, updatePlacementUI already set the correct state)
            } else {
                startBtn.style.display = 'none';
                resetBtn.style.display = 'block';
            }
        }

        // Disable generate button if roster players are placed
        if (generateBtn) {
            const hasPlaced = this.placementManager && this.placementManager.placedPlayers.size > 0;
            generateBtn.disabled = hasPlaced;
            generateBtn.style.opacity = hasPlaced ? '0.4' : '1';
            generateBtn.title = hasPlaced ? 'Reset to use Generate (roster players are deployed)' : '';
        }
        
        // Team HP bars
        this.updateTeamHPBars();
    }
    
    updateTeamHPBars() {
        const gameState = window.gameState;
        const FIGHTER_MAX_HP = 10; // Absolute HP ceiling per fighter
        
        const playerTeam = gameState.playerTeam || [];
        const enemyTeam = gameState.enemyTeam || [];
        
        // During setup playerTeam is empty — read HP totals from the roster cards instead
        let playerHp, playerMaxHp;
        if (playerTeam.length > 0) {
            playerHp    = playerTeam.reduce((sum, f) => f.isAlive ? sum + f.stats.hp : sum, 0);
            playerMaxHp = playerTeam.length * FIGHTER_MAX_HP;
        } else {
            let numCards = 0;
            let hpSum = 0;
            document.querySelectorAll('#roster-slots .roster-player-card .stat-bar').forEach((bar, i) => {
                // stat-bars appear in groups of 5 per card: HP(0), DMG(1), MSPD(2), ASPD(3), RNG(4)
                if (i % 5 === 0) {
                    numCards++;
                    hpSum += parseInt(bar.dataset.value || '0', 10) || 0;
                }
            });
            playerHp    = hpSum;
            playerMaxHp = numCards * FIGHTER_MAX_HP;
        }
        const enemyHp = enemyTeam.reduce((sum, f) => f.isAlive ? sum + f.stats.hp : sum, 0);
        const enemyMaxHp = enemyTeam.length * FIGHTER_MAX_HP;
        
        const playerBar = document.getElementById('playerHpBar');
        const playerVal = document.getElementById('playerHpValue');
        const enemyBar = document.getElementById('enemyHpBar');
        const enemyVal = document.getElementById('enemyHpValue');
        
        if (playerBar && playerBar.parentElement && enemyBar && enemyBar.parentElement) {
            const referenceMaxHp = Math.max(playerMaxHp, enemyMaxHp, 1);
            const playerOuter = playerBar.parentElement;
            const enemyOuter = enemyBar.parentElement;
            
            const cssMaxHeight = 200; // Half of original
            const playerOuterHeight = Math.max((playerMaxHp / referenceMaxHp) * cssMaxHeight, 20);
            const enemyOuterHeight = Math.max((enemyMaxHp / referenceMaxHp) * cssMaxHeight, 20);
            
            playerOuter.style.height = Math.round(playerOuterHeight) + 'px';
            enemyOuter.style.height = Math.round(enemyOuterHeight) + 'px';
            
            const playerPct = playerMaxHp > 0 ? Math.max(0, Math.min(1, playerHp / playerMaxHp)):0;
            const enemyPct = enemyMaxHp > 0 ? Math.max(0, Math.min(1, enemyHp / enemyMaxHp)) : 0;
            
            playerBar.style.height = Math.max(1, Math.round(playerOuterHeight * playerPct)) + 'px';
            enemyBar.style.height = Math.max(1, Math.round(enemyOuterHeight * enemyPct)) + 'px';
        }
        
        if (playerVal) playerVal.textContent = playerMaxHp > 0 ? `${playerHp}/${playerMaxHp}` : '0/0';
        if (enemyVal) enemyVal.textContent = enemyMaxHp > 0 ? `${enemyHp}/${enemyMaxHp}` : '0/0';

        // Points spent displays — count only purchased cost: 3 per fighter + item costs
        // (f.totalCost from computeCost() also charges for random HP/speed, which aren't purchased)
        const spentCost = (fighters) => fighters.reduce((sum, f) =>
            sum + FIGHTER_COST + f.items.reduce((is, id) => is + (ITEM_DEFS[id]?.cost || 0), 0), 0);
        const playerPtsEl = document.getElementById('playerPtsDisplay');
        const enemyPtsEl = document.getElementById('enemyPtsDisplay');
        const enemyTotal = spentCost(enemyTeam);
        if (enemyPtsEl && enemyTotal > 0) enemyPtsEl.textContent = enemyTotal + ' pts';
        // During battle use playerTeam; during setup sum the roster card point labels
        let playerTotal = 0;
        if (playerTeam.length > 0) {
            playerTotal = spentCost(playerTeam);
        } else {
            document.querySelectorAll('.roster-player-card .point-value').forEach(el => {
                playerTotal += parseInt(el.textContent || '0', 10) || 0;
            });
        }
        if (playerPtsEl) playerPtsEl.textContent = playerTotal + ' pts';
    }
    
    /**
     * Toggle fullscreen mode
     */
    toggleFullscreen() {
        if (this.scale.isFullscreen) {
            this.scale.stopFullscreen();
        } else {
            this.scale.startFullscreen();
        }
    }
    

    

    
    setupDragAndDrop() {
        const canvas = this.game.canvas;
        
        console.log('[BattleScene] Setting up drag-and-drop on canvas element:', canvas);
        
        // --- HTML Roster Drag Preview State ---
        let htmlDragPreview = null;
        let htmlDragHighlight = null;
        let htmlDragPlayerData = null;

        // Handle dragover on canvas (for HTML roster drag)
        canvas.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            // Allow dragging anytime battle is not running
            if (this.placementManager && !this.battleRunning) {
                // Try to parse playerData from drag event
                if (!htmlDragPlayerData) {
                    try {
                        const dataStr = e.dataTransfer.getData('text/plain');
                        if (dataStr) {
                            const data = JSON.parse(dataStr);
                            if (data.playerData) htmlDragPlayerData = data.playerData;
                        }
                    } catch {}
                }
                if (!htmlDragPlayerData) return;
                // Convert mouse to Phaser world
                const rect = canvas.getBoundingClientRect();
                const canvasX = e.clientX - rect.left;
                const canvasY = e.clientY - rect.top;
                const pointer = this.input.activePointer;
                const camera = this.cameras.main;
                const scaleX = camera.width / rect.width;
                const scaleY = camera.height / rect.height;
                const cameraX = canvasX * scaleX;
                const cameraY = canvasY * scaleY;
                pointer.x = cameraX;
                pointer.y = cameraY;
                pointer.updateWorldPoint(camera);
                // Grid position — pointer is at the tile's visual center (tileH/2 below top-vertex)
                // so subtract tileH/2 from world Y to map correctly to the top-vertex-based grid
                const tileH = (this.cellSize / 2) * CELL_SIZE_SCALE;
                const gridPos = this.worldToGridCoords(pointer.worldX, pointer.worldY - tileH / 2);
                const iso = toIsometric(gridPos.x, gridPos.y);
                const gridOriginX = this._lastGridOriginX || 0;
                const gridOriginY = this._lastGridOriginY || 0;
                const px = gridOriginX + iso.x * CELL_SIZE_SCALE;
                const py = gridOriginY + iso.y * CELL_SIZE_SCALE;
                // Draw green highlight
                if (htmlDragHighlight) htmlDragHighlight.destroy();
                htmlDragHighlight = this.add.graphics();
                htmlDragHighlight.fillStyle(0x00ff00, 0.3);
                htmlDragHighlight.lineStyle(2, 0x00ff00, 0.8);
                htmlDragHighlight.beginPath();
                htmlDragHighlight.moveTo(px, py + tileH / 2 - tileH / 2);
                htmlDragHighlight.lineTo(px + (this.cellSize / 2) * CELL_SIZE_SCALE, py + tileH / 2);
                htmlDragHighlight.lineTo(px, py + tileH / 2 + tileH / 2);
                htmlDragHighlight.lineTo(px - (this.cellSize / 2) * CELL_SIZE_SCALE, py + tileH / 2);
                htmlDragHighlight.closePath();
                htmlDragHighlight.fillPath();
                htmlDragHighlight.strokePath();
                // Draw translucent preview (face only)
                if (htmlDragPreview) htmlDragPreview.destroy();
                if (htmlDragPlayerData.faceData) {
                    let faceKey = `html_drag_face_preview`;
                    if (!this.textures.exists(faceKey)) {
                        const img = new window.Image();
                        img.src = htmlDragPlayerData.faceData;
                        img.onload = () => {
                            const canvasTexture = this.textures.createCanvas(faceKey, img.width, img.height);
                            if (canvasTexture && canvasTexture.context) {
                                canvasTexture.context.drawImage(img, 0, 0);
                                canvasTexture.refresh();
                            }
                        };
                    }
                    if (this.textures.exists(faceKey)) {
                        htmlDragPreview = this.add.image(px, py, faceKey);
                        htmlDragPreview.setDisplaySize(56, 56);
                        htmlDragPreview.setAlpha(0.5);
                        htmlDragPreview.setOrigin(0.5, 1.0);
                        htmlDragPreview.y += 28;
                    }
                }
            }
        });

        // Clean up preview/highlight on dragleave or drop
        canvas.addEventListener('dragleave', () => {
            if (htmlDragPreview) { htmlDragPreview.destroy(); htmlDragPreview = null; }
            if (htmlDragHighlight) { htmlDragHighlight.destroy(); htmlDragHighlight = null; }
            htmlDragPlayerData = null;
        });
        canvas.addEventListener('drop', () => {
            if (htmlDragPreview) { htmlDragPreview.destroy(); htmlDragPreview = null; }
            if (htmlDragHighlight) { htmlDragHighlight.destroy(); htmlDragHighlight = null; }
            htmlDragPlayerData = null;
        });
        
        // Handle drop on canvas
        canvas.addEventListener('drop', (e) => {
            e.preventDefault();
            
            console.log('[BattleScene] Drop event triggered on canvas');
            
            const dataStr = e.dataTransfer.getData('text/plain');
            console.log('[BattleScene] Drop data string:', dataStr);
            
            if (!dataStr) {
                console.warn('[BattleScene] No data in drop event');
                return;
            }
            
            try {
                const data = JSON.parse(dataStr);
                console.log('[BattleScene] Parsed drop data:', data);
                
                // Check if this is a player drag from roster
                if (data.playerIndex !== undefined && data.playerData) {
                    // Compute world coordinates directly from drop event position
                    // (avoids stale pointer.worldX/Y from dragover)
                    const rect = canvas.getBoundingClientRect();
                    const canvasX = e.clientX - rect.left;
                    const canvasY = e.clientY - rect.top;
                    const camera = this.cameras.main;
                    const scaleX = camera.width / rect.width;
                    const scaleY = camera.height / rect.height;
                    const camX = canvasX * scaleX;
                    const camY = canvasY * scaleY;
                    const worldX = camera.scrollX + camX / camera.zoom;
                    const worldY = camera.scrollY + camY / camera.zoom;

                    console.log(`[BattleScene] Drop at client (${Math.round(e.clientX)},${Math.round(e.clientY)}) -> world (${Math.round(worldX)},${Math.round(worldY)})`);
                    
                    // Make sure placement manager has the data (in case drag didn't trigger)
                    if (this.placementManager) {
                        this.placementManager.draggedPlayerIndex = data.playerIndex;
                        this.placementManager.draggedPlayerData = data.playerData;
                    }
                    
                    // Convert to grid coordinates.
                    // Mouse drops at the tile's visual center (tileH/2 below the top-vertex),
                    // so subtract tileH/2 to align with the top-vertex-based grid system.
                    const dropTileH = (this.cellSize / 2) * CELL_SIZE_SCALE;
                    const gridPos = this.worldToGridCoords(worldX, worldY - dropTileH / 2);
                    
                    console.log(`[BattleScene] Drop world (${Math.round(worldX)},${Math.round(worldY)}) -> grid (${gridPos.x},${gridPos.y})`);
                    console.log(`[BattleScene] Placing player:`, data.playerData.name);
                    
                    // Attempt to place the player
                    const success = this.placementManager.dropPlayerOnBoard(gridPos.x, gridPos.y);
                    
                    if (success) {
                        // Redraw the scene to show placed player
                        this.drawPlacedPlayers();
                        this.updateUI(); // update generate button disabled state
                        console.log(`[BattleScene] Successfully placed player at (${gridPos.x}, ${gridPos.y})`);
                    } else {
                        console.warn(`[BattleScene] Failed to place player at (${gridPos.x}, ${gridPos.y})`);
                    }
                } else {
                    console.warn('[BattleScene] Drop data missing playerIndex or playerData');
                }
            } catch (err) {
                console.error('[BattleScene] Error parsing drop data:', err);
            }
        });
        
        console.log('[BattleScene] Drag-and-drop setup complete');
    }
    
    /**
     * Convert canvas pixel coordinates to grid coordinates (for DOM drag events)
     */
    screenToGridCoords(screenX, screenY) {
        // screenX and screenY are in actual canvas pixels (from clientX - rect.left, etc)
        // We need to convert to Phaser's world coordinate space
        
        // Get the actual canvas element size vs game size
        const canvas = this.game.canvas;
        const camera = this.cameras.main;
        const scaleX = camera.width / canvas.clientWidth;
        const scaleY = camera.height / canvas.clientHeight;
        
        // Convert screen coords to camera coords
        const cameraX = screenX * scaleX;
        const cameraY = screenY * scaleY;
        
        // Convert camera coords to world coords (divide by zoom, add scroll)
        const worldX = cameraX / camera.zoom + camera.scrollX;
        const worldY = cameraY / camera.zoom + camera.scrollY;
        
        // Get grid origin (in world space)
        const gridOriginX = this._lastGridOriginX || 0;
        const gridOriginY = this._lastGridOriginY || 0;
        
        // Get position relative to grid origin
        const relX = worldX - gridOriginX;
        const relY = worldY - gridOriginY;
        
        // Reverse isometric transformation
        // Forward: isoX = (gridX - gridY) * cellSize/2, isoY = (gridX + gridY) * cellSize/4
        // Reverse: gridX = (isoX / (cellSize/2) + isoY / (cellSize/4)) / 2
        //          gridY = (isoY / (cellSize/4) - isoX / (cellSize/2)) / 2
        const cellSize = this.cellSize;
        const scale = CELL_SIZE_SCALE;
        const halfCell = (cellSize * scale) / 2;
        const quarterCell = (cellSize * scale) / 4;
        
        const gridX = Math.floor((relX / halfCell + relY / quarterCell) / 2);
        const gridY = Math.floor((relY / quarterCell - relX / halfCell) / 2);
        
        console.log(`[screenToGridCoords] screen(${Math.round(screenX)},${Math.round(screenY)}) -> camera(${Math.round(cameraX)},${Math.round(cameraY)}) -> world(${Math.round(worldX)},${Math.round(worldY)}) -> rel(${Math.round(relX)},${Math.round(relY)}) -> grid(${gridX},${gridY})`);
        
        return { x: gridX, y: gridY };
    }
    
    /**
     * Convert Phaser world coordinates to grid coordinates (for pointer events)
     */
    worldToGridCoords(worldX, worldY) {
        // worldX and worldY are already in Phaser world space
        
        // Get grid origin (in world space)
        const gridOriginX = this._lastGridOriginX || 0;
        const gridOriginY = this._lastGridOriginY || 0;
        
        // Tile diamond top-vertex is at (gridOriginX + iso.x * CELL_SIZE_SCALE, gridOriginY + iso.y * CELL_SIZE_SCALE)
        // The visual center is tileH/2 below that, but containers and placements use the top-vertex position.
        // So we invert without any Y offset.
        const relX = worldX - gridOriginX;
        const relY = worldY - gridOriginY;
        
        // Divide by CELL_SIZE_SCALE to get iso coordinates
        const isoX = relX / CELL_SIZE_SCALE;
        const isoY = relY / CELL_SIZE_SCALE;
        
        // Use the fromIsometric function from geometry.js
        const gridPos = fromIsometric(isoX, isoY);
        
        // Round to nearest tile for accuracy
        return { 
            x: Math.round(gridPos.x), 
            y: Math.round(gridPos.y) 
        };
    }
    
    /**
     * Highlight the tile being hovered during placement
     */
    highlightHoveredTile(gridPos) {
        highlightHoveredTile(this, gridPos);
    }
    
    drawPlacedPlayers() {
        // Clear any existing placement sprites
        if (this.placementSprites) {
            this.placementSprites.forEach(sprite => sprite.destroy());
        }
        this.placementSprites = [];
        if (!this.placementManager) return;
        const placements = this.placementManager.getAllPlacements();
        const gridOriginX = this._lastGridOriginX || 0;
        const gridOriginY = this._lastGridOriginY || 0;
        const faceSize = this.cellSize * FIGHTER_FACE_SIZE_MULTIPLIER * CELL_SIZE_SCALE;
        const handXOffset = this.cellSize * HAND_OFFSET_MULTIPLIER * CELL_SIZE_SCALE;
        const handYOffset = this.cellSize * HAND_Y_OFFSET_MULTIPLIER * CELL_SIZE_SCALE;
        const handRadius = this.cellSize * HAND_RADIUS_MULTIPLIER * CELL_SIZE_SCALE;

        // Track drag state for preview
        let previewContainer = null;
        let previewHighlight = null;
        const draggingPlayer = this._draggingPlayer;
        const pointer = this.input.activePointer;

        placements.forEach(placement => {
            const { x, y, data, playerIndex } = placement;
            const iso = toIsometric(x, y);
            const worldX = gridOriginX + iso.x * CELL_SIZE_SCALE;
            const worldY = gridOriginY + iso.y * CELL_SIZE_SCALE;

            // Container for full player visuals
            const container = this.add.container(worldX, worldY);
            container.setSize(faceSize, faceSize * 1.5);
            container.setInteractive(new Phaser.Geom.Rectangle(-faceSize/2, -faceSize, faceSize, faceSize*1.5), Phaser.Geom.Rectangle.Contains);
            container.playerIndex = playerIndex;

            // Underlay (blue tile)
            const baseColor = COLORS.PLAYER_TEAM;
            const alpha = 0.5;
            const tileW = this.cellSize * CELL_SIZE_SCALE;
            const tileH = (this.cellSize / 2) * CELL_SIZE_SCALE;
            const underlay = this.add.graphics();
            underlay.fillStyle(baseColor, alpha);
            underlay.lineStyle(2, 0x222222, 0.7);
            underlay.y += tileH / 2;
            underlay.beginPath();
            underlay.moveTo(0, -tileH / 2);
            underlay.lineTo(tileW / 2, 0);
            underlay.lineTo(0, tileH / 2);
            underlay.lineTo(-tileW / 2, 0);
            underlay.closePath();
            underlay.fillPath();
            underlay.strokePath();
            container.add(underlay);

            // Face (ensure faceData is loaded)
            let faceKey = `placement_face_${playerIndex}`;
            if (data.faceData && !this.textures.exists(faceKey)) {
                const img = new window.Image();
                img.src = data.faceData;
                img.onload = () => {
                    const canvasTexture = this.textures.createCanvas(faceKey, img.width, img.height);
                    if (canvasTexture && canvasTexture.context) {
                        canvasTexture.context.drawImage(img, 0, 0);
                        canvasTexture.refresh();
                        this.drawPlacedPlayers();
                    }
                };
            }
            if (this.textures.exists(faceKey)) {
                const sprite = this.add.image(0, 0, faceKey);
                sprite.setDisplaySize(faceSize, faceSize);
                sprite.setOrigin(0.5, 1.0);
                sprite.y = faceSize / 2;
                container.add(sprite);
            } else {
                // fallback: colored circle
                const fallback = this.add.circle(0, faceSize/4, faceSize/2, 0x8888ff, 0.7);
                container.add(fallback);
            }

            // Hands
            const handsGraphics = this.add.graphics();
            handsGraphics.fillStyle(COLORS.HAND_COLOR, 1);
            handsGraphics.lineStyle(1.5, 0x000000, 1);
            handsGraphics.fillCircle(-handXOffset, handYOffset, handRadius);
            handsGraphics.strokeCircle(-handXOffset, handYOffset, handRadius);
            handsGraphics.fillCircle(handXOffset, handYOffset, handRadius);
            handsGraphics.strokeCircle(handXOffset, handYOffset, handRadius);
            container.add(handsGraphics);

            // Items
            if (data.items && data.items.length > 0) {
                const handWeapons = { basicGun: '🔫', brassKnuckles: '👊' };
                const handWeaponId = data.items.find(id => handWeapons[id]);
                if (handWeaponId === 'basicGun') {
                    const gunText = this.add.text(-handXOffset, handYOffset, '🔫', {
                        fontSize: '16px', stroke: '#000000', strokeThickness: 2
                    });
                    gunText.setOrigin(0.5);
                    container.add(gunText);
                } else if (handWeaponId === 'brassKnuckles') {
                    const kSize = Math.round(handRadius * 2.2) + 'px';
                    [[-handXOffset, handYOffset], [handXOffset, handYOffset]].forEach(([x, y]) => {
                        const k = this.add.text(x, y, '👊', { fontSize: kSize, stroke: '#000000', strokeThickness: 1.2 });
                        k.setOrigin(0.5);
                        container.add(k);
                    });
                }
                // Badge row: non-hand items shown as small icons above the face
                const badgeItems = data.items.filter(id => !handWeapons[id]);
                badgeItems.forEach((itemId, i) => {
                    const icon = ITEM_DEFS[itemId] ? ITEM_DEFS[itemId].icon : '';
                    if (!icon) return;
                    const bx = (i - (badgeItems.length - 1) / 2) * 10;
                    const badge = this.add.text(bx, -faceSize / 2 - 4, icon, {
                        fontSize: '8px', stroke: '#000000', strokeThickness: 1
                    });
                    badge.setOrigin(0.5);
                    container.add(badge);
                });
            }

            // Name
            const nameText = this.add.text(0, faceSize / 2 + 5, data.name || '?', {
                fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
                fontSize: '7px',
                fontStyle: '',
                fontWeight: '300',
                color: '#ffffff',
                stroke: '',
                strokeThickness: 0,
                resolution: 4,
                padding: { left: 0, right: 0, top: 0, bottom: 0 },
                shadow: null
            });
            nameText.setOrigin(0.5);
            container.add(nameText);

            // HP bar (always full in placement)
            const barWidth = faceSize * 0.5;
            const barHeight = 1.5;
            const barY = faceSize / 2 + 10;
            const barGraphics = this.add.graphics();
            barGraphics.fillStyle(0x1a1a1a, 1);
            barGraphics.fillRect(-barWidth / 2, barY, barWidth, barHeight);
            barGraphics.fillStyle(0x00ff00, 1);
            barGraphics.fillRect(-barWidth / 2, barY, barWidth, barHeight);
            container.add(barGraphics);

            // Drag events for container
            container.setInteractive({ draggable: true, useHandCursor: true });
            container.on('dragstart', (pointer) => {
                this._draggingPlayer = playerIndex;
                this._dragStart = { x, y };
                container.setAlpha(0.7);
            });
            container.on('drag', (pointer, dragX, dragY) => {
                container.x = dragX;
                container.y = dragY;
                // Show preview highlight and preview container
                if (previewHighlight) previewHighlight.destroy();
                if (previewContainer) previewContainer.destroy();
                // Calculate grid position
                const gridPos = this.worldToGridCoords(dragX, dragY);
                const iso = toIsometric(gridPos.x, gridPos.y);
                const px = gridOriginX + iso.x * CELL_SIZE_SCALE;
                const py = gridOriginY + iso.y * CELL_SIZE_SCALE;
                // Green highlight
                const tileH = (this.cellSize / 2) * CELL_SIZE_SCALE;
                previewHighlight = this.add.graphics();
                previewHighlight.fillStyle(0x00ff00, 0.3);
                previewHighlight.lineStyle(2, 0x00ff00, 0.8);
                previewHighlight.beginPath();
                previewHighlight.moveTo(px, py + tileH / 2 - tileH / 2);
                previewHighlight.lineTo(px + (this.cellSize / 2) * CELL_SIZE_SCALE, py + tileH / 2);
                previewHighlight.lineTo(px, py + tileH / 2 + tileH / 2);
                previewHighlight.lineTo(px - (this.cellSize / 2) * CELL_SIZE_SCALE, py + tileH / 2);
                previewHighlight.closePath();
                previewHighlight.fillPath();
                previewHighlight.strokePath();
                // Translucent preview
                previewContainer = this.add.container(px, py);
                previewContainer.setAlpha(0.5);
                // Copy visuals from container (face, hands, items, etc)
                container.iterate(child => {
                    if (child.texture) {
                        const img = this.add.image(child.x, child.y, child.texture.key);
                        img.setDisplaySize(child.displayWidth, child.displayHeight);
                        img.setOrigin(child.originX, child.originY);
                        previewContainer.add(img);
                    } else if (child instanceof Phaser.GameObjects.Text) {
                        const txt = this.add.text(child.x, child.y, child.text, child.style);
                        txt.setOrigin(child.originX, child.originY);
                        previewContainer.add(txt);
                    } else if (child instanceof Phaser.GameObjects.Graphics) {
                        // Not easily cloneable, skip for preview
                    }
                });
            });
            container.on('dragend', (pointer) => {
                const gridPos = this.worldToGridCoords(container.x, container.y);
                const moved = gridPos.x !== x || gridPos.y !== y;
                if (moved && this.placementManager.repositionPlayer(playerIndex, gridPos.x, gridPos.y)) {
                    if (this.placementManager.scene && this.placementManager.scene.drawPlacedPlayers) {
                        this.placementManager.scene.drawPlacedPlayers();
                    }
                    console.log(`[BattleScene] Drag-repositioned player ${playerIndex} to (${gridPos.x}, ${gridPos.y})`);
                } else if (moved) {
                    // Snap back if invalid
                    container.x = worldX;
                    container.y = worldY;
                }
                container.setAlpha(1);
                if (previewHighlight) previewHighlight.destroy();
                if (previewContainer) previewContainer.destroy();
                this._draggingPlayer = undefined;
                this._dragStart = undefined;
            });

            this.placementSprites.push(container);
        });
        this.input.setDraggable && this.placementSprites.forEach(sprite => {
            if (sprite.input && sprite.input.draggable) this.input.setDraggable(sprite, true);
        });
        console.log(`[BattleScene] Drew ${placements.length} placed players`);
    }

    // ── Static fighter hover tooltip ──────────────────────────────────────────
    static _ensureFighterTooltip() {
        if (document.getElementById('fighter-tooltip')) return;
        const tip = document.createElement('div');
        tip.id = 'fighter-tooltip';
        tip.style.cssText = [
            'position:fixed','z-index:99998','pointer-events:none','display:none',
            'background:rgba(8,12,20,0.97)','border:1px solid #444','border-radius:4px',
            'padding:4px 7px','min-width:220px','max-width:300px',
            'box-shadow:0 3px 14px rgba(0,0,0,0.85)','font-family:Inter,sans-serif'
        ].join(';');
        document.body.appendChild(tip);
    }

    static _showFighterTooltip(fighter) {
        BattleScene._ensureFighterTooltip();
        const tip = document.getElementById('fighter-tooltip');
        const teamColor = fighter.team === 'player' ? '#4af' : '#f74';
        const hpRatio   = fighter.stats.hp / fighter.stats.maxHp;
        const hpColor   = hpRatio > 0.5 ? '#4d4' : hpRatio > 0.25 ? '#fa4' : '#f44';

        const itemDefsRef = window._itemDefsRef || {};

        // Tally item bonuses to split bars into base (colored) + bonus (yellow) portions
        let itemDmgBonus = 0, itemRngBonus = 0, itemIntBonus = 0, melee = true;
        (fighter.items || []).forEach(id => {
            const def = itemDefsRef[id];
            if (!def || !def.statBonuses) return;
            if (def.statBonuses.dmg) itemDmgBonus += def.statBonuses.dmg;
            if (def.statBonuses.rng) itemRngBonus += def.statBonuses.rng;
            if (def.statBonuses.int) itemIntBonus += def.statBonuses.int;
            if (def.replacesMelee)   melee = false;
        });
        const baseDmg = Math.max(0, fighter.stats.damage - itemDmgBonus);
        const baseRng = melee ? 1 : 0; // gun replaces melee base range
        const baseInt = Math.max(0, (fighter.stats.intelligence || 5) - itemIntBonus);

        // Stat bar — base portion in baseColor, item bonus in yellow (#ffc400)
        const MAX = { hp: 10, mspd: 10, aspd: 10, dmg: 6, rng: 4, int: 13 };
        const mkBar = (label, base, bonus, max, baseColor) => {
            const basePct  = Math.round(Math.min(base  / max, 1) * 100);
            const bonusPct = Math.round(Math.min(bonus / max, 1) * 100);
            const emptyPct = Math.max(0, 100 - basePct - bonusPct);
            return `<div style="display:flex;align-items:center;gap:3px;margin-bottom:2px;">
                <span style="font-size:7px;color:#666;width:22px;text-align:right;letter-spacing:.3px;">${label}</span>
                <div style="flex:1;height:4px;background:#181818;border-radius:1px;overflow:hidden;display:flex;">
                    <div style="width:${basePct}%;background:${baseColor};height:100%;"></div>
                    <div style="width:${bonusPct}%;background:#ffc400;height:100%;"></div>
                    <div style="width:${emptyPct}%;height:100%;"></div>
                </div>
                <span style="font-size:7px;color:#aaa;width:${bonus > 0 ? '26px' : '14px'};text-align:left;">${bonus > 0 ? `${base}+<span style="color:#ffc400;">${bonus}</span>` : base + bonus}</span>
            </div>`;
        };

        // HP bar: current hp (colored) + lost hp (dimmed) + empty
        const hpCurPct   = Math.round(Math.min(fighter.stats.hp    / MAX.hp, 1) * 100);
        const hpMaxPct   = Math.round(Math.min(fighter.stats.maxHp / MAX.hp, 1) * 100);
        const hpLostPct  = Math.max(0, hpMaxPct - hpCurPct);
        const hpEmptyPct = Math.max(0, 100 - hpMaxPct);
        const hpBar = `<div style="display:flex;align-items:center;gap:3px;margin-bottom:2px;">
            <span style="font-size:7px;color:#666;width:22px;text-align:right;letter-spacing:.3px;">HP</span>
            <div style="flex:1;height:4px;background:#181818;border-radius:1px;overflow:hidden;display:flex;">
                <div style="width:${hpCurPct}%;background:${hpColor};height:100%;"></div>
                <div style="width:${hpLostPct}%;background:#3a2020;height:100%;"></div>
                <div style="width:${hpEmptyPct}%;height:100%;"></div>
            </div>
            <span style="font-size:7px;color:#aaa;width:24px;text-align:left;">${fighter.stats.hp}/${fighter.stats.maxHp}</span>
        </div>`;

        // Right panel — items list
        const items = fighter.items || [];
        const itemsHTML = items.length
            ? items.map(id => {
                const def = itemDefsRef[id];
                if (!def) return `<div style="font-size:7px;color:#888;">${id}</div>`;
                return `<div style="font-size:8px;display:flex;align-items:center;gap:2px;line-height:1.6;">`
                     + `<span style="font-size:9px;">${def.icon}</span><span style="color:#bbd;">${def.name}</span></div>`;
              }).join('')
            : `<div style="font-size:7px;color:#444;font-style:italic;line-height:1.8;">No items</div>`;

        // Ability pills
        const sk = fighter.skills || {};
        const pills = [];
        if (sk.rangedAttack)                   pills.push(['Ranged',  '#48f']);
        else                                    pills.push(['Melee',   '#f64']);
        if (sk.pierceAttack)                   pills.push(['Pierce',  '#a8f']);
        if ((sk.multipleProjectiles||1) > 1)   pills.push([`${sk.multipleProjectiles}× shots`, '#68f']);
        if ((sk.aoeRadius||0) > 0)             pills.push([`AoE ${sk.aoeRadius}`, '#f84']);
        if ((sk.shield||0) > 0)                pills.push([`Armor ${sk.shield}`, '#8cf']);
        if (sk.diagonalMelee)                  pills.push(['Diag',   '#6d8']);
        const pillsHTML = pills.map(([txt, col]) =>
            `<span style="display:inline-block;background:rgba(0,0,0,.4);border:1px solid ${col}55;border-radius:2px;`+
            `padding:0 3px;font-size:7px;color:${col};margin:1px 1px 0 0;">${txt}</span>`
        ).join('');

        tip.innerHTML =
            `<div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:3px;">
                <span style="font-size:10px;font-weight:700;color:${teamColor};">${fighter.name}</span>
                <span style="font-size:7px;color:#444;letter-spacing:1px;text-transform:uppercase;">${fighter.team}</span>
            </div>
            <div style="display:flex;gap:5px;">
                <div style="flex:1.15;">
                    ${hpBar}
                    ${mkBar('MSPD', fighter.stats.moveSpeed,   0, MAX.mspd, '#3bf')}
                    ${mkBar('ASPD', fighter.stats.attackSpeed, 0, MAX.aspd, '#6ef')}
                    ${mkBar('INT',  baseInt,                   itemIntBonus, MAX.int,  '#ffe066')}
                </div>
                <div style="width:1px;background:#1e1e1e;flex-shrink:0;"></div>
                <div style="flex:.85;padding-left:1px;">
                    ${itemsHTML}
                    <div style="margin-top:3px;">${pillsHTML}</div>
                </div>
            </div>`;

        tip.style.display = 'block';
        BattleScene._positionFighterTooltip();
    }

    static _positionFighterTooltip() {
        const tip = document.getElementById('fighter-tooltip');
        if (!tip || tip.style.display === 'none') return;
        const mp = BattleScene._mousePos || { x: 0, y: 0 };
        const x = mp.x + 14;
        const y = mp.y + 14;
        tip.style.left = Math.min(x, window.innerWidth  - tip.offsetWidth  - 8) + 'px';
        tip.style.top  = Math.min(y, window.innerHeight - tip.offsetHeight - 8) + 'px';
    }

    static _hideFighterTooltip() {
        const tip = document.getElementById('fighter-tooltip');
        if (tip) tip.style.display = 'none';
    }
}
