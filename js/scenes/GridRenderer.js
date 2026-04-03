// GridRenderer.js
// Contains grid rendering and highlight logic for BattleScene

import { CELL_SIZE_SCALE, COLORS, TERRAIN_TYPES } from '../config/gameConfig.js';
import { toIsometric } from '../utils/geometry.js';

export function drawGrid(scene) {
    // Clean up terrain FX from previous draw
    if (scene._terrainParticles) {
        scene._terrainParticles.forEach(obj => { try { obj.destroy(); } catch(e) {} });
    }
    scene._terrainParticles = [];

    // Use the actual camera/canvas dimensions for centering
    const canvasWidth = scene.cameras.main.width / scene.cameras.main.zoom;
    const canvasHeight = scene.cameras.main.height / scene.cameras.main.zoom;
    const gridPixelWidth = scene.gridSize * scene.cellSize * CELL_SIZE_SCALE;
    const gridPixelHeight = scene.gridSize * (scene.cellSize / 2) * CELL_SIZE_SCALE;
    const centerTile = { x: (scene.gridSize - 1) / 2, y: (scene.gridSize - 1) / 2 };
    const isoCenter = toIsometric(centerTile.x, centerTile.y);
    const offsetX = 265;
    const offsetY = 120;
    const gridOriginX = (canvasWidth / 2) - isoCenter.x * CELL_SIZE_SCALE + offsetX;
    const gridOriginY = (canvasHeight / 2) - isoCenter.y * CELL_SIZE_SCALE + offsetY;
    scene._lastGridOriginX = gridOriginX;
    scene._lastGridOriginY = gridOriginY;
    console.log(`[drawGrid] World size: ${Math.round(canvasWidth)}x${Math.round(canvasHeight)}, Grid origin: (${Math.round(gridOriginX)},${Math.round(gridOriginY)})`);
    const graphics = scene.add.graphics();
    graphics.setDepth(0); // Ensure grid is always at the bottom
    // Clean up wall block graphics from previous draw
    if (scene._wallBlockGraphics) {
        scene._wallBlockGraphics.forEach(wg => wg.destroy());
    }
    scene._wallBlockGraphics = [];
    const holeTiles = window.gameState?.holeTiles || new Set();
    const wallTiles = window.gameState?.wallTiles || new Set();
    for (let gridY = 0; gridY < scene.gridSize; gridY++) {
        for (let gridX = 0; gridX < scene.gridSize; gridX++) {
            // Skip hole tiles — leave them as transparent void
            if (holeTiles.has(`${gridX},${gridY}`)) continue;

            const iso = toIsometric(gridX, gridY);
            const x = gridOriginX + iso.x * CELL_SIZE_SCALE;
            const y = gridOriginY + iso.y * CELL_SIZE_SCALE;
            // Color tiles by spawn zone (Sets of 'x,y' strings)
            const sz = window.gameState?.spawnZones;
            const tileKey = `${gridX},${gridY}`;
            const inPlayer = sz?.player?.has(tileKey);
            const inEnemy  = sz?.enemy?.has(tileKey);
            const isWall   = wallTiles.has(tileKey);
            let fillColor, alpha;
            if (isWall) {
                fillColor = 0x5a5248; // base stone color for wall floor
                alpha = 1.0;
            } else if (inPlayer) {
                fillColor = COLORS.PLAYER_ZONE;
                alpha = 0.45;
            } else if (inEnemy) {
                fillColor = COLORS.ENEMY_ZONE;
                alpha = 0.45;
            } else {
                fillColor = COLORS.NEUTRAL_TILE;
                alpha = 0.9;
            }
            graphics.fillStyle(fillColor, alpha);
            const tileH = (scene.cellSize / 2) * CELL_SIZE_SCALE;
            const hw = (scene.cellSize / 2) * CELL_SIZE_SCALE;
            const cx = x;
            const cy = y + tileH / 2;
            graphics.beginPath();
            graphics.moveTo(cx, cy - tileH / 2);
            graphics.lineTo(cx + hw, cy);
            graphics.lineTo(cx, cy + tileH / 2);
            graphics.lineTo(cx - hw, cy);
            graphics.closePath();
            graphics.fillPath();
            graphics.lineStyle(1, COLORS.GRID_LINE, 1);
            graphics.strokePath();

            // Terrain overlay — paint the full tile diamond with the terrain colour
            const terrainTiles = window.gameState?.terrainTiles;
            const terrainType = terrainTiles?.get(tileKey);
            if (terrainType && TERRAIN_TYPES[terrainType]) {
                const tt = TERRAIN_TYPES[terrainType];
                if (terrainType === 'fire') {
                    graphics.fillStyle(0x1a0400, 0.90);
                } else if (terrainType === 'spikes') {
                    graphics.fillStyle(0x2e2e38, 0.92);
                } else {
                    graphics.fillStyle(tt.color, tt.alpha);
                }
                graphics.beginPath();
                graphics.moveTo(cx,      cy - tileH / 2);
                graphics.lineTo(cx + hw, cy);
                graphics.lineTo(cx,      cy + tileH / 2);
                graphics.lineTo(cx - hw, cy);
                graphics.closePath();
                graphics.fillPath();
            }

        }
    }

    // Animated terrain FX (fire sparks, poison bubbles, heal sparkles, etc.)
    const terrainTilesForFX = window.gameState?.terrainTiles;
    if (terrainTilesForFX) {
        const holeTileFX = window.gameState?.holeTiles || new Set();
        const fxTileH = (scene.cellSize / 2) * CELL_SIZE_SCALE;
        terrainTilesForFX.forEach((type, key) => {
            if (holeTileFX.has(key)) return;
            const [gx, gy] = key.split(',').map(Number);
            const iso2 = toIsometric(gx, gy);
            const tx = gridOriginX + iso2.x * CELL_SIZE_SCALE;
            const ty = gridOriginY + iso2.y * CELL_SIZE_SCALE;
            _addTerrainFX(scene, type, tx, ty, fxTileH, (gx + gy) * 100 - 5);
        });
    }

    // Draw wall 3D blocks as separate depth-sorted graphics objects so fighters
    // at a greater isometric depth (closer to viewer) render in front of walls.
    for (let gridY = 0; gridY < scene.gridSize; gridY++) {
        for (let gridX = 0; gridX < scene.gridSize; gridX++) {
            if (!wallTiles.has(`${gridX},${gridY}`)) continue;
            const iso = toIsometric(gridX, gridY);
            const x = gridOriginX + iso.x * CELL_SIZE_SCALE;
            const y = gridOriginY + iso.y * CELL_SIZE_SCALE;
            const tileH = (scene.cellSize / 2) * CELL_SIZE_SCALE;
            const hw   = (scene.cellSize / 2) * CELL_SIZE_SCALE;
            const cx = x;
            const cy = y + tileH / 2;
            const wallH = tileH * 0.37; // quarter-height block

            const wg = scene.add.graphics();
            // depth = (gridX + gridY) * 100 + 50 places the block between fighters
            // at the same row (depth N*100) and fighters one step closer (depth (N+1)*100)
            wg.setDepth((gridX + gridY) * 100 + 50);

            // Left front face (SW, darkest)
            wg.fillStyle(0x3a3530, 1);
            wg.beginPath();
            wg.moveTo(cx - hw, cy - wallH);
            wg.lineTo(cx,      cy + tileH / 2 - wallH);
            wg.lineTo(cx,      cy + tileH / 2);
            wg.lineTo(cx - hw, cy);
            wg.closePath();
            wg.fillPath();

            // Right front face (SE, medium)
            wg.fillStyle(0x4e4840, 1);
            wg.beginPath();
            wg.moveTo(cx,      cy + tileH / 2 - wallH);
            wg.lineTo(cx + hw, cy - wallH);
            wg.lineTo(cx + hw, cy);
            wg.lineTo(cx,      cy + tileH / 2);
            wg.closePath();
            wg.fillPath();

            // Top face (lightest)
            wg.fillStyle(0x7a7268, 1);
            wg.beginPath();
            wg.moveTo(cx,      cy - tileH / 2 - wallH);
            wg.lineTo(cx + hw, cy - wallH);
            wg.lineTo(cx,      cy + tileH / 2 - wallH);
            wg.lineTo(cx - hw, cy - wallH);
            wg.closePath();
            wg.fillPath();

            // Top edge outline
            wg.lineStyle(1, 0x9a9288, 0.9);
            wg.beginPath();
            wg.moveTo(cx,      cy - tileH / 2 - wallH);
            wg.lineTo(cx + hw, cy - wallH);
            wg.lineTo(cx,      cy + tileH / 2 - wallH);
            wg.lineTo(cx - hw, cy - wallH);
            wg.closePath();
            wg.strokePath();

            scene._wallBlockGraphics.push(wg);
        }
    }

    return graphics;
}

