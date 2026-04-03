// =======================
// RENDERING & ANIMATIONS
// =======================

// Isometric projection - convert grid coordinates to screen coordinates
function toIsometric(x, y) {
    const isoX = (x - y) * (CELL_SIZE / 2);
    const isoY = (x + y) * (CELL_SIZE / 4);
    return { x: isoX, y: isoY };
}

// Inverse isometric projection - convert screen coordinates to grid coordinates
function fromIsometric(isoX, isoY) {
    // Convert screen coordinates back to grid coordinates
    // Account for the canvas translation and isometric grid offset
    // (matches render() translation: center, then offsetY)
    const adjX = isoX - (canvas.width / 2 + (viewState && viewState.offsetX ? viewState.offsetX : 0));
    const adjY = isoY - (canvas.height / 2 + (viewState && viewState.offsetY ? viewState.offsetY : 0)) + CELL_SIZE * 2.0;

    const gridX = (adjX / (CELL_SIZE / 2) + adjY / (CELL_SIZE / 4)) / 2;
    const gridY = (adjY / (CELL_SIZE / 4) - adjX / (CELL_SIZE / 2)) / 2;

    return {
        x: Math.floor(gridX),
        y: Math.floor(gridY)
    };
}

// =======================
// MAIN RENDER FUNCTION
// =======================

