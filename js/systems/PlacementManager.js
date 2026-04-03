/**
 * PlacementManager
 * Handles player placement from roster onto the battle grid
 */

import { GRID_SIZE } from '../config/gameConfig.js';
import { toIsometric } from '../utils/geometry.js';

export class PlacementManager {
    constructor(scene) {
        this.scene = scene;
        this.placedPlayers = new Map(); // playerIndex -> {x, y, data}
        this.isPlacementMode = false;
        this.draggedPlayerIndex = null;
        this.draggedPlayerData = null;
        console.log('[PlacementManager] Initialized');
    }

    /**
     * Enter placement mode - allow dragging players onto board
     */
    enterPlacementMode() {
        this.isPlacementMode = true;
        // DON'T clear placedPlayers here - preserve existing placements when re-entering mode
        
        // Bring board to foreground
        const gameContainer = document.getElementById('game-container');
        if (gameContainer) {
            gameContainer.style.zIndex = '999'; // Below roster (1000) but above default
        }
        
        // Update UI to show placement mode
        this.updatePlacementUI();
        
        console.log('[PlacementManager] Entered placement mode');
    }

    /**
     * Exit placement mode
     */
    exitPlacementMode() {
        this.isPlacementMode = false;
        this.draggedPlayerIndex = null;
        this.draggedPlayerData = null;
        
        // Return board to normal z-index
        const gameContainer = document.getElementById('game-container');
        if (gameContainer) {
            gameContainer.style.zIndex = '1';
        }
        
        const startBtn = document.getElementById('startBattleBtn');
        if (startBtn) {
            startBtn.textContent = 'Start Battle';
            startBtn.disabled = false;
        }
        
        console.log('[PlacementManager] Exited placement mode');
    }

    /**
     * Calculate valid placement zones (player side: columns 0-2)
     */
    getValidZones() {
        const zones = [];
        for (let y = 0; y < GRID_SIZE; y++) {
            for (let x = 0; x < 3; x++) { // Player side only
                zones.push({ x, y });
            }
        }
        return zones;
    }

    /**
     * Check if a grid position is valid for placement
     * @param {number} gridX - Grid X coordinate
     * @param {number} gridY - Grid Y coordinate  
     * @param {number|null} excludePlayerIndex - Optional player index to exclude from occupation check (when repositioning)
     */
    isValidPlacement(gridX, gridY, excludePlayerIndex = null) {
        // Must be within the dynamic player spawn zone (a Set of 'x,y' strings)
        const pz = window.gameState?.spawnZones?.player;
        const key = `${gridX},${gridY}`;
        if (!pz?.has(key)) {
            console.log(`[PlacementManager] Invalid placement (${gridX}, ${gridY}) - not in player zone`);
            return false;
        }

        // Ensure the tile has at least one open cardinal neighbor so the fighter can move out
        const holeTiles = window.gameState?.holeTiles || new Set();
        const wallTiles = window.gameState?.wallTiles || new Set();
        const DIRS = [[0,1],[0,-1],[1,0],[-1,0]];
        const hasExit = DIRS.some(([dx, dy]) => {
            const nx = gridX + dx, ny = gridY + dy;
            if (nx < 0 || ny < 0 || nx >= GRID_SIZE || ny >= GRID_SIZE) return false;
            const nk = `${nx},${ny}`;
            return !holeTiles.has(nk) && !wallTiles.has(nk);
        });
        if (!hasExit) {
            console.log(`[PlacementManager] Invalid placement (${gridX}, ${gridY}) - no cardinal exits`);
            return false;
        }

        // Check if already occupied by another placed player (excluding the one being moved)
        for (const [playerIndex, placement] of this.placedPlayers) {
            if (playerIndex !== excludePlayerIndex && placement.x === gridX && placement.y === gridY) {
                console.log(`[PlacementManager] Invalid placement (${gridX}, ${gridY}) - occupied by player ${playerIndex}`);
                return false;
            }
        }

        return true;
    }

    /**
     * Start dragging a player from roster
     */
    startDragFromRoster(playerIndex, playerData) {
        if (!this.isPlacementMode) {
            this.enterPlacementMode();
        }
        
        this.draggedPlayerIndex = playerIndex;
        this.draggedPlayerData = playerData;
        
        console.log(`[PlacementManager] Started dragging player ${playerIndex}:`, playerData.name, 'Data:', playerData);
    }