/**
 * Create looping tween-based visual FX for a terrain tile at screen position (tx, ty).
 * tx/ty = top vertex of the isometric diamond.
 * tileH = (cellSize/2) * CELL_SIZE_SCALE  (half the visual height of the diamond).
 * depth  = draw depth; caller passes (gx+gy)*100-5 so FX sit just below fighters.
 * All created objects are pushed to scene._terrainParticles for cleanup on next drawGrid.
 */
function _addTerrainFX(scene, type, tx, ty, tileH, depth = 10) {
    const hw = tileH; // half-width equals half-height for this isometric projection

    if (type === 'fire') {
        // 5 layered flame columns spread across the full tile width
        const flameDefs = [
            { ox: -hw * 0.42, oy: tileH * 0.60, w: hw * 0.10, h: tileH * 0.38, lean: -2.0 },
            { ox: -hw * 0.18, oy: tileH * 0.50, w: hw * 0.16, h: tileH * 0.56, lean:  1.2 },
            { ox:  0,          oy: tileH * 0.43, w: hw * 0.21, h: tileH * 0.70, lean:  0.5 },
            { ox:  hw * 0.22,  oy: tileH * 0.52, w: hw * 0.15, h: tileH * 0.52, lean:  1.8 },
            { ox:  hw * 0.42,  oy: tileH * 0.62, w: hw * 0.10, h: tileH * 0.36, lean: -1.5 },
        ];
        for (const { ox, oy, w, h, lean } of flameDefs) {
            const bx = tx + ox, by = ty + oy;
            // Outer red
            const gOut = scene.add.graphics();
            gOut.fillStyle(0xcc1800, 0.82);
            gOut.fillTriangle(-w, 0, w, 0, lean, -h);
            gOut.setPosition(bx, by);
            gOut.setDepth(depth);
            scene._terrainParticles.push(gOut);
            scene.tweens.add({
                targets: gOut,
                scaleX: { from: 1.0, to: 0.55 }, scaleY: { from: 1.0, to: 1.22 },
                alpha:  { from: 0.82, to: 0.20 },
                duration: 350 + Math.random() * 300, delay: Math.random() * 600,
                yoyo: true, repeat: -1
            });
            // Mid orange
            const gMid = scene.add.graphics();
            gMid.fillStyle(0xff6600, 0.90);
            gMid.fillTriangle(-w * 0.65, 0, w * 0.65, 0, lean * 0.4, -h * 0.72);
            gMid.setPosition(bx, by);
            gMid.setDepth(depth + 1);
            scene._terrainParticles.push(gMid);
            scene.tweens.add({
                targets: gMid,
                scaleX: { from: 0.90, to: 0.50 }, scaleY: { from: 1.0, to: 1.28 },
                alpha:  { from: 0.90, to: 0.38 },
                duration: 300 + Math.random() * 260, delay: Math.random() * 450,
                yoyo: true, repeat: -1
            });
            // Yellow core
            const gCore = scene.add.graphics();
            gCore.fillStyle(0xffee00, 1.0);
            gCore.fillTriangle(-w * 0.30, 0, w * 0.30, 0, 0, -h * 0.44);
            gCore.setPosition(bx, by);
            gCore.setDepth(depth + 2);
            scene._terrainParticles.push(gCore);
            scene.tweens.add({
                targets: gCore,
                scaleX: { from: 1.0, to: 0.45 }, scaleY: { from: 1.0, to: 1.35 },
                alpha:  { from: 1.0,  to: 0.50 },
                duration: 250 + Math.random() * 210, delay: Math.random() * 350,
                yoyo: true, repeat: -1
            });
        }
    } else if (type === 'spikes') {
        // 7 sharp metallic spike triangles spread across the full tile
        const spikeDefs = [
            { ox:  0,          oy: tileH * 0.46, w: hw * 0.095, h: tileH * 0.56 },
            { ox: -hw * 0.32,  oy: tileH * 0.53, w: hw * 0.078, h: tileH * 0.46 },
            { ox:  hw * 0.32,  oy: tileH * 0.53, w: hw * 0.078, h: tileH * 0.46 },
            { ox: -hw * 0.14,  oy: tileH * 0.68, w: hw * 0.062, h: tileH * 0.36 },
            { ox:  hw * 0.14,  oy: tileH * 0.68, w: hw * 0.062, h: tileH * 0.36 },
            { ox: -hw * 0.44,  oy: tileH * 0.68, w: hw * 0.050, h: tileH * 0.28 },
            { ox:  hw * 0.44,  oy: tileH * 0.68, w: hw * 0.050, h: tileH * 0.28 },
        ];
        for (const { ox, oy, w, h } of spikeDefs) {
            const g = scene.add.graphics();
            // Shadow (left) face
            g.fillStyle(0x3a3a4e, 1.0);
            g.fillTriangle(-w, 0, 0, 0, 0, -h);
            // Lit (right) face
            g.fillStyle(0xaaaacc, 1.0);
            g.fillTriangle(0, 0, w, 0, 0, -h);
            // Thin outline
            g.lineStyle(0.7, 0x1a1a28, 1.0);
            g.strokeTriangle(-w, 0, w, 0, 0, -h);
            g.setPosition(tx + ox, ty + oy);
            g.setDepth(depth);
            scene._terrainParticles.push(g);
        }
    } else if (type === 'poison') {
        // 5 rising bubbles staggered across the tile
        const spots = [
            { ox: -hw * 0.38, oy: tileH * 0.58 },
            { ox:  hw * 0.32, oy: tileH * 0.62 },
            { ox:  0,          oy: tileH * 0.44 },
            { ox: -hw * 0.12, oy: tileH * 0.72 },
            { ox:  hw * 0.18, oy: tileH * 0.50 },
        ];
        for (let i = 0; i < spots.length; i++) {
            const { ox, oy } = spots[i];
            const g = scene.add.graphics();
            const r = 2.5 + Math.random() * 2.5;
            g.lineStyle(1.5, 0x44ee44, 0.90);
            g.strokeCircle(0, 0, r);
            g.setDepth(depth);
            g.setPosition(tx + ox, ty + oy);
            scene._terrainParticles.push(g);
            scene.tweens.add({
                targets: g,
                y: (ty + oy) - 13,
                alpha: 0,
                duration: 850 + Math.random() * 550,
                delay: i * 170 + Math.random() * 300,
                ease: 'Sine.easeIn',
                repeat: -1
            });
        }
    } else if (type === 'heal') {
        // 6 plus-sign pulses spread across the tile
        const spots = [
            { ox: -hw * 0.40, oy: tileH * 0.46 },
            { ox: -hw * 0.15, oy: tileH * 0.62 },
            { ox:  hw * 0.36, oy: tileH * 0.50 },
            { ox:  hw * 0.12, oy: tileH * 0.70 },
            { ox:  0,          oy: tileH * 0.40 },
            { ox: -hw * 0.26, oy: tileH * 0.74 },
        ];
        for (let i = 0; i < spots.length; i++) {
            const { ox, oy } = spots[i];
            const g = scene.add.graphics();
            // Draw a filled plus sign: two overlapping rectangles
            const arm = 2.2, thick = 1.1;
            g.fillStyle(0x00ff88, 0.95);
            g.fillRect(-arm, -thick, arm * 2, thick * 2); // horizontal bar
            g.fillRect(-thick, -arm, thick * 2, arm * 2); // vertical bar
            g.setDepth(depth);
            g.setPosition(tx + ox, ty + oy);
            scene._terrainParticles.push(g);
            scene.tweens.add({
                targets: g,
                alpha: 0,
                scaleX: 2.6, scaleY: 2.6,
                duration: 580 + Math.random() * 420,
                delay: i * 130 + Math.random() * 380,
                ease: 'Quad.easeOut',
                repeat: -1
            });
        }
    } else if (type === 'water') {
        // 3 expanding ripple ellipses at staggered positions across the tile
        const ripples = [
            { ox: -hw * 0.22, oy: tileH * 0.50, delay: 0   },
            { ox:  hw * 0.26, oy: tileH * 0.56, delay: 420 },
            { ox:  0,          oy: tileH * 0.40, delay: 760 },
        ];
        for (const { ox, oy, delay } of ripples) {
            const g = scene.add.graphics();
            g.lineStyle(1.5, 0x4488ff, 0.7);
            g.strokeEllipse(0, 0, 14, 7);
            g.setDepth(depth);
            g.setPosition(tx + ox, ty + oy);
            g.setScale(0.3);
            scene._terrainParticles.push(g);
            scene.tweens.add({
                targets: g,
                scaleX: 1.6, scaleY: 1.6,
                alpha: 0,
                duration: 1100,
                delay: delay + Math.random() * 300,
                ease: 'Sine.easeOut',
                repeat: -1
            });
        }
    }
}