// Main render function - draws the entire game state
function render() {
    try {
        // (Dynamic camera disabled)
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        // Apply pan and zoom
        ctx.translate(canvas.width/2 + viewState.offsetX, canvas.height/2 + viewState.offsetY);
        ctx.scale(viewState.zoom, viewState.zoom);
        // Center the isometric grid
        const offsetX = 0;
        const offsetY = -CELL_SIZE * 2.0;
        ctx.translate(offsetX, offsetY);

    // Draw pending fighter preview (dotted outline) at hovered cell in placement mode
    if (gameState.placementMode && gameState.hoveredCell && gameState.pendingFighter) {
        const { x: hx, y: hy } = gameState.hoveredCell;
        if (hx >= 0 && hx < GRID_SIZE && hy >= 0 && hy < GRID_SIZE) {
            const iso = toIsometric(hx, hy);
            // Head outline (dotted)
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = '#00bfff';
            ctx.lineWidth = 2;
            // Use same face size as normal fighters
            const tileBottom = { x: iso.x, y: iso.y + CELL_SIZE / 2 };
            const tileLeft = { x: iso.x - CELL_SIZE / 2, y: iso.y + CELL_SIZE / 4 };
            const tileRight = { x: iso.x + CELL_SIZE / 2, y: iso.y + CELL_SIZE / 4 };
            const bottomLeft = { x: (tileBottom.x + tileLeft.x) / 2, y: (tileBottom.y + tileLeft.y) / 2 };
            const bottomRight = { x: (tileBottom.x + tileRight.x) / 2, y: (tileBottom.y + tileRight.y) / 2 };
            const faceWidth = Math.abs(bottomRight.x - bottomLeft.x) * 0.9;
            const faceHeight = faceWidth;
            const cx = (bottomLeft.x + bottomRight.x) / 2;
            const cy = iso.y;
            ctx.beginPath();
            ctx.ellipse(cx, cy, faceWidth / 2, faceHeight / 2, 0, 0, 2 * Math.PI);
            ctx.stroke();
            ctx.setLineDash([]);
            // Name below head
            ctx.font = 'bold 13px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#00bfff';
            ctx.globalAlpha = 0.8;
            ctx.fillText(gameState.pendingFighter.name, cx, cy + faceHeight / 2 + 4);
            ctx.globalAlpha = 1.0;
            ctx.restore();
        }
    }
    // Draw grid tiles in isometric view
    for (let gridY = 0; gridY < GRID_SIZE; gridY++) {
        for (let gridX = 0; gridX < GRID_SIZE; gridX++) {
            // Use cached tile geometry when available
            const tileCache = (typeof Game !== 'undefined' && Game.tileCache) ? Game.tileCache : (typeof TileCache !== 'undefined' ? TileCache : null);
            const tile = (tileCache && tileCache.get) ? tileCache.get(gridX, gridY) : null;
            const iso = tile ? tile.iso : toIsometric(gridX, gridY);
            
            // Check if there's a fighter influencing this tile based on animated positions
            const allFighters = [...gameState.playerTeam, ...gameState.enemyTeam];
            let fighterHere = null;
            let influence = 0; // 0..1 how much this tile is occupied by a moving fighter
            for (const f of allFighters) {
                if (!f.isAlive) continue;
                const dx = Math.abs(f.animX - gridX);
                const dy = Math.abs(f.animY - gridY);
                // Influence falls off with distance; when the fighter is centered on the tile (dx,dy==0) influence==1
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
                // Base opacity influenced by health, then scaled by proximity influence
                const base = Math.max(0.25, healthPercent) * 0.7;
                const opacity = Math.min(1, base * (0.4 + 0.6 * influence));
                // If this is the starting square for a living player, use a color that reflects HP
                if (
                    fighterHere.team === 'player' &&
                    fighterHere.isAlive &&
                    gridX === fighterHere.x &&
                    gridY === fighterHere.y
                ) {
                    // Blue, but dimmer as HP drops
                    // 0,102,255 is full HP; fade to 0,0,40 at 0 HP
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
                // Always use COLORS.PLAYER_ZONE for player tiles
                if (gameState.placementMode) {
                    ctx.fillStyle = '#2a3a5a'; // COLORS.PLAYER_ZONE hex
                } else {
                    ctx.fillStyle = 'rgba(0, 102, 255, 0.15)'; // fallback for legacy
                }
            } else if (gridX >= 6) {
                ctx.fillStyle = '#6a3a3a'; // COLORS.ENEMY_ZONE hex
            } else {
                ctx.fillStyle = '#1a1a1a';
            }
            ctx.fill();
            
            ctx.strokeStyle = '#666666';
            ctx.lineWidth = 1;
            ctx.stroke();
            
            // Highlight hovered cell in placement mode
            if (gameState.placementMode && gameState.hoveredCell) {
                const { x: hx, y: hy } = gameState.hoveredCell;
                if (hx === gridX && hy === gridY && hx < 3 && !isOccupied(hx, hy, gameState.playerTeam)) {
                    ctx.fillStyle = 'rgba(0, 102, 255, 0.4)';
                    ctx.fill();
                }
            }
        }
    }

    // Draw fighters standing up from the grid
    const allFighters = [...gameState.playerTeam, ...gameState.enemyTeam];
    
    // Sort fighters by Y position for proper layering
    allFighters.sort((a, b) => (a.animY + a.animX) - (b.animY + b.animX));
    
    for (const fighter of allFighters) {
        if (!fighter.isAlive) continue;
        // Update head recoil animation state
        if (fighter.headRecoil && fighter.headRecoil.active) {
            fighter.headRecoil.t += 0.13; // Controls speed of snap/recoil
            if (fighter.headRecoil.t >= 1) {
                fighter.headRecoil.t = 0;
                fighter.headRecoil.active = false;
            }
        }
        // Update damage recoil animation state
        if (fighter.damageRecoil && fighter.damageRecoil.active) {
            let dmg = fighter.damageRecoil.value;
            let baseDuration = 1.6;
            let duration = baseDuration + Math.min(2.2, Math.max(0, (dmg-1)*0.22));
            fighter.damageRecoil.t += 0.13;
            if (fighter.damageRecoil.t >= duration) {
                fighter.damageRecoil.t = 0;
                fighter.damageRecoil.active = false;
                fighter.damageRecoil.value = 0;
            }
        }
        // Update gun recoil animation state
        if (fighter.gunRecoil && fighter.gunRecoil.active) {
            fighter.gunRecoil.t += 0.15; // Quick recoil
            if (fighter.gunRecoil.t >= 1) {
                fighter.gunRecoil.t = 0;
                fighter.gunRecoil.active = false;
            }
        }

        const iso = toIsometric(fighter.animX, fighter.animY);

            // Compute bottom corners from the fractional iso coordinates so X/Y stay consistent
            const tileBottom = { x: iso.x, y: iso.y + CELL_SIZE / 2 };
            const tileLeft = { x: iso.x - CELL_SIZE / 2, y: iso.y + CELL_SIZE / 4 };
            const tileRight = { x: iso.x + CELL_SIZE / 2, y: iso.y + CELL_SIZE / 4 };
            const bottomLeft = { x: (tileBottom.x + tileLeft.x) / 2, y: (tileBottom.y + tileLeft.y) / 2 };
            const bottomRight = { x: (tileBottom.x + tileRight.x) / 2, y: (tileBottom.y + tileRight.y) / 2 };
            const faceWidth = Math.abs(bottomRight.x - bottomLeft.x) * 0.9;
            const faceHeight = faceWidth;
        
        // Store bounds for click detection (around the face)
        fighter.renderBounds = {
            left: (bottomLeft.x + bottomRight.x) / 2 - faceWidth / 2,
            right: (bottomLeft.x + bottomRight.x) / 2 + faceWidth / 2,
            top: iso.y - faceHeight / 2 - faceHeight * 0.1,
            bottom: iso.y + faceHeight / 2 - faceHeight * 0.1
        };

        ctx.save();



        // Store gun drawing parameters for after face rendering, align with right hand
        // Lower and enlarge hands and gun, draw hands first, then gun, then brass knuckles overlay
        const handRadius = faceWidth * 0.04;
        const handYOffset = faceHeight * 0.05;
        const handXOffset = faceWidth * 0.3;
        let handColor = '#ffe0b3'; // skin tone or adjust as needed
        // let handColor = '#ffe0b3';
        // if (fighter.facePalette && fighter.facePalette.light) {
        //     handColor = fighter.facePalette.light;
        // }
        const hasBrassKnuckles = fighter.items && fighter.items.includes('brassKnuckles');

        // Draw hands first
        // Left hand
        ctx.beginPath();
        ctx.arc((bottomLeft.x + bottomRight.x) / 2 - handXOffset, iso.y + handYOffset, handRadius, 0, 2 * Math.PI);
        ctx.fillStyle = handColor;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#000';
        ctx.stroke();
        // Right hand
        ctx.beginPath();
        ctx.arc((bottomLeft.x + bottomRight.x) / 2 + handXOffset, iso.y + handYOffset, handRadius, 0, 2 * Math.PI);
        ctx.fillStyle = handColor;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#000';
        ctx.stroke();
        // ...existing code...
        // console.log('Left hand:', (bottomLeft.x + bottomRight.x) / 2 - handXOffset, iso.y + handYOffset);
        // console.log('Right hand:', (bottomLeft.x + bottomRight.x) / 2 + handXOffset, iso.y + handYOffset);

        // Draw weapon icons on hands
        if (fighter.leftHand && fighter.leftHand.icon) {
            ctx.fillStyle = '#000';
            ctx.font = '12px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(fighter.leftHand.icon, (bottomLeft.x + bottomRight.x) / 2 - handXOffset, iso.y + handYOffset);
        }
        if (fighter.rightHand && fighter.rightHand.icon) {
            ctx.fillStyle = '#000';
            ctx.font = '12px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(fighter.rightHand.icon, (bottomLeft.x + bottomRight.x) / 2 + handXOffset, iso.y + handYOffset);
        }

        // Draw gun (if any) on top of right hand
        let drawGunAfterFace = null;
        if (fighter.skills && fighter.skills.rangedAttack) {
            drawGunAfterFace = () => {
                ctx.save();
                let gunRecoil = 0;
                if (fighter.gunRecoil && fighter.gunRecoil.active) {
                    let t = fighter.gunRecoil.t;
                    gunRecoil = Math.sin(Math.PI * t) * handRadius * 1.1;
                }
                const gunX = (bottomLeft.x + bottomRight.x) / 2 + handXOffset;
                const gunY = iso.y + handYOffset;
                ctx.translate(gunX, gunY);
                ctx.rotate(-Math.PI/12 - gunRecoil * 0.02 / handRadius);
                const gunW = handRadius * 5.2;
                const gunH = handRadius * 2.1;
                ctx.lineWidth = 3;
                ctx.strokeStyle = '#bbb';
                ctx.strokeRect(-handRadius*2.1, -gunH/2, gunW, gunH);
                ctx.fillStyle = '#111';
                ctx.fillRect(-handRadius*2.1, -gunH/2, gunW, gunH);
                ctx.fillStyle = '#222';
                ctx.fillRect(-handRadius*2.1 - gunH*0.5, -gunH*0.2, gunH*0.7, gunH*0.9);
                // Draw smoke from gun muzzle
                ctx.fillStyle = 'rgba(100,100,100,0.6)';
                ctx.beginPath();
                ctx.arc(gunW/2 + handRadius, -gunH/4, handRadius * 0.8, 0, 2 * Math.PI);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(gunW/2 + handRadius * 1.5, -gunH/3, handRadius * 0.6, 0, 2 * Math.PI);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(gunW/2 + handRadius * 2, -gunH/2, handRadius * 0.4, 0, 2 * Math.PI);
                ctx.fill();
                ctx.restore();
            };
        }

        // Draw brass knuckles overlay on top of hands
        if (hasBrassKnuckles) {
            ctx.save();
            ctx.strokeStyle = '#bfa14a';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            for (let r = -1; r <= 1; r++) {
                ctx.arc((bottomLeft.x + bottomRight.x) / 2 - handXOffset + r * handRadius * 0.85, iso.y + handYOffset, handRadius * 0.55, 0, 2 * Math.PI);
            }
            for (let r = -1; r <= 1; r++) {
                ctx.arc((bottomLeft.x + bottomRight.x) / 2 + handXOffset + r * handRadius * 0.85, iso.y + handYOffset, handRadius * 0.55, 0, 2 * Math.PI);
            }
            ctx.stroke();
            ctx.restore();
        }

        // Draw face (moved down and centered on tile)
        if (fighter.faceCanvas) {
            ctx.imageSmoothingEnabled = false;
            let faceX = (bottomLeft.x + bottomRight.x) / 2 - faceWidth / 2;
            let faceY = iso.y - faceHeight / 2;
            // Head recoil offset
            if (fighter.headRecoil && fighter.headRecoil.active) {
                let t = fighter.headRecoil.t;
                let maxOffset = faceWidth * 0.18;
                let offset = Math.sin(Math.PI * t) * maxOffset;
                let dx = 0, dy = -1;
                if (fighter.headRecoil.dir) {
                    dx = fighter.headRecoil.dir.x;
                    dy = fighter.headRecoil.dir.y;
                }
                let isoDir = toIsometric(dx, dy);
                let len = Math.hypot(isoDir.x, isoDir.y);
                if (len > 0) {
                    isoDir.x /= len;
                    isoDir.y /= len;
                }
                faceX += isoDir.x * offset;
                faceY += isoDir.y * offset;
            }
            ctx.drawImage(fighter.faceCanvas, faceX, faceY, faceWidth, faceWidth);
        } else if (fighter.faceData) {
            // For deployed players, draw face from faceData
            ctx.imageSmoothingEnabled = false;
            let faceX = (bottomLeft.x + bottomRight.x) / 2 - faceWidth / 2;
            let faceY = iso.y - faceHeight / 2;
            const img = new Image();
            img.src = fighter.faceData;
            ctx.drawImage(img, faceX, faceY, faceWidth, faceWidth);
        }
            // Draw gun after face if needed
            if (drawGunAfterFace) drawGunAfterFace();
            // Draw damage number with travel and scaling if active
            if (fighter.damageRecoil && fighter.damageRecoil.active && fighter.damageRecoil.value > 0) {
                let t = fighter.damageRecoil.t;
                let dmg = fighter.damageRecoil.value;
                // Duration and travel scale with damage (much longer and farther)
                let baseDuration = 2.8; // much longer base duration
                let duration = baseDuration + Math.min(4.5, Math.max(0, (dmg-1)*0.38)); // up to 7.3x for big hits
                let travel = faceWidth * (0.38 + Math.min(0.68, (dmg-1)*0.17)); // up to ~1.06 for big hits
                let tNorm = Math.min(1, t / duration);
                let offset = tNorm * travel * 2.7; // much more travel
                let dx = 0, dy = -1;
                if (fighter.damageRecoil.dir) {
                    dx = fighter.damageRecoil.dir.x;
                    dy = fighter.damageRecoil.dir.y;
                }
                let isoDir = toIsometric(dx, dy);
                let len = Math.hypot(isoDir.x, isoDir.y);
                if (len > 0) {
                    isoDir.x /= len;
                    isoDir.y /= len;
                }
                // Position above the head, then apply travel offset
                let dmgX = (bottomLeft.x + bottomRight.x) / 2 + isoDir.x * offset;
                let dmgY = iso.y - faceHeight * 0.7 + isoDir.y * offset;
                ctx.save();
                // Font size scales with damage, larger minimum
                let fontSize = Math.floor(faceHeight * (0.62 + Math.min(0.7, (dmg-1)*0.17)));
                ctx.font = `${fontSize}px VT323`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                // Fade out as it travels
                ctx.globalAlpha = 0.98 * (1 - tNorm);
                // Thicker black border for visibility
                ctx.lineJoin = 'round';
                ctx.miterLimit = 2;
                ctx.strokeStyle = '#000';
                ctx.lineWidth = 7;
                ctx.strokeText(`-${dmg}`, dmgX, dmgY);
                ctx.lineWidth = 3.5;
                ctx.strokeText(`-${dmg}`, dmgX, dmgY);
                ctx.fillStyle = '#ff4444';
                ctx.fillText(`-${dmg}`, dmgX, dmgY);
                ctx.restore();
            }
        }

        ctx.restore();

        // Draw name above the player's square
        if (fighter.name) {
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 2;
            ctx.font = '16px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const nameX = (bottomLeft.x + bottomRight.x) / 2;
            const nameY = iso.y - 35;
            ctx.strokeText(fighter.name, nameX, nameY);
            ctx.fillText(fighter.name, nameX, nameY);
        }

        // Draw HP bar above the name
        const hpPercent = fighter.stats.hp / fighter.stats.maxHp;
        const barWidth = faceWidth * 0.8;
        const barHeight = 8;
        const barX = (bottomLeft.x + bottomRight.x) / 2 - barWidth / 2;
        const barY = iso.y - 45;

        // Background
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(barX, barY, barWidth, barHeight);

        // Health bar
        ctx.fillStyle = hpPercent > 0.5 ? '#00FF00' : hpPercent > 0.25 ? '#FFAA00' : '#FF0000';
        ctx.fillRect(barX, barY, barWidth * hpPercent, barHeight);
        // ...existing code...
        ctx.globalAlpha = 1.0;
    }

        ctx.restore(); // Restore canvas translation
    } catch (err) {
        console.error('Render error:', err);
        try { Game.api.addLog('Render error: ' + (err && err.message ? err.message : String(err)), 'damage'); } catch (e) {}
        // Draw a visible error box so user can see the canvas isn't dead
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.fillStyle = '#330000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#ffcccc';
        ctx.font = '18px VT323, monospace';
        ctx.textAlign = 'left';
        ctx.fillText('Render error: ' + (err && err.message ? err.message : String(err)), 10, 30);
    }
}

