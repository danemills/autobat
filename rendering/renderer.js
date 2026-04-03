// rendering/renderer.js
// ES module version of the renderer
// Only depends on state snapshots and explicit imports
// =======================
// Isometric Projection Utilities (pure)
// =======================

/**
 * Convert grid coordinates to isometric screen coordinates.
 * @param {number} x
 * @param {number} y
 * @param {number} cellSize
 * @returns {{x: number, y: number}}
 */
export function toIsometric(x, y, cellSize) {
  const isoX = (x - y) * (cellSize / 2);
  const isoY = (x + y) * (cellSize / 4);
  return { x: isoX, y: isoY };
}

/**
 * Convert isometric screen coordinates to grid coordinates.
 * @param {number} isoX
 * @param {number} isoY
 * @param {number} cellSize
 * @param {number} canvasWidth
 * @param {number} canvasHeight
 * @returns {{x: number, y: number}}
 */
export function fromIsometric(isoX, isoY, cellSize, canvasWidth, canvasHeight) {
  // Convert screen coordinates back to grid coordinates
  // Account for the canvas translation
  const adjX = isoX - canvasWidth / 2;
  const adjY = isoY - cellSize * 2;
  const gridX = (adjX / (cellSize / 2) + adjY / (cellSize / 4)) / 2;
  const gridY = (adjY / (cellSize / 4) - adjX / (cellSize / 2)) / 2;
  return {
    x: Math.floor(gridX),
    y: Math.floor(gridY)
  };
}

/**
 * Render the game state to the canvas.
 * @param {CanvasRenderingContext2D} ctx - The canvas context
 * @param {object} state - Immutable snapshot of the game state
 * @param {object} assets - Preloaded assets (sprites, faces, etc.)
 */
