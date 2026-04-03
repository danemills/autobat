// =======================
import { computeAction } from './systems/AISystem.js';
    updateUI();
    requestRender();
}

// Duplicate an existing fighter
function duplicateFighter(fighterId) {
    const original = gameState.playerTeam.find(f => f.id === fighterId);
    if (!original) return;

    const cost = original.computeCost();
    if (gameState.availablePoints < cost) {
        Game.api.addLog(`Need ${cost} points to duplicate Fighter #${fighterId}`);
        return;
    }

    // Check if there's room
    const playerPositions = [];
    for (let y = 0; y < 3; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
            if (!isOccupied(x, y)) {
                playerPositions.push({x, y});
            }
        }
    }

    if (playerPositions.length === 0) {
        Game.api.addLog('No room for more fighters!');
        return;
    }

    // Store the fighter to duplicate and enter placement mode
    gameState.pendingDuplicate = original;
    gameState.placementMode = true;
    // Also store items for duplicate
    gameState.pendingFighterItems = original.items ? original.items.slice(0, 2) : [];
    Game.api.addLog(`Click to place duplicate of Fighter #${fighterId} (${cost} pts)`);
    updateUI();
    requestRender();
}

// Delete a fighter from the player team
function deleteFighter(fighterId) {
    const index = gameState.playerTeam.findIndex(f => f.id === fighterId);
    if (index === -1) return;

    const fighter = gameState.playerTeam[index];
    gameState.playerTeam.splice(index, 1);
    gameState.availablePoints += fighter.computeCost();
    updateUI();
    requestRender();
    Game.api.addLog(`Removed Fighter #${fighterId} (refunded ${fighter.computeCost()} pts)`);
}

// Upgrade a fighter with a specific upgrade type
function upgradeFighter(fighterId, upgradeType) {
    if (gameState.availablePoints < 1) return;

    const fighter = gameState.playerTeam.find(f => f.id === fighterId);
    if (!fighter) return;

    switch(upgradeType) {
        case 'hp':
            fighter.stats.hp++;
            fighter.stats.maxHp++;
            break;
        case 'move':
            fighter.stats.moveRange++;
            break;
        case 'diagonal':
            if (!fighter.skills.diagonalMelee) {
                fighter.skills.diagonalMelee = true;
            }
            break;
        case 'pierce':
            if (!fighter.skills.pierceAttack) {
                fighter.skills.pierceAttack = true;
            }
            break;
        case 'ranged':
            if (!fighter.skills.rangedAttack) {
                fighter.skills.rangedAttack = true;
                fighter.stats.attackRange = 3;
            }
            break;
        case 'rangedRange':
            if (fighter.skills.rangedAttack) {
                fighter.stats.attackRange++;
            }
            break;
        case 'attacks':
            fighter.stats.attacksPerTurn++;
            break;
        case 'projectiles':
            if (fighter.skills.rangedAttack) {
                fighter.skills.multipleProjectiles++;
            }
            break;
        case 'aoe':
            if (fighter.skills.rangedAttack) {
                fighter.skills.aoeRadius++;
            }
            break;
        case 'shield':
            fighter.skills.shield++;
            break;
        case 'speed':  // legacy — fallthrough
        case 'moveSpeed':
            fighter.stats.moveSpeed   = (fighter.stats.moveSpeed   || 5) + 1;
            break;
        case 'attackSpeed':
            fighter.stats.attackSpeed = (fighter.stats.attackSpeed || 5) + 1;
            break;
    }

    gameState.availablePoints--;
    updateUI();
    requestRender();
    Game.api.addLog(`Upgraded Fighter #${fighterId}: ${upgradeType}`);
}

// =======================
// TEAM GENERATION
// =======================

// Generate enemy team based on player's point spending or force full budget
function generateEnemyTeam(forceFull = false) {
    console.log('generateEnemyTeam called, forceFull=', !!forceFull);
    // Calculate how many points the player spent (unless forcing full budget)
    const startingPoints = getStartingPoints();
    const playerSpentPoints = startingPoints - gameState.availablePoints;
    const totalPoints = forceFull ? startingPoints : playerSpentPoints;
    
    // Create potential enemy spawn positions on the right side
    const enemyPositions = [];
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 6; x < GRID_SIZE; x++) {
            enemyPositions.push({x, y});
        }
    }

    // Determine number of fighters (3 points each)
    const maxFighters = Math.min(Math.floor(totalPoints / FIGHTER_COST), enemyPositions.length);
    // Choose a random number of fighters between 1 and maxFighters (inclusive)
    const numFighters = Math.max(1, Math.floor(Math.random() * maxFighters) + 1);
    const pointsForFighters = numFighters * FIGHTER_COST;
    let upgradePoints = totalPoints - pointsForFighters;

    gameState.enemyTeam = [];

    for (let i = 0; i < numFighters; i++) {
        const posIndex = Math.floor(Math.random() * enemyPositions.length);
        const pos = enemyPositions.splice(posIndex, 1)[0];
        const fighter = new Fighter(gameState.nextFighterId++, 'enemy', pos.x, pos.y);
        fighter.stats.moveSpeed   = Math.floor(Math.random() * 6) + 5; // 5-10
        fighter.stats.attackSpeed = Math.floor(Math.random() * 6) + 5; // 5-10
        // 40% gun, 40% brass knuckles, 20% neither, never both
        const roll = Math.random();
        fighter.items = [];
        if (roll < 0.4) {
            fighter.items.push('basicGun');
            ITEM_DEFS.basicGun.applyToFighter(fighter);
        } else if (roll < 0.8) {
            fighter.items.push('brassKnuckles');
            ITEM_DEFS.brassKnuckles.applyToFighter(fighter);
        }
        // If ranged upgrade is applied later, type will be set to 'ranged'
        gameState.enemyTeam.push(fighter);
    }

    // Distribute upgrade points randomly
    const upgradeTypes = ['hp', 'move', 'diagonal', 'pierce', 'ranged', 'rangedRange', 'attacks', 'projectiles', 'aoe', 'shield', 'speed'];
    
    while (upgradePoints > 0) {
        const fighter = gameState.enemyTeam[Math.floor(Math.random() * gameState.enemyTeam.length)];
        const upgrade = upgradeTypes[Math.floor(Math.random() * upgradeTypes.length)];

        switch(upgrade) {
            case 'hp':
                fighter.stats.hp++;
                fighter.stats.maxHp++;
                break;
            case 'move':
                if (fighter.stats.moveRange < 4) fighter.stats.moveRange++;
                break;
            case 'diagonal':
                if (!fighter.skills.diagonalMelee) {
                    fighter.skills.diagonalMelee = true;
                }
                break;
            case 'pierce':
                if (!fighter.skills.pierceAttack) {
                    fighter.skills.pierceAttack = true;
                }
                break;
            case 'ranged':
                if (!fighter.skills.rangedAttack && !(fighter.items && fighter.items.includes('brassKnuckles'))) {
                    fighter.skills.rangedAttack = true;
                    fighter.skills.meleeAttack = false;
                    fighter.type = 'ranged';
                    fighter.stats.attackRange = 3;
                }
                break;
            case 'rangedRange':
                if (fighter.skills.rangedAttack && fighter.stats.attackRange < 7) {
                    fighter.stats.attackRange++;
                }
                break;
            case 'attacks':
                if (fighter.stats.attacksPerTurn < 3) fighter.stats.attacksPerTurn++;
                break;
            case 'projectiles':
                if (fighter.skills.rangedAttack && fighter.skills.multipleProjectiles < 3) {
                    fighter.skills.multipleProjectiles++;
                }
                break;
            case 'aoe':
                if (fighter.skills.rangedAttack && fighter.skills.aoeRadius < 2) {
                    fighter.skills.aoeRadius++;
                }
                break;
            case 'shield':
                if (fighter.skills.shield < 2) fighter.skills.shield++;
                break;
            case 'moveSpeed':
                fighter.stats.moveSpeed   = (fighter.stats.moveSpeed   || 5) + 1;
                break;
            case 'attackSpeed':
                fighter.stats.attackSpeed = (fighter.stats.attackSpeed || 5) + 1;
                break;
        }

        upgradePoints--;
    }

    Game.api.addLog(`Enemy team generated: ${numFighters} fighters with ${totalPoints} total points`);
    console.log('enemyTeam:', gameState.enemyTeam.map(f => ({id: f.id, x: f.x, y: f.y}))); 
    // Immediately update UI and redraw so the generated enemies appear without delay
    try { updateUI(); } catch (e) { console.warn('updateUI missing', e); }
    try { requestRender(); } catch (e) { console.warn('requestRender missing', e); }
}