// =======================
// ANIMATION FUNCTIONS
// =======================

// Animate movement from one position to another using centralized Animator
function animateMovement(fighter, fromX, fromY, toX, toY, duration) {
    return new Promise((resolve) => {
        // Always scale by speed mode if present
        let base = duration || gameState.battleSpeed;
        if (typeof gameState.speedMode === 'string') {
            if (gameState.speedMode === 'fast') base *= 0.7;
            else if (gameState.speedMode === 'slow') base *= 1.3;
        }
        const total = Math.max(40, base);
        const state = { start: null };

        // easeInOutQuad
        function ease(t) {
            return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
        }

        const anim = {
            update(ts) {
                if (state.start === null) state.start = ts;
                const elapsed = ts - state.start;
                const raw = Math.min(1, elapsed / total);
                const t = ease(raw);
                fighter.animX = fromX + (toX - fromX) * t;
                fighter.animY = fromY + (toY - fromY) * t;
                if (raw >= 1) {
                    fighter.animX = toX;
                    fighter.animY = toY;
                    resolve();
                    return true;
                }
                return false;
            }
        };

        const animator = (typeof Game !== 'undefined' && Game.animator) ? Game.animator : (typeof Animator !== 'undefined' ? Animator : null);
        if (animator && animator.add) animator.add(anim);
        else if (typeof Animator !== 'undefined' && Animator.add) Animator.add(anim);
    });
}