export function highlightHoveredTile(scene, gridPos) {
    if (scene.hoverHighlight) {
        scene.hoverHighlight.destroy();
        scene.hoverHighlight = null;
    }
    if (scene.debugMarker) {
        scene.debugMarker.destroy();
        scene.debugMarker = null;
    }
    if (gridPos.x < 0 || gridPos.x >= 3 || gridPos.y < 0 || gridPos.y >= scene.gridSize) {
        console.log(`[highlightHoveredTile] Out of bounds: grid(${gridPos.x},${gridPos.y})`);
        return;
    }
    const iso = toIsometric(gridPos.x, gridPos.y);
    const gridOriginX = scene._lastGridOriginX || 0;
    const gridOriginY = scene._lastGridOriginY || 0;
    const x = gridOriginX + iso.x * CELL_SIZE_SCALE;
    const y = gridOriginY + iso.y * CELL_SIZE_SCALE;
    console.log(`[highlightHoveredTile] grid(${gridPos.x},${gridPos.y}) -> iso(${Math.round(iso.x)},${Math.round(iso.y)}) -> world(${Math.round(x)},${Math.round(y)})`);
    console.log(`[highlightHoveredTile] Grid origin: (${Math.round(gridOriginX)},${Math.round(gridOriginY)})`);
    const isValid = scene.placementManager.isValidPlacement(gridPos.x, gridPos.y);
    const color = isValid ? 0x00ff00 : 0xff0000;
    const tileH = (scene.cellSize / 2) * CELL_SIZE_SCALE;
    const cx = x;
    const cy = y + tileH / 2;
    const graphics = scene.add.graphics();
    graphics.fillStyle(color, 0.3);
    graphics.lineStyle(2, color, 0.8);
    graphics.beginPath();
    graphics.moveTo(cx, cy - tileH / 2);
    graphics.lineTo(cx + (scene.cellSize / 2) * CELL_SIZE_SCALE, cy);
    graphics.lineTo(cx, cy + tileH / 2);
    graphics.lineTo(cx - (scene.cellSize / 2) * CELL_SIZE_SCALE, cy);
    graphics.closePath();
    graphics.fillPath();
    graphics.strokePath();
    scene.hoverHighlight = graphics;
}