// Generate a random player team
function generateRandomTeam() {
    // Block if players have been deployed from roster
    try {
        if (window.game && window.game.scene) {
            const battleScene = window.game.scene.getScene('BattleScene');
            if (battleScene && battleScene.placementManager && battleScene.placementManager.placedPlayers.size > 0) {
                alert('You have players deployed from the roster. Hit Start Battle to begin, or Reset to start over.');
                return;
            }
        }
    } catch(e) {}
    // Clear existing team
    gameState.playerTeam = [];
    gameState.availablePoints = getStartingPoints();
    
    const playerPositions = [];
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < 3; x++) {
            playerPositions.push({x, y});
        }
    }
    
    // Randomly decide how many fighters (at least 1, max 9)
    const maxFighters = Math.min(Math.floor(getStartingPoints() / FIGHTER_COST), playerPositions.length);
    const numFighters = Math.floor(Math.random() * maxFighters) + 1;
    
    // Create fighters with random speed 1-10 and random items (basicGun or brassKnuckles, never both)
    for (let i = 0; i < numFighters; i++) {
        const posIndex = Math.floor(Math.random() * playerPositions.length);
        const pos = playerPositions.splice(posIndex, 1)[0];
        const fighter = new Fighter(gameState.nextFighterId++, 'player', pos.x, pos.y);
        fighter.stats.moveSpeed   = Math.floor(Math.random() * 6) + 5; // 5-10
        fighter.stats.attackSpeed = Math.floor(Math.random() * 6) + 5; // 5-10
        // 40% gun, 40% brass knuckles, 20% neither, never both
        const roll = Math.random();
        if (roll < 0.4) {
            fighter.items.push('basicGun');
            ITEM_DEFS.basicGun.applyToFighter(fighter);
            gameState.availablePoints -= ITEM_DEFS.basicGun.cost;
        } else if (roll < 0.8) {
            fighter.items.push('brassKnuckles');
            ITEM_DEFS.brassKnuckles.applyToFighter(fighter);
            gameState.availablePoints -= ITEM_DEFS.brassKnuckles.cost;
        }
        gameState.playerTeam.push(fighter);
        gameState.availablePoints -= FIGHTER_COST;
    }
    
    // Distribute remaining points randomly as upgrades
    const upgradeTypes = ['hp', 'move', 'diagonal', 'pierce', 'ranged', 'rangedRange', 'attacks', 'projectiles', 'aoe', 'shield', 'moveSpeed', 'attackSpeed'];

    while (gameState.availablePoints > 0) {
        const fighter = gameState.playerTeam[Math.floor(Math.random() * gameState.playerTeam.length)];
        const upgrade = upgradeTypes[Math.floor(Math.random() * upgradeTypes.length)];

        switch(upgrade) {
            case 'hp':
                fighter.stats.hp++;
                fighter.stats.maxHp++;
                fighter.totalCost++;
                break;
            case 'move':
                if (fighter.stats.moveRange < 4) {
                    fighter.stats.moveRange++;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'diagonal':
                if (!fighter.skills.diagonalMelee) {
                    fighter.skills.diagonalMelee = true;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'pierce':
                if (!fighter.skills.pierceAttack) {
                    fighter.skills.pierceAttack = true;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'ranged':
                if (!fighter.skills.rangedAttack) {
                    fighter.skills.rangedAttack = true;
                    fighter.skills.meleeAttack = false;
                    fighter.type = 'ranged';
                    fighter.stats.attackRange = 3;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'rangedRange':
                if (fighter.skills.rangedAttack && fighter.stats.attackRange < 5) {
                    fighter.stats.attackRange++;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'attacks':
                if (fighter.stats.attacksPerTurn < 3) {
                    fighter.stats.attacksPerTurn++;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'projectiles':
                if (fighter.skills.rangedAttack && fighter.skills.multipleProjectiles < 3) {
                    fighter.skills.multipleProjectiles++;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'aoe':
                if (fighter.skills.rangedAttack && fighter.skills.aoeRadius < 2) {
                    fighter.skills.aoeRadius++;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'shield':
                if (fighter.skills.shield < 2) {
                    fighter.skills.shield++;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'speed':  // legacy
            case 'moveSpeed':
                if ((fighter.stats.moveSpeed || 5) < 10) {
                    fighter.stats.moveSpeed = (fighter.stats.moveSpeed || 5) + 1;
                    fighter.totalCost++;
                } else continue;
                break;
            case 'attackSpeed':
                if ((fighter.stats.attackSpeed || 5) < 10) {
                    fighter.stats.attackSpeed = (fighter.stats.attackSpeed || 5) + 1;
                    fighter.totalCost++;
                } else continue;
                break;
        }
        gameState.availablePoints--;
    }
    
    Game.api.addLog(`Generated random team with ${numFighters} fighters!`);
    updateUI();
    requestRender();
}

// =======================
// BATTLE LOGIC
// =======================

// Start the battle phase
function startBattle() {
    if (gameState.playerTeam.length === 0) return;

    // Clear any Phaser placement containers so they don't ghost over the legacy battle renderer
    try {
        if (window.game && window.game.scene) {
            const battleScene = window.game.scene.getScene('BattleScene');
            if (battleScene) {
                if (battleScene.placementManager) battleScene.placementManager.clearAllPlacements();
                // drawPlacedPlayers with empty placements destroys all visual containers
                if (typeof battleScene.drawPlacedPlayers === 'function') battleScene.drawPlacedPlayers();
                if (typeof battleScene.clearAllSprites === 'function') battleScene.clearAllSprites();
            }
        }
    } catch(e) {}

    gameState.phase = 'battle';
    gameState.selectedFighter = null;
    hideUpgradePanel();
    // Only generate an enemy team if one hasn't been created via the UI
    if (!gameState.enemyTeam || gameState.enemyTeam.length === 0) {
        Game.api.generateEnemyTeam();
    } else {
        Game.api.addLog('Using pre-generated enemy team.');
        // Ensure UI reflects existing enemy team
        try { Game.api.updateUI(); } catch (e) {}
        try { if (Game && Game.api && Game.api.requestRender) Game.api.requestRender(); else if (Game && Game.api && Game.api.render) Game.api.render(); } catch (e) {}
    }
    gameState.turnNumber = 0;
    gameState.currentTurn = 'player';

    document.getElementById('addFighterBtn').style.display = 'none';
    document.getElementById('randomTeamBtn').style.display = 'none';
    document.getElementById('startBattleBtn').style.display = 'none';
    document.getElementById('resetBtn').style.display = 'block';

    updateUI();
    requestRender();
    Game.api.addLog('=== BATTLE START ===');
    
    singleStepMode = false;
    if (battleTimeoutId) clearTimeout(battleTimeoutId);
    battleTimeoutId = setTimeout(runBattleTurn, 1000);
}

// Keyboard controls: Space toggles start/stop battle; Tab advances one step when paused
document.addEventListener('keydown', function (e) {
    // Ignore key events when an input or editable element is focused
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;

    if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (gameState.phase === 'battle') {
            // Pause continuous battle
            stopBattle();
        } else {
            // Resume/start continuous battle from any non-battle phase
            if (battleTimeoutId) clearTimeout(battleTimeoutId);
            singleStepMode = false;
            gameState.phase = 'battle';
            battleTimeoutId = setTimeout(runBattleTurn, 0);
            Game.api.addLog('=== BATTLE RESUMED ===');
        }
    }

    if (e.code === 'Tab' || e.key === 'Tab') {
        e.preventDefault();
        // Always single-step, regardless of phase
        if (battleTimeoutId) clearTimeout(battleTimeoutId);
        singleStepMode = true;
        gameState.phase = 'battle';
        runBattleTurn();
    }
});

// ORIGINAL runBattleTurn - DO NOT DELETE (uncomment to revert)
// async function runBattleTurn() {
//     if (gameState.phase !== 'battle') return;

//     gameState.turnNumber++;
//     Game.api.addLog(`--- Round ${gameState.turnNumber} ---`);

//     // Gather all living fighters and sort by speed (highest first)
//     // On speed ties, alternate between teams for fairness
//     const allFighters = [...gameState.playerTeam, ...gameState.enemyTeam]
//         .filter(f => f.isAlive)
//         .sort((a, b) => {
//             if (b.stats.speed !== a.stats.speed) {
//                 return b.stats.speed - a.stats.speed; // Higher speed goes first
//             }
//             // Tie-breaker: alternate teams by comparing team names
//             return a.team.localeCompare(b.team);
//         });

//     // Reorder to interleave teams when speeds are equal
//     const sortedFighters = [];
//     const playerFighters = allFighters.filter(f => f.team === 'player');
//     const enemyFighters = allFighters.filter(f => f.team === 'enemy');
    
//     let pi = 0, ei = 0;
//     while (pi < playerFighters.length || ei < enemyFighters.length) {
//         if (pi < playerFighters.length) sortedFighters.push(playerFighters[pi++]);
//         if (ei < enemyFighters.length) sortedFighters.push(enemyFighters[ei++]);
//     }

//     try {
//         // Move all fighters first
//         for (const fighter of sortedFighters) {
//             if (!fighter.isAlive) continue;
//             // Compute intended move
//             const reserved = new Set([...gameState.playerTeam, ...gameState.enemyTeam].filter(f => f.isAlive && f.id !== fighter.id).map(f => `${f.x},${f.y}`));
//             const act = computeAction(fighter, reserved);
//             if (act && act.move) {
//                 const dur = animDurationForSpeed(fighter.stats.speed);
//                 await animateMovement(fighter, act.move.from.x, act.move.from.y, act.move.to.x, act.move.to.y, dur);
//                 fighter.x = act.move.to.x;
//                 fighter.y = act.move.to.y;
//                 fighter.animX = act.move.to.x;
//                 fighter.animY = act.move.to.y;
//             }
//         }

//         // After all movement, process attacks
//         for (const fighter of sortedFighters) {
//             if (!fighter.isAlive) continue;
//             // Find enemies
//             const enemies = fighter.team === 'player' ? gameState.enemyTeam : gameState.playerTeam;
//             const aliveEnemies = enemies.filter(e => e.isAlive);
//             if (aliveEnemies.length === 0) continue;

//             // Get all enemies in range
//             const inRange = getEnemiesInRange(fighter, aliveEnemies);
//             if (inRange.length === 0) continue;

//             // Attack a random enemy in range (or all, if attacksPerTurn > 1)
//             let attacksLeft = fighter.stats.attacksPerTurn || 1;
//             const alreadyAttacked = new Set();
//             while (attacksLeft > 0 && inRange.length > 0) {
//                 // Pick a random target not already attacked
//                 const possibleTargets = inRange.filter(e => !alreadyAttacked.has(e.id) && e.isAlive);
//                 if (possibleTargets.length === 0) break;
//                 const target = possibleTargets[Math.floor(Math.random() * possibleTargets.length)];
//                 alreadyAttacked.add(target.id);
//                 await attackEnemy(fighter, target);
//                 attacksLeft--;
//             }
//         }
//     } catch (e) {
//         console.error('Error in runBattleTurn:', e);
//     }

//     // Check for win condition and continue battle if not over
//     if (!checkWinCondition() && !singleStepMode && gameState.phase === 'battle') {
//         battleTimeoutId = setTimeout(runBattleTurn, 0);
//     }
// }

// NEW SPEED TICK runBattleTurn
async function runBattleTurn() {
    if (gameState.phase !== 'battle') return;

    gameState.turnNumber++;
    updateUI(); // Update UI to show new turn number
    Game.api.addLog(`--- Tick ${gameState.turnNumber} ---`);

    // Gather all living fighters
    const allFighters = [...gameState.playerTeam, ...gameState.enemyTeam].filter(f => f.isAlive);

    // Accumulate tallies for all fighters
    for (const fighter of allFighters) {
        fighter.moveTally   = (fighter.moveTally   || 0) + (fighter.stats.moveSpeed   || 5);
        fighter.attackTally = (fighter.attackTally || 0) + (fighter.stats.attackSpeed || 5);
    }

    // Find fighters ready to act (either tally >= 10)
    const readyFighters = allFighters.filter(f => (f.moveTally || 0) >= 10 || (f.attackTally || 0) >= 10);

    if (readyFighters.length === 0) {
        // No one ready—advance to next tick
        if (!singleStepMode && gameState.phase === 'battle') {
            battleTimeoutId = setTimeout(runBattleTurn, gameState.battleSpeed);
        }
        return;
    }

    // Sort ready fighters: highest tally first, then max speed, then team alternation
    readyFighters.sort((a, b) => {
        const aTally = Math.max(a.moveTally || 0, a.attackTally || 0);
        const bTally = Math.max(b.moveTally || 0, b.attackTally || 0);
        if (bTally !== aTally) return bTally - aTally;
        const aSpd = Math.max(a.stats.moveSpeed || 0, a.stats.attackSpeed || 0);
        const bSpd = Math.max(b.stats.moveSpeed || 0, b.stats.attackSpeed || 0);
        if (bSpd !== aSpd) return bSpd - aSpd;
        return a.team.localeCompare(b.team);
    });

    try {
        // Process each ready fighter
        for (const fighter of readyFighters) {
            if (!fighter.isAlive) continue;

            // Compute action (reuse existing computeAction logic)
            const reserved = new Set([...gameState.playerTeam, ...gameState.enemyTeam].filter(f => f.isAlive && f.id !== fighter.id).map(f => `${f.x},${f.y}`));
            const act = computeAction(fighter, reserved);

            // Move if needed
            if (act && act.move && (fighter.moveTally || 0) >= 10) {
                const dur = animDurationForSpeed(fighter.stats.moveSpeed || 5);
                // Always start animation from current visual position (animX/Y), not logical position (x/y)
                const fromX = fighter.animX !== undefined ? fighter.animX : fighter.x;
                const fromY = fighter.animY !== undefined ? fighter.animY : fighter.y;
                await animateMovement(fighter, fromX, fromY, act.move.to.x, act.move.to.y, dur);
                fighter.x = act.move.to.x;
                fighter.y = act.move.to.y;
                fighter.animX = act.move.to.x;
                fighter.animY = act.move.to.y;
            }
            if ((fighter.moveTally || 0) >= 10) fighter.moveTally -= 10;

            // Attack if attack tally is ready
            if ((fighter.attackTally || 0) >= 10) {
                const enemies = fighter.team === 'player' ? gameState.enemyTeam : gameState.playerTeam;
                const aliveEnemies = enemies.filter(e => e.isAlive);
                if (aliveEnemies.length > 0) {
                    const inRange = getEnemiesInRange(fighter, aliveEnemies);
                    if (inRange.length > 0) {
                        let attacksLeft = fighter.stats.attacksPerTurn || 1;
                        const alreadyAttacked = new Set();
                        while (attacksLeft > 0 && inRange.length > 0) {
                            const possibleTargets = inRange.filter(e => !alreadyAttacked.has(e.id) && e.isAlive);
                            if (possibleTargets.length === 0) break;
                            const target = possibleTargets[Math.floor(Math.random() * possibleTargets.length)];
                            alreadyAttacked.add(target.id);
                            await attackEnemy(fighter, target);
                            attacksLeft--;
                        }
                    }
                }
                fighter.attackTally -= 10;
            }
        }
    } catch (e) {
        console.error('Error in runBattleTurn:', e);
    }

    // Check win condition and continue if not over
    if (!checkWinCondition() && !singleStepMode && gameState.phase === 'battle') {
        battleTimeoutId = setTimeout(runBattleTurn, gameState.battleSpeed);
    }
}

// Calculate manhattan distance between two positions
function manhattanDistance(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

// Standalone BFS pathfinding function (returns array of {x, y} from start to goal, or null if blocked)
function findPath(start, goal, isBlocked, maxSteps = 99) {
    // isBlocked(x, y) should return true if the tile is blocked
    const queue = [];
    const visited = new Set();
    const parent = {};
    const key = (x, y) => `${x},${y}`;
    queue.push({x: start.x, y: start.y, steps: 0});
    visited.add(key(start.x, start.y));
    let found = false;
    while (queue.length > 0) {
        const curr = queue.shift();
        if (curr.x === goal.x && curr.y === goal.y) {
            found = true;
            break;
        }
        if (curr.steps >= maxSteps) continue;
        for (const [dx, dy] of [[0,1],[1,0],[0,-1],[-1,0]]) {
            const nx = curr.x + dx;
            const ny = curr.y + dy;
            if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE) continue;
            if (isBlocked(nx, ny)) continue;
            const k = key(nx, ny);
            if (visited.has(k)) continue;
            visited.add(k);
            parent[k] = {x: curr.x, y: curr.y};
            queue.push({x: nx, y: ny, steps: curr.steps + 1});
        }
    }
    if (!found) return null;
    // Reconstruct path
    const path = [];
    let curr = key(goal.x, goal.y);
    while (curr !== key(start.x, start.y)) {
        const pos = parent[curr];
        if (!pos) return null;
        path.unshift(pos);
        curr = key(pos.x, pos.y);
    }
    path.push(goal);
    return path;
}

// Get all enemies in attack range of a fighter
function getEnemiesInRange(fighter, enemies) {
    const inRange = [];

    for (const enemy of enemies) {
        if (!enemy.isAlive) continue;

        if (fighter.skills.rangedAttack) {
            const dist = distance(fighter, enemy);
            if (dist <= fighter.stats.attackRange) {
                inRange.push(enemy);
            }
        }

        if (fighter.skills.meleeAttack) {
            const mDist = manhattanDistance(fighter, enemy);
            if (mDist === 1) {
                inRange.push(enemy);
            } else if (fighter.skills.diagonalMelee) {
                const dx = Math.abs(fighter.x - enemy.x);
                const dy = Math.abs(fighter.y - enemy.y);
                if (dx === 1 && dy === 1) {
                    inRange.push(enemy);
                }
            }
        }
    }

    return inRange;
}

// Execute an attack from attacker to target (instant, no animation)
function attackEnemyInstant(attacker, target) {
    let damage = attacker.stats.damage;
    damage = Math.max(1, damage - target.skills.shield);

    // Apply damage
    target.stats.hp -= damage;
    if (target.stats.hp <= 0) {
        target.isAlive = false;
        target.stats.hp = 0;
    }

    // Trigger head recoil and damage number animation (keep visual feedback)
    if (target.headRecoil) {
        target.headRecoil.active = true;
        target.headRecoil.t = 0;
        target.headRecoil.dir = { x: target.x - attacker.x, y: target.y - attacker.y };
    }
    if (target.damageRecoil) {
        target.damageRecoil.active = true;
        target.damageRecoil.t = 0;
        target.damageRecoil.value = damage;
        target.damageRecoil.dir = { x: target.x - attacker.x, y: target.y - attacker.y };
    }

    // Log the attack
    Game.api.addLog(`${attacker.name} attacks ${target.name} for ${damage} damage`, 'damage');
    updateUI();
}

// Execute an attack from attacker to target
async function attackEnemy(attacker, target) {
    const attackType = attacker.skills.rangedAttack ? 'ranged' : 'melee';
    
    if (attackType === 'ranged') {
        if (typeof window.animateRangedAttack === 'function') {
            await window.animateRangedAttack(attacker, target);
        } else if (typeof animateRangedAttack === 'function') {
            await animateRangedAttack(attacker, target);
        }
    } else {
        if (typeof window.animateMeleeAttack === 'function') {
            await window.animateMeleeAttack(attacker, target);
        } else if (typeof animateMeleeAttack === 'function') {
            await animateMeleeAttack(attacker, target);
        }
    }

    let damage = attacker.stats.damage;
    damage = Math.max(1, damage - target.skills.shield);

    // Trigger head recoil and damage number animation
    if (target.headRecoil) {
        target.headRecoil.active = true;
        target.headRecoil.t = 0;
        // Direction: away from attacker
        target.headRecoil.dir = { x: target.x - attacker.x, y: target.y - attacker.y };
    }
    if (target.damageRecoil) {
        target.damageRecoil.active = true;
        target.damageRecoil.t = 0;
        target.damageRecoil.value = damage;
        target.damageRecoil.dir = { x: target.x - attacker.x, y: target.y - attacker.y };
    }

    target.stats.hp -= damage;

    const targetName = formatFighterName(target);
    const attackLabel = attackType === 'ranged' ? 'performs a ranged attack on' : 'attacks';
    // Optionally show a floating message for damage here if desired
    if (target.stats.hp <= 0 && target.isAlive) {
        target.isAlive = false;
        target.stats.hp = 0;
        const iso = toIsometric(target.animX, target.animY);
        const screenX = canvas.width/2 + viewState.offsetX + iso.x * viewState.zoom;
        const screenY = canvas.height/2 + viewState.offsetY + iso.y * viewState.zoom;
        let weapon = 'melee';
        if (attacker.skills.rangedAttack) weapon = 'gun';
        else if (attacker.items && attacker.items.includes('brassKnuckles')) weapon = 'brass knuckles';
        showFloatingMessage(`${formatFighterName(target)} was killed by ${weapon} by ${formatFighterName(attacker)}!`, 'damage', {side: 'left'});
        requestRender(); // Force re-render to remove dead fighter
    }

    // Handle pierce attack
    if (attacker.skills.pierceAttack && attackType === 'melee') {
        const behind = getFighterBehind(attacker, target);
        if (behind && behind.isAlive) {
            let pierceDamage = Math.max(1, attacker.stats.damage - behind.skills.shield);
            behind.stats.hp = Math.max(0, behind.stats.hp - pierceDamage);
            if (behind.stats.hp <= 0 && behind.isAlive) {
                behind.isAlive = false;
                behind.stats.hp = 0;
                const iso = toIsometric(behind.animX, behind.animY);
                const screenX = canvas.width/2 + viewState.offsetX + iso.x * viewState.zoom;
                const screenY = canvas.height/2 + viewState.offsetY + iso.y * viewState.zoom;
                let weapon = 'melee';
                if (attacker.skills.rangedAttack) weapon = 'gun';
                else if (attacker.items && attacker.items.includes('brassKnuckles')) weapon = 'brass knuckles';
                showFloatingMessage(`${formatFighterName(behind)} was killed by ${weapon} (pierce) by ${formatFighterName(attacker)}!`, 'damage', {side: 'left'});
            }
        }
    }

    // Handle AoE
    if (attacker.skills.rangedAttack && attacker.skills.aoeRadius > 0) {
        const enemies = target.team === 'player' ? gameState.playerTeam : gameState.enemyTeam;
        for (const enemy of enemies) {
            if (enemy.id === target.id || !enemy.isAlive) continue;
            const dist = distance(target, enemy);
            if (dist <= attacker.skills.aoeRadius) {
                let aoeDamage = Math.max(0, Math.floor(attacker.stats.damage / 2) - enemy.skills.shield);
                enemy.stats.hp = Math.max(0, enemy.stats.hp - aoeDamage);
                if (enemy.stats.hp <= 0 && enemy.isAlive) {
                    enemy.isAlive = false;
                    enemy.stats.hp = 0;
                    const iso = toIsometric(enemy.animX, enemy.animY);
                    const screenX = canvas.width/2 + viewState.offsetX + iso.x * viewState.zoom;
                    const screenY = canvas.height/2 + viewState.offsetY + iso.y * viewState.zoom;
                    let weapon = 'gun';
                    if (attacker.items && attacker.items.includes('brassKnuckles')) weapon = 'brass knuckles';
                    showFloatingMessage(`${formatFighterName(enemy)} was killed by ${weapon} (AoE) by ${formatFighterName(attacker)}!`, 'damage', {side: 'left'});
                }
            }
        }
    }

    requestRender();
}

// Get fighter directly behind target from attacker's perspective (for pierce)
function getFighterBehind(attacker, target) {
    const dx = target.x - attacker.x;
    const dy = target.y - attacker.y;
    
    const behindX = target.x + Math.sign(dx);
    const behindY = target.y + Math.sign(dy);

    const enemies = target.team === 'player' ? gameState.playerTeam : gameState.enemyTeam;
    return enemies.find(e => e.x === behindX && e.y === behindY && e.isAlive);
}

// Check if either team has won
function checkWinCondition() {
    const playerAlive = gameState.playerTeam.some(f => f.isAlive);
    const enemyAlive = gameState.enemyTeam.some(f => f.isAlive);

    if (!playerAlive || !enemyAlive) {
        gameState.phase = 'gameover';
        
        if (playerAlive) {
            addLog('=== VICTORY! Player wins! ===', 'win');
            showWinMessage('player');
        } else {
            addLog('=== DEFEAT! Enemy wins! ===', 'win');
            showWinMessage('enemy');
        }
        
        const _phaseEl = document.getElementById('phaseIndicator');
        if (_phaseEl) _phaseEl.textContent = playerAlive ? 'Victory!' : 'Defeat!';
        return true;
    }

    return false;
}

// Display win message in battle log
function showWinMessage(winner) {
    const content = document.querySelector('#battleLog .battle-log-content') || document.getElementById('battleLog');
    const msg = document.createElement('div');
    msg.className = `win-message ${winner}-win`;
    msg.textContent = winner === 'player' ? '🎉 VICTORY! 🎉' : '💀 DEFEAT 💀';
    content.appendChild(msg);
    if (content) content.scrollTop = content.scrollHeight;
}

// =======================
// HELPER FUNCTIONS
// =======================

// Check if a position is occupied by any fighter
function isOccupied(x, y, fighters = null) {
    // If no fighters array is provided, check both teams
    if (!fighters) {
        return [...gameState.playerTeam, ...gameState.enemyTeam].some(f => f.x === x && f.y === y && f.isAlive);
    }
    return fighters.some(f => f.x === x && f.y === y && f.isAlive);
}

// Get the current level of an upgrade for a fighter
function getUpgradeLevel(fighter, upgradeType) {
    switch(upgradeType) {
        case 'hp':
            return fighter.stats.maxHp - 3; // Base is 3
        case 'move':
            return fighter.stats.moveRange - 1; // Base is 1
        case 'speed':  // legacy
        case 'moveSpeed':
            return (fighter.stats.moveSpeed || 5) - 5; // Base is 5
        case 'attackSpeed':
            return (fighter.stats.attackSpeed || 5) - 5; // Base is 5
        case 'attacks':
            return fighter.stats.attacksPerTurn - 1; // Base is 1
        default:
            return 0;
    }
}

// Check if a fighter can be upgraded with a specific upgrade type
function canUpgrade(fighter, upgradeType, maxLevel) {
    const currentLevel = getUpgradeLevel(fighter, upgradeType);
    return currentLevel < maxLevel;
}

// Utility sleep function for animations
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Map speed to a small animation duration modifier. Higher speed => shorter duration.
// Always use the same visual movement speed for all fighters
function animDurationForSpeed(speed) {
    return 100; // 100ms for all movement animations
}

// Compute the intended action for a fighter without modifying game state
// Accepts an optional Set `reservedPositions` of "x,y" strings representing
// tiles that are currently occupied or already claimed by other intents.
function computeAction(fighter, reservedPositions) {
    const enemies = fighter.team === 'player' ? gameState.enemyTeam : gameState.playerTeam;
    const aliveEnemies = enemies.filter(e => e.isAlive);
    if (aliveEnemies.length === 0) return null;

    const nearest = findNearestEnemy(fighter, aliveEnemies);

    let bestMove = { x: fighter.x, y: fighter.y };
    let bestDist = distance(fighter, nearest);

    if (fighter.skills.rangedAttack && !fighter.skills.meleeAttack) {
        // --- Improved Ranged AI Logic ---
        let possibleMoves = [];
        for (let dy = -fighter.stats.moveRange; dy <= fighter.stats.moveRange; dy++) {
            for (let dx = -fighter.stats.moveRange; dx <= fighter.stats.moveRange; dx++) {
                if (Math.abs(dx) + Math.abs(dy) > fighter.stats.moveRange) continue;
                const newX = fighter.x + dx;
                const newY = fighter.y + dy;
                if (newX < 0 || newX >= GRID_SIZE || newY < 0 || newY >= GRID_SIZE) continue;
                if (reservedPositions && reservedPositions.has(`${newX},${newY}`)) continue;
                possibleMoves.push({ x: newX, y: newY });
            }
        }

        // Score each move
        let scoredMoves = possibleMoves.map(pos => {
            let canAttack = false;
            let canAttackFromMaxRange = false;
            let minAttackDist = Infinity;
            let minDistToMelee = Infinity;
            let adjacentToMelee = false;
            let inCorner = (pos.x === 0 || pos.x === GRID_SIZE-1) && (pos.y === 0 || pos.y === GRID_SIZE-1);
            for (const enemy of aliveEnemies) {
                const d = distance(pos, enemy);
                if (d <= fighter.stats.attackRange) {
                    canAttack = true;
                    if (d < minAttackDist) minAttackDist = d;
                    if (d === fighter.stats.attackRange) canAttackFromMaxRange = true;
                }
                if (enemy.skills.meleeAttack) {
                    if (d < minDistToMelee) minDistToMelee = d;
                    if (manhattanDistance(pos, enemy) === 1) adjacentToMelee = true;
                }
            }
            return {
                ...pos,
                canAttack,
                canAttackFromMaxRange,
                minAttackDist,
                minDistToMelee,
                adjacentToMelee,
                inCorner
            };
        });

        // Always move to attack if any position allows it, even if it means leaving a safe/corner spot
        let attackPositions = scoredMoves.filter(m => m.canAttack);
        if (attackPositions.length > 0) {
            // Prefer max range, not adjacent to melee
            let maxRange = Math.max(...attackPositions.map(m => m.minAttackDist));
            let best = attackPositions.filter(m => m.minAttackDist === maxRange && !m.adjacentToMelee);
            if (best.length === 0) best = attackPositions.filter(m => m.minAttackDist === maxRange);
            if (best.length === 0) best = attackPositions;
            // Sort by: not in corner, then max minDistToMelee
            best.sort((a, b) => {
                if (a.inCorner !== b.inCorner) return a.inCorner - b.inCorner;
                if (a.minDistToMelee !== b.minDistToMelee) return b.minDistToMelee - a.minDistToMelee;
                return 0;
            });
            bestMove = { x: best[0].x, y: best[0].y };
        } else {
            // No attack possible: approach nearest enemy, but stop at max attack range
            let approachMoves = scoredMoves.map(m => {
                // Find the closest enemy
                let minDist = Infinity;
                for (const enemy of aliveEnemies) {
                    const d = distance(m, enemy);
                    if (d < minDist) minDist = d;
                }
                return { ...m, minDistToAny: minDist };
            });
            // Only consider moves that get within attack range but not closer than needed
            let canReachRange = approachMoves.filter(m => m.minDistToAny <= fighter.stats.attackRange && m.minDistToAny >= fighter.stats.attackRange - 1);
            if (canReachRange.length > 0) {
                // Prefer not in corner, then not adjacent to melee
                canReachRange.sort((a, b) => {
                    if (a.inCorner !== b.inCorner) return a.inCorner - b.inCorner;
                    if (a.adjacentToMelee !== b.adjacentToMelee) return a.adjacentToMelee - b.adjacentToMelee;
                    return a.minDistToAny - b.minDistToAny;
                });
                bestMove = { x: canReachRange[0].x, y: canReachRange[0].y };
            } else {
                // Otherwise, move as close as possible to attack range, but not closer
                let closest = approachMoves.filter(m => m.minDistToAny > fighter.stats.attackRange);
                if (closest.length > 0) {
                    closest.sort((a, b) => a.minDistToAny - b.minDistToAny);
                    bestMove = { x: closest[0].x, y: closest[0].y };
                } else {
                    // Fallback: maximize distance from melee and avoid corners
                    let candidates = scoredMoves.filter(m => !m.inCorner && !m.adjacentToMelee);
                    if (candidates.length === 0) candidates = scoredMoves.filter(m => !m.adjacentToMelee);
                    if (candidates.length === 0) candidates = scoredMoves;
                    candidates.sort((a, b) => {
                        if (a.minDistToMelee !== b.minDistToMelee) return b.minDistToMelee - a.minDistToMelee;
                        if (a.inCorner !== b.inCorner) return a.inCorner - b.inCorner;
                        return 0;
                    });
                    bestMove = { x: candidates[0].x, y: candidates[0].y };
                }
            }
        }
    } else {
        // NEW: Ignore moveRange for visual movement, allow full path to nearest
        for (let y = 0; y < GRID_SIZE; y++) {
            for (let x = 0; x < GRID_SIZE; x++) {
                if ((x === fighter.x && y === fighter.y)) continue;
                if (reservedPositions && reservedPositions.has(`${x},${y}`)) continue;
                const dist = distance({ x, y }, nearest);
                if (dist < bestDist) {
                    bestDist = dist;
                    bestMove = { x, y };
                }
            }
        }
    }

    // Move exactly 1 square toward bestMove position each tick (smooth, consistent visual movement)
    // If no move toward target, move randomly to ensure all fighters move uniformly
    let move = null;
    if (bestMove.x !== fighter.x || bestMove.y !== fighter.y) {
        // Calculate direction to bestMove
        const dx = bestMove.x - fighter.x;
        const dy = bestMove.y - fighter.y;
        
        // Try to move 1 square toward the target
        const candidateMoves = [];
        
        // Primary direction (axis with greater distance)
        if (Math.abs(dx) > Math.abs(dy) && dx !== 0) {
            candidateMoves.push({ x: fighter.x + Math.sign(dx), y: fighter.y });
        } else if (Math.abs(dy) > Math.abs(dx) && dy !== 0) {
            candidateMoves.push({ x: fighter.x, y: fighter.y + Math.sign(dy) });
        } else if (dx !== 0 && dy !== 0) {
            // Equal distance or diagonal - try both axes
            candidateMoves.push({ x: fighter.x + Math.sign(dx), y: fighter.y });
            candidateMoves.push({ x: fighter.x, y: fighter.y + Math.sign(dy) });
        }
        
        // Also try the alternate axis if primary fails
        if (dx !== 0 && Math.abs(dx) >= Math.abs(dy) && candidateMoves.length < 2) {
            candidateMoves.push({ x: fighter.x, y: fighter.y + Math.sign(dy || 1) });
        }
        if (dy !== 0 && Math.abs(dy) >= Math.abs(dx) && candidateMoves.length < 2) {
            candidateMoves.push({ x: fighter.x + Math.sign(dx || 1), y: fighter.y });
        }
        
        // Try each candidate move until we find one that's not blocked
        for (const candidate of candidateMoves) {
            if (candidate.x >= 0 && candidate.x < GRID_SIZE && 
                candidate.y >= 0 && candidate.y < GRID_SIZE &&
                (!reservedPositions || !reservedPositions.has(`${candidate.x},${candidate.y}`))) {
                move = { from: { x: fighter.x, y: fighter.y }, to: { x: candidate.x, y: candidate.y } };
                break;
            }
        }
    }
    
    // If no move toward target found, move randomly to ensure uniform movement
    if (!move) {
        const directions = [
            { x: fighter.x + 1, y: fighter.y },
            { x: fighter.x - 1, y: fighter.y },
            { x: fighter.x, y: fighter.y + 1 },
            { x: fighter.x, y: fighter.y - 1 }
        ];
        // Shuffle directions
        for (let i = directions.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [directions[i], directions[j]] = [directions[j], directions[i]];
        }
        for (const dir of directions) {
            if (dir.x >= 0 && dir.x < GRID_SIZE && 
                dir.y >= 0 && dir.y < GRID_SIZE &&
                (!reservedPositions || !reservedPositions.has(`${dir.x},${dir.y}`))) {
                move = { from: { x: fighter.x, y: fighter.y }, to: { x: dir.x, y: dir.y } };
                break;
            }
        }
    }

    // Determine if any enemies are in range from the post-move position
    const pos = move ? { x: move.to.x, y: move.to.y } : { x: fighter.x, y: fighter.y };
    const inRange = [];
    for (const enemy of aliveEnemies) {
        if (fighter.skills.rangedAttack) {
            if (distance(pos, enemy) <= fighter.stats.attackRange) inRange.push(enemy);
        }
        if (fighter.skills.meleeAttack) {
            const mDist = Math.abs(pos.x - enemy.x) + Math.abs(pos.y - enemy.y);
            if (mDist === 1) inRange.push(enemy);
            else if (fighter.skills.diagonalMelee) {
                const dx = Math.abs(pos.x - enemy.x);
                const dy = Math.abs(pos.y - enemy.y);
                if (dx === 1 && dy === 1) inRange.push(enemy);
            }
        }
    }

    const attack = inRange.length > 0 ? inRange[Math.floor(Math.random() * inRange.length)] : null;
    const attackType = fighter.skills.rangedAttack ? 'ranged' : 'melee';

    return { actorId: fighter.id, fighter, move, attack, attackType };
}

// Resolve a list of actions (apply movement and then attacks in order)
function resolveActions(actions) {
    // Apply movements first (so positions are updated before attacks)
    for (const act of actions) {
        if (act.move) {
            act.fighter.x = act.move.to.x;
            act.fighter.y = act.move.to.y;
            act.fighter.animX = act.move.to.x;
            act.fighter.animY = act.move.to.y;
        }
    }

    // Then apply attacks in the same deterministic order actions were provided
    for (const act of actions) {
        if (!act.attack) continue;

        const attacker = act.fighter;
        const target = act.attack;
        if (!attacker.isAlive || !target.isAlive) continue;

        let damage = attacker.stats.damage;
        damage = Math.max(1, damage - target.skills.shield);
        target.stats.hp -= damage;

        const attackLabel = act.attackType === 'ranged' ? 'performs a ranged attack on' : 'attacks';
        addLog(`${formatFighterName(attacker)} ${attackLabel} ${formatFighterName(target)} for ${damage} damage! (${target.stats.hp}/${target.stats.maxHp} HP)`, attacker.team === 'player' ? 'player' : 'enemy');

        if (target.stats.hp <= 0) {
            target.isAlive = false;
            target.stats.hp = 0;
            // Determine weapon used
            let weapon = 'melee';
            if (attacker.skills.rangedAttack) weapon = 'gun';
            else if (attacker.items && attacker.items.includes('brassKnuckles')) weapon = 'brass knuckles';
            // Log: [Killed] was killed by [weapon] by [Attacker]
            addLog(`${formatFighterName(target)} was killed by ${weapon} by ${formatFighterName(attacker)}!`, 'damage');
        }

        // Pierce
        if (attacker.skills.pierceAttack && act.attackType === 'melee') {
            const behind = getFighterBehind(attacker, target);
            if (behind && behind.isAlive) {
                let pierceDamage = Math.max(1, attacker.stats.damage - behind.skills.shield);
                behind.stats.hp -= pierceDamage;
                addLog(`Pierce! ${formatFighterName(behind)} takes ${pierceDamage} damage!`, 'damage');
                if (behind.stats.hp <= 0) {
                    behind.isAlive = false;
                    behind.stats.hp = 0;
                    let weapon = 'melee';
                    if (attacker.skills.rangedAttack) weapon = 'gun';
                    else if (attacker.items && attacker.items.includes('brassKnuckles')) weapon = 'brass knuckles';
                    addLog(`${formatFighterName(behind)} was killed by ${weapon} (pierce) by ${formatFighterName(attacker)}!`, 'damage');
                }
            }
        }

        // AoE for ranged
        if (attacker.skills.rangedAttack && attacker.skills.aoeRadius > 0) {
            const enemies = target.team === 'player' ? gameState.playerTeam : gameState.enemyTeam;
            for (const enemy of enemies) {
                if (enemy.id === target.id || !enemy.isAlive) continue;
                const dist = distance(target, enemy);
                if (dist <= attacker.skills.aoeRadius) {
                    let aoeDamage = Math.max(0, Math.floor(attacker.stats.damage / 2) - enemy.skills.shield);
                    enemy.stats.hp -= aoeDamage;
                    addLog(`AoE! ${formatFighterName(enemy)} takes ${aoeDamage} damage!`, 'damage');
                    if (enemy.stats.hp <= 0) {
                        enemy.isAlive = false;
                        enemy.stats.hp = 0;
                        let weapon = 'gun';
                        if (attacker.items && attacker.items.includes('brassKnuckles')) weapon = 'brass knuckles';
                        Game.api.addLog(`${formatFighterName(enemy)} was killed by ${weapon} (AoE) by ${formatFighterName(attacker)}!`, 'damage');
                    }
                }
            }
        }
    }

    requestRender();
}

// =======================
// UI FUNCTIONS
// =======================

// Update all UI elements
function updateUI() {
    const ui = window.uiCache || {};
    if (ui.pointsDisplay) ui.pointsDisplay.textContent = gameState.availablePoints;
    if (ui.turnDisplay) ui.turnDisplay.textContent = gameState.turnNumber;

    const canAddFighter = gameState.availablePoints >= FIGHTER_COST && gameState.playerTeam.length < 9;
    if (ui.addFighterBtn) ui.addFighterBtn.disabled = !canAddFighter || gameState.placementMode;
    if (ui.addFighterBtn) ui.addFighterBtn.textContent = gameState.placementMode ? 'Placing Fighter...' : 'Add Fighter (3 points)';

    const canStartBattle = gameState.playerTeam.length > 0;
    if (ui.startBattleBtn) ui.startBattleBtn.disabled = !canStartBattle;

    // Update fighter list - simple display, click fighters on canvas to upgrade (if it exists)
    const list = ui.fighterList || document.getElementById('fighterList');
    if (list) {
        list.innerHTML = '';

        if (gameState.playerTeam.length === 0) {
            const hint = document.createElement('div');
            hint.className = 'log-entry';
            hint.style.textAlign = 'center';
            hint.style.padding = '20px';
            hint.innerHTML = 'Click fighters on the battlefield to upgrade them!';
            list.appendChild(hint);
        }

        for (const fighter of gameState.playerTeam) {
            const card = document.createElement('div');
            card.className = 'fighter-card';
            card.style.cursor = 'pointer';
            card.onclick = () => {
                gameState.selectedFighter = fighter;
                const canvasRect = canvas.getBoundingClientRect();
                const fighterScreenX = fighter.x * CELL_SIZE + CELL_SIZE / 2;
                const fighterScreenY = fighter.y * CELL_SIZE + CELL_SIZE / 2;
                showUpgradePanel(fighter, fighterScreenX, fighterScreenY);
            };

            const header = document.createElement('div');
            header.className = 'fighter-header';
            
            const name = document.createElement('div');
            name.className = 'fighter-name';
            name.textContent = `Fighter #${fighter.id}`;
            
            const btnContainer = document.createElement('div');
            btnContainer.style.display = 'flex';
            btnContainer.style.gap = '4px';
            
            const duplicateBtn = document.createElement('button');
            duplicateBtn.className = 'delete-btn';
            duplicateBtn.style.color = '#00FF00';
            duplicateBtn.style.borderColor = '#00FF00';
            duplicateBtn.textContent = `Dupe (${fighter.totalCost})`;
            duplicateBtn.onclick = (e) => {
                e.stopPropagation();
                duplicateFighter(fighter.id);
            };
            
            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'delete-btn';
            deleteBtn.textContent = 'Remove';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                deleteFighter(fighter.id);
            };
            
            btnContainer.appendChild(duplicateBtn);
            btnContainer.appendChild(deleteBtn);
            header.appendChild(name);
            header.appendChild(btnContainer);
            card.appendChild(header);

            // Stats only - no upgrade buttons
            const stats = document.createElement('div');
            stats.className = 'fighter-stats';
            stats.innerHTML = `
                ♥${fighter.stats.hp} | →${fighter.stats.moveRange} | 🦶${fighter.stats.moveSpeed || 5} | ⚡${fighter.stats.attackSpeed || 5} | ⚔${fighter.stats.attacksPerTurn}
            `;
            card.appendChild(stats);

            list.appendChild(card);
        }
    }
}

    // --- TEAM HP BAR LOGIC ---
    // Player team
    // --- TEAM HP BAR LOGIC ---
    let playerTeam = Array.isArray(gameState.playerTeam) ? gameState.playerTeam : [];
    let enemyTeam = Array.isArray(gameState.enemyTeam) ? gameState.enemyTeam : [];
    let playerHp = playerTeam.reduce((sum, f) => f.isAlive ? sum + (f.stats && f.stats.hp || 0) : sum, 0);
    let playerMaxHp = playerTeam.reduce((sum, f) => sum + (f.stats && f.stats.maxHp || 0), 0);
    let enemyHp = enemyTeam.reduce((sum, f) => f.isAlive ? sum + (f.stats && f.stats.hp || 0) : sum, 0);
    let enemyMaxHp = enemyTeam.reduce((sum, f) => sum + (f.stats && f.stats.maxHp || 0), 0);
    const playerBar = document.getElementById('playerHpBar');
    const playerVal = document.getElementById('playerHpValue');
    const enemyBar = document.getElementById('enemyHpBar');
    const enemyVal = document.getElementById('enemyHpValue');
    if (playerBar) {
        const pct = (playerMaxHp > 0) ? Math.max(0, Math.min(1, playerHp / playerMaxHp)) : 0;
        playerBar.style.height = Math.round(120 * pct) + 'px';
    }
    if (playerVal) playerVal.textContent = (playerMaxHp > 0 ? playerHp + ' / ' + playerMaxHp : '0 / 0');
    if (enemyBar) {
        const pct = (enemyMaxHp > 0) ? Math.max(0, Math.min(1, enemyHp / enemyMaxHp)) : 0;
        enemyBar.style.height = Math.round(120 * pct) + 'px';
    }
    if (enemyVal) enemyVal.textContent = (enemyMaxHp > 0 ? enemyHp + ' / ' + enemyMaxHp : '0 / 0');

// Add a message to the battle log
function addLog(message, type = '') {
    // Prefer appending inside the inner content container so styles/scrolling apply
    // If LOG_COMBAT_ONLY is enabled, only allow combat-related types through
    if (typeof LOG_COMBAT_ONLY !== 'undefined' && LOG_COMBAT_ONLY) {
        const allowed = ['player', 'enemy', 'damage', 'win', 'combat'];
        if (!allowed.includes(type)) return;
    }

    const content = document.querySelector('#battleLog .battle-log-content') || document.getElementById('battleLog');
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    if (type === 'player') entry.classList.add('log-player');
    if (type === 'enemy') entry.classList.add('log-enemy');
    if (type === 'damage') entry.classList.add('log-damage');
    entry.innerHTML = message;
    content.appendChild(entry);
    // Always scroll the log container to the bottom
    if (content) content.scrollTop = content.scrollHeight;
}

// Show the upgrade panel for a fighter
function showUpgradePanel(fighter, clientX, clientY) {
    const panel = document.getElementById('upgradePanel');
    
    // Position panel near the click (fixed positioning uses viewport coords)
    panel.style.left = `${clientX + 15}px`;
    panel.style.top = `${clientY - 100}px`;
    
    // Get team info
    const teamColor = fighter.team === 'player' ? '#0066FF' : '#FF4444';
    const teamName = fighter.team === 'player' ? 'Player' : 'Enemy';
    
    // Get skills
    let skills = [];
    if (fighter.skills.rangedAttack) skills.push(`Ranged (${fighter.stats.attackRange})`);
    else skills.push('Melee');
    if (fighter.skills.diagonalMelee) skills.push('Diagonal');
    if (fighter.skills.pierceAttack) skills.push('Pierce');
    if (fighter.skills.shield > 0) skills.push(`Shield ${fighter.skills.shield}`);
    if (fighter.skills.multipleProjectiles > 1) skills.push(`${fighter.skills.multipleProjectiles} Projectiles`);
    if (fighter.skills.aoeRadius > 0) skills.push(`AoE Radius ${fighter.skills.aoeRadius}`);
    
    // Build panel content with stats at top
    let html = `<div class="upgrade-panel-header" style="color: ${teamColor}">
        ${teamName} Fighter #${fighter.id}
    </div>`;
    
    // Add current stats
    html += `<div style="margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid rgba(102, 102, 102, 0.4);">`;
    html += `<div class="tooltip-stat">HP: ${fighter.stats.hp}/${fighter.stats.maxHp}</div>`;
    html += `<div class="tooltip-stat">Damage: ${fighter.stats.damage}</div>`;
    html += `<div class="tooltip-stat">Move Speed: ${fighter.stats.moveSpeed || 5}</div>`;
    html += `<div class="tooltip-stat">Attack Speed: ${fighter.stats.attackSpeed || 5}</div>`;
    html += `<div class="tooltip-stat">Move Range: ${fighter.stats.moveRange}</div>`;
    html += `<div class="tooltip-stat">Attacks/Turn: ${fighter.stats.attacksPerTurn}</div>`;
    html += skills.map(s => `<div class="tooltip-skill">• ${s}</div>`).join('');
    html += `</div>`;
    
    // Only show upgrade options for player team in setup phase
    if (fighter.team === 'player' && gameState.phase === 'setup') {
        html += `<div style="font-weight: bold; margin-bottom: 6px; color: #00ff88;">Upgrades</div>`;
        
        for (const upgrade of BASIC_UPGRADES) {
            const currentLevel = getUpgradeLevel(fighter, upgrade.type);
            const canUpg = canUpgrade(fighter, upgrade.type, upgrade.maxLevel);
            const isMaxed = currentLevel >= upgrade.maxLevel;
            const canAfford = gameState.availablePoints >= 1;
            
            const disabled = !canUpg || !canAfford || isMaxed;
            
            html += `<div class="upgrade-option ${disabled ? 'maxed' : ''}" 
                          data-fighter-id="${fighter.id}" 
                          data-upgrade="${upgrade.type}"
                          onclick="${disabled ? '' : `applyUpgradeFromPanel(${fighter.id}, '${upgrade.type}')`}">`;
            html += `<div class="upgrade-label">`;
            html += `<span>${upgrade.icon}</span>`;
            html += `<span>${upgrade.label}</span>`;
            html += `</div>`;
            html += `<div class="upgrade-bar">`;
            for (let i = 0; i < upgrade.maxLevel; i++) {
                html += `<div class="upgrade-bar-segment ${i < currentLevel ? 'filled' : ''}"></div>`;
            }
            html += `</div>`;
            html += `</div>`;
        }
    }
    
    panel.innerHTML = html;
    panel.style.display = 'block';
}

// Hide the upgrade panel
function hideUpgradePanel() {
    document.getElementById('upgradePanel').style.display = 'none';
}

// Apply an upgrade from the upgrade panel
function applyUpgradeFromPanel(fighterId, upgradeType) {
    if (gameState.availablePoints < 1) return;
    
    const fighter = gameState.playerTeam.find(f => f.id === fighterId);
    if (!fighter) return;
    
    // Find the upgrade config
    const upgradeConfig = BASIC_UPGRADES.find(u => u.type === upgradeType);
    if (!upgradeConfig) return;
    
    // Check if can upgrade
    if (!canUpgrade(fighter, upgradeType, upgradeConfig.maxLevel)) return;
    
    // Apply upgrade
    switch(upgradeType) {
        case 'hp':
            fighter.stats.hp++;
            fighter.stats.maxHp++;
            break;
        case 'move':
            fighter.stats.moveRange++;
            break;
        case 'speed':  // legacy
        case 'moveSpeed':
            fighter.stats.moveSpeed   = (fighter.stats.moveSpeed   || 5) + 1;
            break;
        case 'attackSpeed':
            fighter.stats.attackSpeed = (fighter.stats.attackSpeed || 5) + 1;
            break;
        case 'attacks':
            fighter.stats.attacksPerTurn++;
            break;
    }
    
    gameState.availablePoints--;
    fighter.totalCost++; // Track total cost
    addLog(`Fighter #${fighter.id}: +1 ${upgradeConfig.label}`);
    
    // Refresh the panel at the same position
    if (gameState.panelPosition) {
        showUpgradePanel(fighter, gameState.panelPosition.x, gameState.panelPosition.y);
    }
    
    updateUI();
    requestRender();
}

// Reset the game to initial state
function resetGame() {
    // Determine selected speed button
    let speed = 300;
    if (document.getElementById('speedFast').classList.contains('active')) speed = 100;
    else if (document.getElementById('speedMedium').classList.contains('active')) speed = 300;
    else if (document.getElementById('speedSlow').classList.contains('active')) speed = 600;

    gameState = {
        phase: 'setup',
        availablePoints: getStartingPoints(),
        playerTeam: [],
        enemyTeam: [],
        currentTurn: 'player',
        turnNumber: 0,
        battleSpeed: speed,
        nextFighterId: 1
    };

    document.getElementById('addFighterBtn').style.display = 'block';
    document.getElementById('randomTeamBtn').style.display = 'block';
    document.getElementById('startBattleBtn').style.display = 'block';
    document.getElementById('resetBtn').style.display = 'none';
    const _phaseEl2 = document.getElementById('phaseIndicator');
    if (_phaseEl2) _phaseEl2.textContent = 'Team Building';
    const content = document.querySelector('#battleLog .battle-log-content');
    if (content) {
        content.innerHTML = `
            <div class="log-entry">Welcome to Grid Autobattler!</div>
            <div class="log-entry">Build your team and start the battle.</div>
        `;
    } else {
        document.getElementById('battleLog').innerHTML = `
            <div class="log-entry">Welcome to Grid Autobattler!</div>
            <div class="log-entry">Build your team and start the battle.</div>
        `;
    }

    updateUI();
    requestRender();
}

// =======================
// INPUT HANDLERS

// Keyboard controls: Space toggles start/stop battle; Tab advances one step when paused
document.addEventListener('keydown', function (e) {
    // Ignore key events when an input or editable element is focused
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;

    if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (gameState.phase === 'battle') {
            stopBattle();
        } else {
            startBattle();
        }
    }

    if (e.code === 'Tab' || e.key === 'Tab') {
        // Only single-step when battle is not running
        if (gameState.phase === 'battle') {
            // If already running, ignore Tab to avoid racing turns
            return;
        }
        e.preventDefault();
        // Prepare single-step: set phase to battle for the duration and enable singleStepMode
        singleStepMode = true;
        gameState.phase = 'battle';
        runBattleTurn();
    }
});
// =======================



// Canvas event handlers removed for Phaser compatibility

// Canvas mouse leave handler removed for Phaser compatibility

// Prevent panel clicks from closing the panel
const upgradePanel = document.getElementById('upgradePanel');
upgradePanel.addEventListener('click', (e) => {
    e.stopPropagation();
});


// Hide upgrade panel and fighter tooltip when clicking outside relevant elements
document.addEventListener('click', (e) => {
    const panel = document.getElementById('upgradePanel');
    const tooltip = document.getElementById('fighterTooltip');
    const canvas = document.getElementById('gameCanvas');
    // If click is outside both the panel and tooltip and not on the canvas, hide both
    if ((panel.style.display === 'block' && !panel.contains(e.target)) ||
        (tooltip.style.display === 'block' && !tooltip.contains(e.target) && e.target !== canvas)) {
        hideUpgradePanel();
        hideFighterTooltip();
        gameState.selectedFighter = null;
    }
});

// Always hide tooltip on right-click
document.addEventListener('contextmenu', (e) => {
    const tooltip = document.getElementById('fighterTooltip');
    if (tooltip.style.display === 'block') {
        hideFighterTooltip();
        gameState.selectedFighter = null;
    }
});

// Close upgrade panel on right-click anywhere
document.addEventListener('contextmenu', (e) => {
    const panel = document.getElementById('upgradePanel');
    if (panel.style.display === 'block') {
        e.preventDefault();
        hideUpgradePanel();
        gameState.selectedFighter = null;
    }
});

// Canvas click handler
canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    const gridCoords = fromIsometric(mouseX, mouseY);
    const gridX = gridCoords.x;
    const gridY = gridCoords.y;
    
    // Validate grid bounds
    if (gridX < 0 || gridX >= GRID_SIZE || gridY < 0 || gridY >= GRID_SIZE) {
        return;
    }
    
    // Handle placement mode
    if (gameState.placementMode) {
        // Check if click is in player territory (left side)
        if (gridX >= 3) {
            addLog('Place fighter in your territory (left side)!');
            return;
        }
        
        // Check if position is occupied (by any fighter)
        if (isOccupied(gridX, gridY)) {
            addLog('Position already occupied!');
            return;
        }
        
        let fighter;

        // Always use computeCost for cost and assignment
        let itemsToAssign = Array.isArray(gameState.pendingFighterItems) ? gameState.pendingFighterItems.slice(0, 2) : [];
        if (gameState.pendingFighter) {
            // Use the selected fighter from dropdown
            fighter = new Fighter(gameState.nextFighterId++, 'player', gridX, gridY);
            fighter.stats = {...gameState.pendingFighter.stats};
            fighter.skills = {...gameState.pendingFighter.skills};
            fighter.faceCanvas = gameState.pendingFighter.faceCanvas;
            fighter.name = gameState.pendingFighter.name;
            fighter.items = itemsToAssign;
            for (const item of itemsToAssign) {
                if (ITEM_DEFS[item]) ITEM_DEFS[item].applyToFighter(fighter);
            }
        } else if (gameState.pendingDuplicate) {
            // Clone the fighter with all its stats
            fighter = new Fighter(gameState.nextFighterId++, 'player', gridX, gridY);
            fighter.stats = {...gameState.pendingDuplicate.stats};
            fighter.skills = {...gameState.pendingDuplicate.skills};
            fighter.faceCanvas = gameState.pendingDuplicate.faceCanvas;
            fighter.name = gameState.pendingDuplicate.name;
            fighter.items = itemsToAssign;
            for (const item of itemsToAssign) {
                if (ITEM_DEFS[item]) ITEM_DEFS[item].applyToFighter(fighter);
            }
        } else {
            // Create new fighter
            fighter = new Fighter(gameState.nextFighterId++, 'player', gridX, gridY);
            fighter.items = itemsToAssign;
            for (const item of itemsToAssign) {
                if (ITEM_DEFS[item]) ITEM_DEFS[item].applyToFighter(fighter);
            }
        }
        // Deduct points using computeCost
        const fighterCost = (typeof fighter.computeCost === 'function') ? fighter.computeCost() : (fighter.totalCost || FIGHTER_COST);
        fighter.totalCost = fighterCost;
        gameState.availablePoints -= fighterCost;
        if (isNaN(gameState.availablePoints) || gameState.availablePoints < 0) gameState.availablePoints = 0;
        const _pointsEl2 = document.getElementById('pointsDisplay');
        if (_pointsEl2) _pointsEl2.textContent = gameState.availablePoints;
        addLog(`Placed ${fighter.name ? fighter.name : 'Fighter'} at (${gridX}, ${gridY}) for ${fighterCost} points`);
        gameState.pendingFighter = null;
        gameState.pendingDuplicate = null;
        gameState.pendingFighterItems = null;
        gameState.placementMode = false;
        gameState.hoveredCell = null;
        // Re-enable dropdown
        const dropdown = document.getElementById('fighterDropdown');
        if (dropdown) dropdown.style.display = 'none';

        gameState.playerTeam.push(fighter);
        gameState.placementMode = false;
        gameState.pendingDuplicate = null;
        gameState.pendingFighter = null;
        gameState.pendingFighterItems = null;
        gameState.hoveredCell = null;

        updateUI();
        requestRender();
        return;
    }
    
    // Handle fighter selection - check if click is inside any fighter rectangle
    const allFighters = [...gameState.playerTeam, ...gameState.enemyTeam];
    
    // Convert mouse position to canvas coordinates accounting for translation
    const canvasRect = canvas.getBoundingClientRect();
    const canvasX = e.clientX - canvasRect.left;
    const canvasY = e.clientY - canvasRect.top;
    
    // Account for the canvas translation used in rendering
    const offsetX = canvas.width / 2;
    const offsetY = canvas.height / 2 - CELL_SIZE * 2.0;
    const adjustedX = canvasX - offsetX;
    const adjustedY = canvasY - offsetY;
    
    // Find fighter at click position
    let clickedFighter = null;
    for (let i = allFighters.length - 1; i >= 0; i--) {
        const f = allFighters[i];
        if (!f.isAlive || !f.renderBounds) continue;
        
        if (adjustedX >= f.renderBounds.left && adjustedX <= f.renderBounds.right &&
            adjustedY >= f.renderBounds.top && adjustedY <= f.renderBounds.bottom) {
            clickedFighter = f;
            break;
        }
    }
    
    if (clickedFighter) {
        gameState.selectedFighter = clickedFighter;
        gameState.panelPosition = { x: e.clientX, y: e.clientY };
        showFighterTooltip(clickedFighter, e.clientX, e.clientY);
        // Always bring tooltip to front and make visible
        const tooltip = document.getElementById('fighterTooltip');
        tooltip.style.display = 'block';
        tooltip.style.zIndex = 2147483647;
    } else {
        gameState.selectedFighter = null;
        hideFighterTooltip();
        hideUpgradePanel();
    }
});

// Show fighter stats tooltip near mouse
function showFighterTooltip(fighter, mouseX, mouseY) {
    const tooltip = document.getElementById('fighterTooltip');
    tooltip.style.display = 'block';
    tooltip.style.left = mouseX + 16 + 'px';
    tooltip.style.top = mouseY + 16 + 'px';
    tooltip.innerHTML = `
        <div style="font-weight:bold; color:#fff; margin-bottom:4px;">${fighter.name ? fighter.name : 'Fighter #' + fighter.id}</div>
        <div style="color:#b0b0b0; font-size:13px;">
            HP: ${fighter.stats.hp} / ${fighter.stats.maxHp}<br>
            Move Speed: ${fighter.stats.moveSpeed || 5} | Move Tally: ${Math.round(fighter.moveTally || 0)}<br>
            Attack Speed: ${fighter.stats.attackSpeed || 5} | Attack Tally: ${Math.round(fighter.attackTally || 0)}<br>
            Move Range: ${fighter.stats.moveRange}<br>
            Attack Range: ${fighter.stats.attackRange || 1}<br>
            Attacks/Turn: ${fighter.stats.attacksPerTurn || 1}<br>
            Shield: ${fighter.skills.shield || 0}<br>
            Skills: ${Object.keys(fighter.skills).filter(k => fighter.skills[k] && typeof fighter.skills[k] !== 'number').join(', ') || 'None'}
        </div>
    `;
}

function hideFighterTooltip() {
    const tooltip = document.getElementById('fighterTooltip');
    tooltip.style.display = 'none';
}