    /**
     * Handle dropping a player onto the board
     */
    dropPlayerOnBoard(gridX, gridY) {
        console.log(`[PlacementManager] dropPlayerOnBoard called with grid(${gridX}, ${gridY})`);
        console.log(`[PlacementManager] Current drag state - playerIndex: ${this.draggedPlayerIndex}, playerData:`, this.draggedPlayerData);
        
        if (!this.draggedPlayerData || this.draggedPlayerIndex === null) {
            console.warn('[PlacementManager] No player being dragged - draggedPlayerData:', this.draggedPlayerData, 'draggedPlayerIndex:', this.draggedPlayerIndex);
            return false;
        }

        if (!this.isValidPlacement(gridX, gridY)) {
            console.warn(`[PlacementManager] Invalid placement at (${gridX}, ${gridY})`);
            console.log(`[PlacementManager] Valid zone check: x in [0-2]=${gridX >= 0 && gridX < 3}, y in [0-${GRID_SIZE-1}]=${gridY >= 0 && gridY < GRID_SIZE}`);
            return false;
        }

        // Place the player
        this.placedPlayers.set(this.draggedPlayerIndex, {
            x: gridX,
            y: gridY,
            data: this.draggedPlayerData
        });

        console.log(`[PlacementManager] Placed player ${this.draggedPlayerIndex} at (${gridX}, ${gridY})`);
        console.log(`[PlacementManager] Total placed players: ${this.placedPlayers.size}`);

        // Mark the roster card as a veteran (has been sent to fight) and hide its dice button
        const rosterCards = document.querySelectorAll('#roster-slots .roster-player-card');
        const deployedCard = rosterCards[this.draggedPlayerIndex];
        if (deployedCard) {
            deployedCard.dataset.hasFought = 'true';
            const diceBtn = deployedCard.querySelector('.dice-btn');
            if (diceBtn) diceBtn.style.display = 'none';
        }

        // Update UI
        this.updatePlacementUI();
        
        // Add just this player's container (don't redraw everything)
        if (this.scene && this.scene.addPlacedPlayerContainer) {
            this.scene.addPlacedPlayerContainer(this.draggedPlayerIndex, gridX, gridY, this.draggedPlayerData);
        } else if (this.scene && this.scene.drawPlacedPlayers) {
            // Fallback to full redraw if addPlacedPlayerContainer not available
            this.scene.drawPlacedPlayers();
        }
        
        // Clear drag state
        this.draggedPlayerIndex = null;
        this.draggedPlayerData = null;
        
        return true;
    }

    /**
     * Remove a player from the board (return to roster)
     */
    removePlayerFromBoard(playerIndex) {
        if (this.placedPlayers.has(playerIndex)) {
            this.placedPlayers.delete(playerIndex);
            this.updatePlacementUI();
            
            // Notify scene to redraw
            if (this.scene && this.scene.drawPlacedPlayers) {
                this.scene.drawPlacedPlayers();
            }
            
            console.log(`[PlacementManager] Removed player ${playerIndex} from board`);
            return true;
        }
        return false;
    }

    /**
     * Reposition a placed player
     */
    repositionPlayer(playerIndex, newX, newY) {
        if (!this.placedPlayers.has(playerIndex)) {
            console.log(`[PlacementManager] Cannot reposition player ${playerIndex} - not found in placedPlayers`);
            return false;
        }

        // Validate zone + hole + wall (without occupancy — we handle occupancy via swap)
        const pz = window.gameState?.spawnZones?.player;
        const key = `${newX},${newY}`;
        if (!pz?.has(key)) return false;

        const holeTiles = window.gameState?.holeTiles || new Set();
        const wallTiles = window.gameState?.wallTiles || new Set();
        const DIRS = [[0,1],[0,-1],[1,0],[-1,0]];
        const hasExit = DIRS.some(([dx, dy]) => {
            const nx = newX + dx, ny = newY + dy;
            if (nx < 0 || ny < 0 || nx >= GRID_SIZE || ny >= GRID_SIZE) return false;
            const nk = `${nx},${ny}`;
            return !holeTiles.has(nk) && !wallTiles.has(nk);
        });
        if (!hasExit) return false;

        const moversPos = this.placedPlayers.get(playerIndex);
        const oldX = moversPos.x;
        const oldY = moversPos.y;

        // If the target is occupied by another placed fighter, swap them
        for (const [otherIdx, otherPos] of this.placedPlayers) {
            if (otherIdx !== playerIndex && otherPos.x === newX && otherPos.y === newY) {
                otherPos.x = oldX;
                otherPos.y = oldY;
                console.log(`[PlacementManager] Swapped player ${otherIdx} to (${oldX}, ${oldY})`);
                break;
            }
        }

        moversPos.x = newX;
        moversPos.y = newY;

        console.log(`[PlacementManager] Repositioned player ${playerIndex} from (${oldX}, ${oldY}) to (${newX}, ${newY})`);
        this.updatePlacementUI();
        return true;
    }