// Animate a melee attack with flash effect using Animator overlays
// Add onHit callback for synchronizing head recoil at punch impact
function animateMeleeAttack(attacker, target, duration, onHit) {
    return new Promise((resolve) => {
        // Use attacker's speed to scale duration
        const animDurationForSpeed = (speed) => {
            const s = Math.max(typeof MIN_SPEED !== 'undefined' ? MIN_SPEED : 1, Math.min(typeof MAX_SPEED !== 'undefined' ? MAX_SPEED : 10, speed || 1));
            const fastFactor = 0.7, slowFactor = 1.15;
            const t = ((typeof MAX_SPEED !== 'undefined' ? MAX_SPEED : 10) - s) / ((typeof MAX_SPEED !== 'undefined' ? MAX_SPEED : 10) - (typeof MIN_SPEED !== 'undefined' ? MIN_SPEED : 1));
            const factor = fastFactor + (slowFactor - fastFactor) * t;
            let base = (gameState.battleSpeed || 150) * factor;
            if (typeof gameState.speedMode === 'string') {
                if (gameState.speedMode === 'fast') base *= 0.7;
                else if (gameState.speedMode === 'slow') base *= 1.3;
            }
            return Math.max(40, Math.round(base));
        };
        const total = animDurationForSpeed(attacker.stats.attackSpeed || attacker.stats.speed || 5);
        const state = { start: null, cycles: 0 };

        let hitTriggered = false;
        const anim = {
            update(ts) {
                if (state.start === null) state.start = ts;
                const elapsed = ts - state.start;
                // We'll run for a few short cycles proportional to duration
                const cycleTime = Math.max(40, Math.round(total / 6));
                state.cycles = Math.floor(elapsed / cycleTime);
                // Animation progress (0 to 1)
                const progress = Math.min(1, (performance.now() - state.start) / total);
                // Call onHit at midpoint (impact)
                if (!hitTriggered && progress >= 0.5) {
                    hitTriggered = true;
                    if (typeof onHit === 'function') onHit();
                }
                if (elapsed >= total) {
                    return true;
                }
                return false;
            },
            draw(ctx) {
                ctx.save();
                // Use the same world-to-canvas transform as the main render
                ctx.translate(canvas.width/2 + (viewState.offsetX || 0), canvas.height/2 + (viewState.offsetY || 0));
                ctx.scale(viewState.zoom, viewState.zoom);
                ctx.translate(0, -CELL_SIZE * 2.0);

                // Get isometric positions
                const attackerIso = toIsometric(attacker.animX, attacker.animY);
                const targetIso = toIsometric(target.x, target.y);

                // Compute bottom corners and face size (match render)
                const tileBottom = { x: attackerIso.x, y: attackerIso.y + CELL_SIZE / 2 };
                const tileLeft = { x: attackerIso.x - CELL_SIZE / 2, y: attackerIso.y + CELL_SIZE / 4 };
                const tileRight = { x: attackerIso.x + CELL_SIZE / 2, y: attackerIso.y + CELL_SIZE / 4 };
                const bottomLeft = { x: (tileBottom.x + tileLeft.x) / 2, y: (tileBottom.y + tileLeft.y) / 2 };
                const bottomRight = { x: (tileBottom.x + tileRight.x) / 2, y: (tileBottom.y + tileRight.y) / 2 };
                const faceWidth = Math.abs(bottomRight.x - bottomLeft.x) * 0.9;
                const faceHeight = faceWidth;
                const handRadius = faceWidth * 0.04;
                const handYOffset = faceHeight * 0.15;
                const handXOffset = faceWidth * 0.38;

                // Compute world positions of both hands (match render)
                const leftHand = {
                    x: (bottomLeft.x + bottomRight.x) / 2 - handXOffset,
                    y: attackerIso.y + handYOffset
                };
                const rightHand = {
                    x: (bottomLeft.x + bottomRight.x) / 2 + handXOffset,
                    y: attackerIso.y + handYOffset
                };

                // Which hand is closer to the target?
                const distLeft = Math.hypot(leftHand.x - targetIso.x, leftHand.y - targetIso.y);
                const distRight = Math.hypot(rightHand.x - targetIso.x, rightHand.y - targetIso.y);
                const useLeft = distLeft < distRight;
                const handStart = useLeft ? leftHand : rightHand;
                // Mark which hand is animating on the attacker
                if (!attacker.isHandAnimating) {
                    attacker.isHandAnimating = true;
                    attacker.activeHand = useLeft ? 'left' : 'right';
                }

                // Animation progress (0 to 1)
                const progress = Math.min(1, (performance.now() - state.start) / total);
                // Hand moves from idle to target and back
                let handProgress = progress < 0.5 ? progress * 2 : (1 - progress) * 2;
                // Hand position along the path
                const handX = handStart.x + (targetIso.x - handStart.x) * handProgress;
                const handY = handStart.y + (targetIso.y - handStart.y) * handProgress;

                // Hand grows to double size at midpoint
                let scale = 1 + handProgress; // 1 at start/end, 2 at midpoint
                // Draw the hand (circle, use attacker's skin color)
                ctx.beginPath();
                ctx.arc(handX, handY, handRadius * scale, 0, 2 * Math.PI);
                let handColor = '#ffe0b3';
                if (attacker.facePalette && attacker.facePalette.light) {
                    handColor = attacker.facePalette.light;
                }
                ctx.fillStyle = handColor;
                ctx.shadowColor = '#000';
                ctx.shadowBlur = 6;
                ctx.fill();
                ctx.shadowBlur = 0;

                // Draw weapon icon on the animated hand
                if (attacker.activeHand === 'left' && attacker.leftHand && attacker.leftHand.icon) {
                    ctx.fillStyle = '#000';
                    ctx.font = '12px Arial';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(attacker.leftHand.icon, handX, handY);
                } else if (attacker.activeHand === 'right' && attacker.rightHand && attacker.rightHand.icon) {
                    ctx.fillStyle = '#000';
                    ctx.font = '12px Arial';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(attacker.rightHand.icon, handX, handY);
                }

                ctx.restore();
            }
        };

        const animator = (typeof Game !== 'undefined' && Game.animator) ? Game.animator : (typeof Animator !== 'undefined' ? Animator : null);
        if (animator && animator.add) animator.add(anim);
        else if (typeof Animator !== 'undefined' && Animator.add) Animator.add(anim);

        // Resolve when animation finishes; Animator will remove it when done
        // We poll Animator.isRunning in microtask to detect completion
        const check = setInterval(() => {
            const animator = (typeof Game !== 'undefined' && Game.animator) ? Game.animator : (typeof Animator !== 'undefined' ? Animator : null);
            const running = animator && typeof animator.isRunning === 'function' ? animator.isRunning() : (typeof Animator !== 'undefined' && Animator.isRunning ? Animator.isRunning() : false);
            if (!running) {
                clearInterval(check);
                // Clear hand animation state
                attacker.isHandAnimating = false;
                attacker.activeHand = undefined;
                resolve();
            }
        }, 20);
    });
}