export function render(ctx, state, assets) {
  // Example assumes state contains: playerTeam, enemyTeam, placementMode, hoveredCell, GRID_SIZE, CELL_SIZE, tileCache
  // and assets contains any precomputed/cached tile geometry
  const { playerTeam, enemyTeam, placementMode, hoveredCell, GRID_SIZE, CELL_SIZE, tileCache } = state;
  // Fill background with transparent so CSS gradient shows through
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.save();
  // Lower the grid so the bottom is more visible
  ctx.translate(ctx.canvas.width/2, ctx.canvas.height/2 - CELL_SIZE * 2.7);

  // Draw grid tiles in isometric view
  for (let gridY = 0; gridY < GRID_SIZE; gridY++) {
    for (let gridX = 0; gridX < GRID_SIZE; gridX++) {
      // Use cached tile geometry when available
      const tile = (tileCache && tileCache.get) ? tileCache.get(gridX, gridY) : null;
      const iso = tile ? tile.iso : toIsometric(gridX, gridY, CELL_SIZE);

      // Check if there's a fighter influencing this tile based on animated positions
      const allFighters = [...playerTeam, ...enemyTeam];
      let fighterHere = null;
      let influence = 0; // 0..1 how much this tile is occupied by a moving fighter
      for (const f of allFighters) {
        if (!f.isAlive) continue;
        const dx = Math.abs(f.animX - gridX);
        const dy = Math.abs(f.animY - gridY);
        const inf = Math.max(0, 1 - Math.max(dx, dy));
        if (inf > influence) {
          influence = inf;
          fighterHere = f;
        }
      }

      // Draw diamond-shaped tile
      ctx.beginPath();
      ctx.moveTo(iso.x, iso.y);
      ctx.lineTo(iso.x + CELL_SIZE / 2, iso.y + CELL_SIZE / 4);
      ctx.lineTo(iso.x, iso.y + CELL_SIZE / 2);
      ctx.lineTo(iso.x - CELL_SIZE / 2, iso.y + CELL_SIZE / 4);
      ctx.closePath();

      // Color based on fighter presence or zone
      if (fighterHere && influence > 0) {
        const healthPercent = fighterHere.stats.hp / fighterHere.stats.maxHp;
        const base = Math.max(0.25, healthPercent) * 0.7;
        const opacity = Math.min(1, base * (0.4 + 0.6 * influence));
        if (
          fighterHere.team === 'player' &&
          fighterHere.isAlive &&
          gridX === fighterHere.x &&
          gridY === fighterHere.y
        ) {
          const r = Math.round(0 * healthPercent + 0 * (1-healthPercent));
          const g = Math.round(102 * healthPercent + 0 * (1-healthPercent));
          const b = Math.round(255 * healthPercent + 40 * (1-healthPercent));
          ctx.fillStyle = `rgba(${r},${g},${b},${0.85 * healthPercent + 0.15})`;
        } else if (fighterHere.team === 'player') {
          ctx.fillStyle = `rgba(0, 102, 255, ${opacity})`;
        } else {
          ctx.fillStyle = `rgba(255, 68, 68, ${opacity})`;
        }
      } else if (gridX < 3) {
        ctx.fillStyle = '#2a3a5a'; // force player zone color
      } else if (gridX >= 6) {
        ctx.fillStyle = '#6a3a3a'; // force enemy zone color
      } else {
        ctx.fillStyle = '#23232a'; // neutral tile color
      }
      ctx.fill();

      ctx.strokeStyle = '#666666';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Highlight hovered cell in placement mode
      if (placementMode && hoveredCell) {
        const { x: hx, y: hy } = hoveredCell;
        if (hx === gridX && hy === gridY && hx < 3) {
          ctx.fillStyle = 'rgba(0, 102, 255, 0.4)';
          ctx.fill();
        }
      }
    }
  }
  // Draw fighters standing up from the grid
  const allFighters = [...playerTeam, ...enemyTeam];
  // Sort fighters by Y position for proper layering
  allFighters.sort((a, b) => (a.animY + a.animX) - (b.animY + b.animX));
  for (const fighter of allFighters) {
    if (!fighter.isAlive) continue;
    // Compute isometric position
    const iso = toIsometric(fighter.animX, fighter.animY, CELL_SIZE);
    // Compute bottom corners from the fractional iso coordinates
    const tileBottom = { x: iso.x, y: iso.y + CELL_SIZE / 2 };
    const tileLeft = { x: iso.x - CELL_SIZE / 2, y: iso.y + CELL_SIZE / 4 };
    const tileRight = { x: iso.x + CELL_SIZE / 2, y: iso.y + CELL_SIZE / 4 };
    const bottomLeft = { x: (tileBottom.x + tileLeft.x) / 2, y: (tileBottom.y + tileLeft.y) / 2 };
    const bottomRight = { x: (tileBottom.x + tileRight.x) / 2, y: (tileBottom.y + tileRight.y) / 2 };
    const faceWidth = Math.abs(bottomRight.x - bottomLeft.x) * 0.9;
    const faceHeight = faceWidth;
    ctx.save();
    // Draw hands (for melee/ranged)
    const handRadius = faceWidth * 0.09;
    const handYOffset = faceHeight * 0.25;
    const handXOffset = faceWidth * 0.38;
    let handColor = '#ffe0b3';
    if (fighter.facePalette && fighter.facePalette.light) {
      handColor = fighter.facePalette.light;
    }
    // Always draw both hands for melee fighters (not ranged)
    if (!(fighter.skills && fighter.skills.rangedAttack)) {
      // Left hand
      ctx.beginPath();
      ctx.arc((bottomLeft.x + bottomRight.x) / 2 - handXOffset, iso.y + handYOffset, handRadius, 0, 2 * Math.PI);
      ctx.fillStyle = handColor;
      ctx.fill();
      // Right hand
      ctx.beginPath();
      ctx.arc((bottomLeft.x + bottomRight.x) / 2 + handXOffset, iso.y + handYOffset, handRadius, 0, 2 * Math.PI);
      ctx.fillStyle = handColor;
      ctx.fill();
    }
    // Draw face (moved down and centered on tile)
    if (fighter.faceCanvas) {
      ctx.imageSmoothingEnabled = false;
      let faceX = (bottomLeft.x + bottomRight.x) / 2 - faceWidth / 2;
      let faceY = iso.y - faceHeight / 2 - faceHeight * 0.1;
      ctx.drawImage(fighter.faceCanvas, faceX, faceY, faceWidth, faceWidth);
    }
    ctx.restore();
    // Draw name below the face
    if (fighter.name) {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `${Math.floor(CELL_SIZE * 0.10)}px VT323`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const nameX = (bottomLeft.x + bottomRight.x) / 2;
      const nameY = iso.y + faceHeight / 2 + faceHeight * 0.05;
      ctx.fillText(fighter.name, nameX, nameY);
      ctx.globalAlpha = 1.0;
    }
    // Draw HP bar below the name
    const hpPercent = fighter.stats.hp / fighter.stats.maxHp;
    const barWidth = faceWidth * 0.45;
    const barHeight = 2;
    const barX = (bottomLeft.x + bottomRight.x) / 2 - barWidth / 2;
    const barY = iso.y + faceHeight / 2 + CELL_SIZE * 0.15;
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(barX, barY, barWidth, barHeight);
    ctx.fillStyle = hpPercent > 0.5 ? '#00FF00' : hpPercent > 0.25 ? '#FFAA00' : '#FF0000';
    ctx.fillRect(barX, barY, barWidth * hpPercent, barHeight);
  }
  ctx.restore();
}

/**
 * Draw overlays (damage numbers, effects, etc.)
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array} overlays
 */
export function drawOverlays(ctx, overlays) {
  // Example: overlays is an array of { type, x, y, value, ... }
  for (const overlay of overlays) {
    switch (overlay.type) {
      case 'damage': {
        ctx.save();
        ctx.font = 'bold 20px VT323';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = overlay.alpha !== undefined ? overlay.alpha : 1.0;
        ctx.fillStyle = overlay.color || '#ff4444';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 3;
        ctx.strokeText(overlay.value, overlay.x, overlay.y);
        ctx.fillText(overlay.value, overlay.x, overlay.y);
        ctx.restore();
        break;
      }
      // Add more overlay types as needed (e.g., heal, shield, etc.)
      default:
        break;
    }
  }
}

// No direct global usage, no DOM access, no mutation of state