    /**
     * Get placement at specific grid position
     */
    getPlacementAt(gridX, gridY) {
        for (const [playerIndex, placement] of this.placedPlayers) {
            if (placement.x === gridX && placement.y === gridY) {
                return { playerIndex, ...placement };
            }
        }
        return null;
    }

    /**
     * Update UI based on placement state
     */
    updatePlacementUI() {
        const rosterCards = document.querySelectorAll('.roster-player-card');
        
        // Update roster cards to show placed/unplaced state.
        // Permanent fighters (locked roguelike roster) keep their teal CSS styling;
        // only override border for regular generated cards.
        rosterCards.forEach((card, idx) => {
            const isPlaced    = this.placedPlayers.has(idx);
            const isPermanent = card.classList.contains('permanent-fighter');
            if (isPlaced) {
                // No opacity dim — card stays fully interactive for item equipping
                if (isPermanent) {
                    card.classList.add('deployed');
                    card.style.borderLeft = '';
                    card.style.background = '';
                } else {
                    card.style.border     = '2px solid #00ff00';
                }
            } else {
                card.style.opacity = '1';
                if (isPermanent) {
                    // Restore teal CSS styling
                    card.classList.remove('deployed');
                    card.style.borderLeft = '';
                    card.style.background = '';
                } else {
                    card.style.border = '1px solid #666666';
                }
            }
        });

        // Check if all players are placed
        const allPlaced = rosterCards.length > 0 && 
                         this.placedPlayers.size === rosterCards.length;
        
        const startBtn = document.getElementById('startBattleBtn');
        if (startBtn && this.isPlacementMode) {
            if (allPlaced) {
                startBtn.textContent = 'Start Battle';
                startBtn.disabled = false;
                
                // Auto-collapse roster when all placed
                const rosterSlots = document.getElementById('roster-slots');
                if (rosterSlots) rosterSlots.style.display = 'none';
                
                console.log('[PlacementManager] All units placed - roster collapsed');
            } else {
                startBtn.textContent = `Start Battle (${this.placedPlayers.size}/${rosterCards.length} placed)`;
                startBtn.disabled = true;
            }
        }
    }

    /**
     * Get all placements for battle initialization
     */
    getAllPlacements() {
        return Array.from(this.placedPlayers.entries()).map(([playerIndex, placement]) => ({
            playerIndex,
            x: placement.x,
            y: placement.y,
            data: placement.data
        }));
    }

    /**
     * Clear all placements
     */
    clearAllPlacements() {
        this.placedPlayers.clear();
        // Remove deployed state from all permanent fighter cards
        document.querySelectorAll('.roster-player-card.deployed').forEach(c => c.classList.remove('deployed'));
        this.updatePlacementUI();
        console.log('[PlacementManager] Cleared all placements');
    }

    /**
     * Convert screen coordinates to grid coordinates (for Phaser scene)
     */
    screenToGrid(screenX, screenY) {
        // Account for camera and grid origin
        const camera = this.scene.cameras.main;
        const zoom = camera.zoom;
        const cellSize = this.scene.cellSize;
        const CELL_SIZE_SCALE = 1; // Import if needed
        
        // Get grid origin from scene
        const gridOriginX = this.scene._lastGridOriginX || 0;
        const gridOriginY = this.scene._lastGridOriginY || 0;
        
        // Convert screen to world coordinates
        const worldPoint = camera.getWorldPoint(screenX, screenY);
        
        // Offset by grid origin
        const relX = worldPoint.x - gridOriginX;
        const relY = worldPoint.y - gridOriginY;
        
        // Reverse isometric projection
        // Standard isometric: isoX = (x-y)*cellSize/2, isoY = (x+y)*cellSize/4
        // Reverse: x = (isoX/(cellSize/2) + isoY/(cellSize/4)) / 2
        //          y = (isoY/(cellSize/4) - isoX/(cellSize/2)) / 2
        const gridX = Math.floor((relX / (cellSize / 2) + relY / (cellSize / 4)) / 2);
        const gridY = Math.floor((relY / (cellSize / 4) - relX / (cellSize / 2)) / 2);
        
        return { x: gridX, y: gridY };
    }
}