// Animate a ranged attack with projectile using Animator overlays
function animateRangedAttack(attacker, target, duration) {
            // --- Gun recoil trigger ---
            if (!attacker.gunRecoil) {
                attacker.gunRecoil = { active: false, t: 0 };
            }
            attacker.gunRecoil.active = true;
            attacker.gunRecoil.t = 0;
    return new Promise((resolve) => {
        // Use attacker's speed to scale duration
        const animDurationForSpeed = (speed) => {
            const s = Math.max(typeof MIN_SPEED !== 'undefined' ? MIN_SPEED : 1, Math.min(typeof MAX_SPEED !== 'undefined' ? MAX_SPEED : 10, speed || 1));
            const fastFactor = 0.7, slowFactor = 1.15;
            const t = ((typeof MAX_SPEED !== 'undefined' ? MAX_SPEED : 10) - s) / ((typeof MAX_SPEED !== 'undefined' ? MAX_SPEED : 10) - (typeof MIN_SPEED !== 'undefined' ? MIN_SPEED : 1));
            const factor = fastFactor + (slowFactor - fastFactor) * t;
            let base = (gameState.battleSpeed || 150) * factor;
            if (typeof gameState.speedMode === 'string') {
                if (gameState.speedMode === 'fast') base *= 0.7;
                else if (gameState.speedMode === 'slow') base *= 1.3;
            }
            return Math.max(40, Math.round(base));
        };
        const total = animDurationForSpeed(attacker.stats.attackSpeed || attacker.stats.speed || 5);
        const state = { start: null };

        // Fix: handRadius must be defined for gun size math
        const attackerIso = toIsometric(attacker.animX, attacker.animY);
        const targetIso = toIsometric(target.x, target.y);
        const faceWidth = CELL_SIZE * 0.9;
        const handRadius = faceWidth * 0.09;
        const anim = {
            update(ts) {
                if (state.start === null) state.start = ts;
                const elapsed = ts - state.start;
                const t = Math.min(1, elapsed / total);
                this.progress = t;
                if (t >= 1) return true;
                return false;
            },
            draw(ctx) {
                ctx.save();
                const offsetX = canvas.width / 2;
                const offsetY = canvas.height / 2 - CELL_SIZE * 2.0;
                ctx.translate(offsetX, offsetY);

                // Calculate gun position using same math as gun rendering
                const tileBottom = { x: attackerIso.x, y: attackerIso.y + CELL_SIZE / 2 };
                const tileLeft = { x: attackerIso.x - CELL_SIZE / 2, y: attackerIso.y + CELL_SIZE / 4 };
                const tileRight = { x: attackerIso.x + CELL_SIZE / 2, y: attackerIso.y + CELL_SIZE / 4 };
                const bottomLeft = { x: (tileBottom.x + tileLeft.x) / 2, y: (tileBottom.y + tileLeft.y) / 2 };
                const bottomRight = { x: (tileBottom.x + tileRight.x) / 2, y: (tileBottom.y + tileRight.y) / 2 };
                
                const faceHeight = faceWidth;
                const handYOffset = faceHeight * 0.85;
                const handXOffset = faceWidth * 0.38;
                
                // Gun is on right hand, same position as in gun rendering
                const gunX = (bottomLeft.x + bottomRight.x) / 2 + handXOffset;
                const gunY = attackerIso.y + handYOffset;
                const gunW = handRadius * 5.2;
                const gunH = handRadius * 2.1;
                
                // Barrel tip (account for gun rotation of -Math.PI/12)
                const tipOffsetX = Math.cos(-Math.PI/12) * (gunW/2);
                const tipOffsetY = Math.sin(-Math.PI/12) * (gunW/2);
                const bulletStartX = gunX + tipOffsetX;
                const bulletStartY = gunY + tipOffsetY;

                // Bullet travels from gun to target
                const bulletX = bulletStartX + (targetIso.x - bulletStartX) * (this.progress || 0);
                const bulletY = bulletStartY + (targetIso.y - bulletStartY) * (this.progress || 0);

                // Draw smaller bullet
                ctx.fillStyle = '#ffaa44';
                ctx.strokeStyle = '#ff6600';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.arc(bulletX, bulletY, 2.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();

                // Muzzle flash at start of shot (first 20% of animation)
                if ((this.progress || 0) < 0.2) {
                    const flashAlpha = 1 - ((this.progress || 0) / 0.2);
                    const flashSize = 6 * (1 - (this.progress || 0) / 0.2);
                    
                    // Bright flash
                    ctx.fillStyle = `rgba(255, 200, 100, ${flashAlpha * 0.8})`;
                    ctx.beginPath();
                    ctx.arc(bulletStartX, bulletStartY, flashSize, 0, Math.PI * 2);
                    ctx.fill();
                    
                    // Outer glow
                    ctx.fillStyle = `rgba(255, 120, 40, ${flashAlpha * 0.4})`;
                    ctx.beginPath();
                    ctx.arc(bulletStartX, bulletStartY, flashSize * 1.8, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Smoke puff from gun barrel (appears and drifts upward for full duration)
                const smokeProgress = Math.min(1, (this.progress || 0) * 1.5);
                const smokeDrift = smokeProgress * 15; // Drift upward
                const smokeSpread = smokeProgress * 8; // Spread out
                const smokeAlpha = Math.max(0, 0.6 - smokeProgress * 0.6);
                
                if (smokeAlpha > 0) {
                    // Create wispy smoke using multiple circles
                    for (let i = 0; i < 3; i++) {
                        const angle = (i / 3) * Math.PI * 2 + smokeProgress * 0.5;
                        const smokeX = bulletStartX + Math.cos(angle) * smokeSpread;
                        const smokeY = bulletStartY - smokeDrift + Math.sin(angle) * smokeSpread;
                        const smokeSize = 3 + smokeProgress * 5;
                        
                        ctx.fillStyle = `rgba(100, 100, 100, ${smokeAlpha * 0.4})`;
                        ctx.beginPath();
                        ctx.arc(smokeX, smokeY, smokeSize, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }

                ctx.restore();
            }
        };

        const animator2 = (typeof Game !== 'undefined' && Game.animator) ? Game.animator : (typeof Animator !== 'undefined' ? Animator : null);
        if (animator2 && animator2.add) animator2.add(anim);
        else if (typeof Animator !== 'undefined' && Animator.add) Animator.add(anim);

        // After main projectile, if AoE present, run a short explosion sequence
        const check = setInterval(() => {
            const animator = (typeof Game !== 'undefined' && Game.animator) ? Game.animator : (typeof Animator !== 'undefined' ? Animator : null);
            const running = animator && typeof animator.isRunning === 'function' ? animator.isRunning() : (typeof Animator !== 'undefined' && Animator.isRunning ? Animator.isRunning() : false);
            if (!running) {
                clearInterval(check);
                if (attacker.skills.aoeRadius > 0) {
                    // small explosion animation
                    const explosion = {
                        start: null,
                        update(ts) {
                            if (this.start === null) this.start = ts;
                            const elapsed = ts - this.start;
                            this.phase = Math.min(1, elapsed / 150);
                            if (elapsed >= 150) return true;
                            return false;
                        },
                        draw(ctx) {
                            ctx.save();
                            const offsetX = canvas.width / 2;
                            const offsetY = canvas.height / 2 - CELL_SIZE * 2.0;
                            ctx.translate(offsetX, offsetY);
                            const targetIso = toIsometric(target.x, target.y);
                            ctx.strokeStyle = `rgba(255, 120, 40, ${1 - (this.phase || 0)})`;
                            ctx.lineWidth = 3;
                            ctx.beginPath();
                            ctx.arc(targetIso.x, targetIso.y + CELL_SIZE / 4,
                                    attacker.skills.aoeRadius * CELL_SIZE * (this.phase || 0), 0, Math.PI * 2);
                            ctx.stroke();
                            ctx.restore();
                        }
                    };
                    const animator3 = (typeof Game !== 'undefined' && Game.animator) ? Game.animator : (typeof Animator !== 'undefined' ? Animator : null);
                    if (animator3 && animator3.add) animator3.add(explosion);
                    else if (typeof Animator !== 'undefined' && Animator.add) Animator.add(explosion);
                    // wait for explosion to finish
                    const check2 = setInterval(() => {
                        if (!Animator.isRunning()) {
                            clearInterval(check2);
                            resolve();
                        }
                    }, 20);
                } else {
                    resolve();
                }
            }
        }, 20);
    });
}

// === ZOOM & PAN STATE ===
let viewState = {
    zoom: 1,
    minZoom: 1,
    maxZoom: 2.5,
    offsetX: 0,
    offsetY: 0,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    lastMouseX: 0,
    lastMouseY: 0
};

// Restore mouse wheel zoom
canvas.addEventListener('wheel', function(e) {
    e.preventDefault();
    const prevZoom = viewState.zoom;
    let zoom = viewState.zoom * (e.deltaY < 0 ? 1.1 : 0.9);
    zoom = Math.max(viewState.minZoom, Math.min(viewState.maxZoom, zoom));
    if (zoom === viewState.zoom) return;
    // Zoom to mouse position
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left - canvas.width / 2 - viewState.offsetX;
    const my = e.clientY - rect.top - canvas.height / 2 - viewState.offsetY;
    viewState.offsetX -= mx * (zoom / prevZoom - 1);
    viewState.offsetY -= my * (zoom / prevZoom - 1);
    viewState.zoom = zoom;
});

// Restore mouse drag panning (middle mouse or right mouse)
canvas.addEventListener('mousedown', function(e) {
    if (e.button === 0) { // left mouse only
        viewState.isDragging = true;
        viewState.dragStartX = e.clientX;
        viewState.dragStartY = e.clientY;
        canvas.style.cursor = 'grabbing';
    }
});

canvas.addEventListener('mousemove', function(e) {
    if (viewState.isDragging) {
        viewState.offsetX = viewState.startOffsetX + (e.clientX - viewState.dragStartX);
        viewState.offsetY = viewState.startOffsetY + (e.clientY - viewState.dragStartY);
    }
});
canvas.addEventListener('mouseup', function(e) {
    if (viewState.isDragging && e.button === 0) {
        viewState.isDragging = false;
        canvas.style.cursor = '';
    }
});
canvas.addEventListener('mouseleave', function(e) {
    if (viewState.isDragging) {
        viewState.isDragging = false;
        canvas.style.cursor = '';
    }
});

function updateCameraToFitFighters() {
    // Only zoom to action during battle phase
    if (gameState.phase !== 'battle') {
        cameraTarget.zoom = 1;
        cameraTarget.offsetX = 0;
        cameraTarget.offsetY = 0;
        return;
    }
    // Get all living fighters
    const allFighters = [...gameState.playerTeam, ...gameState.enemyTeam].filter(f => f.isAlive);
    if (allFighters.length === 0) return;
    // Find bounding box
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const f of allFighters) {
        minX = Math.min(minX, f.animX);
        minY = Math.min(minY, f.animY);
        maxX = Math.max(maxX, f.animX);
        maxY = Math.max(maxY, f.animY);
    }
    // Add more generous padding to ensure all fighters are visible
    const pad = 0.8;
    minX -= pad; minY -= pad; maxX += pad; maxY += pad;
    // Compute center, bias centerY upward to keep fighters in view
    const centerX = (minX + maxX) / 2;
    let centerY = (minY + maxY) / 2;
    // Shift centerX left and centerY up to better center the action
    centerX -= 1.5;
    centerY -= 2.5;
    // Compute required zoom to fit
    const groupWidth = maxX - minX + 1e-5;
    const groupHeight = maxY - minY + 1e-5;
    // Isometric grid: width is (w+h)*CELL_SIZE/2, height is (w+h)*CELL_SIZE/4
    const isoW = (groupWidth + groupHeight) * (CELL_SIZE / 2);
    const isoH = (groupWidth + groupHeight) * (CELL_SIZE / 4);
    const zoomX = canvas.width / isoW;
    const zoomY = canvas.height / isoH;
    let targetZoom = Math.min(zoomX, zoomY) * 0.42; // 0.42 = fill less of screen, more margin
    targetZoom = Math.max(viewState.minZoom, Math.min(viewState.maxZoom, targetZoom));
    // Compute isometric center
    const iso = toIsometric(centerX, centerY);
    // Target offset to center group
    let targetOffsetX = -iso.x;
    let targetOffsetY = -iso.y;
    // Clamp so the bounding box is always visible
    const isoMin = toIsometric(minX, minY);
    const isoMax = toIsometric(maxX, maxY);
    const halfW = (canvas.width / 2) / targetZoom;
    const halfH = (canvas.height / 2) / targetZoom;
    // Clamp so min/max never go off screen
    targetOffsetX = Math.min(targetOffsetX, halfW - isoMin.x);
    targetOffsetX = Math.max(targetOffsetX, -halfW - isoMax.x);
    targetOffsetY = Math.min(targetOffsetY, halfH - isoMin.y);
    targetOffsetY = Math.max(targetOffsetY, -halfH - isoMax.y);
    // Animate camera target
    cameraTarget.zoom = targetZoom;
    cameraTarget.offsetX = targetOffsetX;
    cameraTarget.offsetY = targetOffsetY;
}

function animateCamera() {
    // Smoothly interpolate viewState toward cameraTarget
    // (Dynamic camera disabled)
    viewState.zoom = 1;
    viewState.offsetX = 0;
    viewState.offsetY = 0;
    clampPan();
}
    // No-op
    // updateCameraToFitFighters();
    // animateCamera();

function clampPan() {
    // Only allow panning if zoomed in
    if (viewState.zoom <= viewState.minZoom + 0.01) {
        viewState.offsetX = 0;
        viewState.offsetY = 0;
        return;
    }
    // Calculate max pan so you can't move the board out of view
    const gridPixelWidth = CELL_SIZE * GRID_SIZE * 2;
    const gridPixelHeight = CELL_SIZE * GRID_SIZE;
    const viewW = canvas.width / viewState.zoom;
    const viewH = canvas.height / viewState.zoom;
    const maxX = (gridPixelWidth - viewW) / 2;
    const maxY = (gridPixelHeight - viewH) / 2;
    viewState.offsetX = Math.max(-maxX, Math.min(maxX, viewState.offsetX));
    viewState.offsetY = Math.max(-maxY, Math.min(maxY, viewState.offsetY));
}

canvas.addEventListener('wheel', function(e) {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    // Convert mouse to world coords
    const worldX = (mouseX - canvas.width/2 - viewState.offsetX) / viewState.zoom;
    const worldY = (mouseY - canvas.height/2 - viewState.offsetY) / viewState.zoom;
    // Zoom in/out
    let newZoom = viewState.zoom * (e.deltaY < 0 ? 1.15 : 1/1.15);
    newZoom = Math.max(viewState.minZoom, Math.min(viewState.maxZoom, newZoom));
    // Adjust offset so zoom centers on mouse
    viewState.offsetX += (viewState.zoom - newZoom) * worldX;
    viewState.offsetY += (viewState.zoom - newZoom) * worldY;
    viewState.zoom = newZoom;
    clampPan();
    try { requestRender(); } catch (e) { if (typeof render === 'function') render(); }
}, { passive: false });

canvas.addEventListener('mousedown', function(e) {
    if ((e.button === 0 || e.button === 1 || e.button === 2) && viewState.zoom > viewState.minZoom + 0.01) {
        viewState.isDragging = true;
        viewState.dragStartX = e.clientX - viewState.offsetX;
        viewState.dragStartY = e.clientY - viewState.offsetY;
        // Prevent context menu if right mouse
        if (e.button === 2) e.preventDefault();
    }
});
// Prevent context menu on right click for canvas (so right-drag pans)
canvas.addEventListener('contextmenu', function(e) {
    e.preventDefault();
});
window.addEventListener('mousemove', function(e) {
    if (viewState.isDragging) {
        viewState.offsetX = e.clientX - viewState.dragStartX;
        viewState.offsetY = e.clientY - viewState.dragStartY;
        clampPan();
        try { requestRender(); } catch (e) { if (typeof render === 'function') render(); }
    }
});
window.addEventListener('mouseup', function(e) {
    if (e.button === 0 || e.button === 1 || e.button === 2) viewState.isDragging = false;
});
