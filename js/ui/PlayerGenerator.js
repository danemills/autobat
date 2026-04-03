/**
 * Player Generator
 * UI for creating custom fighters with stats and inventory
 */

import { generateAgentName } from '../utils/nameGenerator.js';
import { generateFaceCanvas } from '../faceGenerator.js';

export class PlayerGenerator {
    constructor(scene) {
        this.scene = scene;
        this.modal = null;
        this.currentInventory = [null, null, null];
        this.currentPlayerData = null;
        this.currentFaceCanvas = null;
        this.currentFacePalette = null;
        this.availableItems = [
            { 
                id: 'basicGun', 
                name: 'Basic Gun', 
                icon: '🔫',
                description: 'Range 3 ranged attack'
            },
            { 
                id: 'brassKnuckles', 
                name: 'Brass Knuckles', 
                icon: '👊',
                description: 'Doubles melee damage'
            }
        ];
        
        // Default stats (average = 5 out of 10)
        this.defaultStats = {
            hp: 5,
            damage: 5,
            speed: 5,
            range: 5
        };
        
        console.log('[PlayerGenerator] Initialized');
    }

    init() {
        console.log('[PlayerGenerator] Setting up UI...');
        
        // Get modal elements
        this.modal = document.getElementById('player-generator-modal');
        const toggleBtn = document.getElementById('generator-toggle');
        const closeBtn = document.getElementById('close-generator');
        
        if (!this.modal || !toggleBtn || !closeBtn) {
            console.warn('[PlayerGenerator] Required elements not found, skipping initialization');
            return;
        }
        
        // Toggle generator modal
        toggleBtn.addEventListener('click', () => this.open());
        closeBtn.addEventListener('click', () => this.close());
        
        // Close on outside click
        this.modal.addEventListener('click', (e) => {
            if (e.target === this.modal) this.close();
        });

        // Name generation
        const generateNameBtn = document.getElementById('generate-name-btn');
        if (generateNameBtn) {
            generateNameBtn.addEventListener('click', () => {
                document.getElementById('player-name').value = generateAgentName();
                this.updatePlayerCard();
            });
        }

        // Randomize all button
        const randomizeBtn = document.getElementById('randomize-all-btn');
        if (randomizeBtn) {
            randomizeBtn.addEventListener('click', () => {
                this.randomizeAll();
            });
        }

        // Save to roster button
        const saveToRosterBtn = document.getElementById('save-to-roster-btn');
        if (saveToRosterBtn) {
            saveToRosterBtn.addEventListener('click', () => {
                this.updatePlayerCard();
                alert('Player card updated! Drag it to a roster slot.');
            });
        }

        // Add player button
        const addPlayerBtn = document.getElementById('add-player-btn');
        if (addPlayerBtn) {
            addPlayerBtn.addEventListener('click', () => {
                this.addPlayerToBattle();
            });
        }

        // Initialize items pool
        this.populateItemsPool();

        // Setup drag and drop
        this.setupDragAndDrop();
        
        // Setup player card drag
        this.setupPlayerCardDrag();

        // Listen for stat bar clicks to update card
        ['hp', 'damage', 'speed', 'range'].forEach(stat => {
            const bar = document.getElementById(`stat-${stat}-bar`);
            if (bar) {
                bar.addEventListener('click', (e) => {
                    this.handleBarClick(e, stat);
                });
            }
        });

        const nameInput = document.getElementById('player-name');
        if (nameInput) {
            nameInput.addEventListener('input', () => this.updatePlayerCard());
        }
        
        // Setup stat bars click handlers
        ['hp', 'damage', 'speed', 'range'].forEach(stat => {
            const bar = document.getElementById(`stat-${stat}-bar`);
            if (bar) {
                bar.addEventListener('click', (e) => this.handleBarClick(e, stat));
            }
        });
        
        // Set default stats
        this.setDefaultStats();
    }

    setupStatSync(statName) {
        // Stats are now handled by bar clicking, no sliders to sync
    }
    
    handleBarClick(e, statName) {
        const bar = e.currentTarget;
        const rect = bar.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const segmentWidth = rect.width / 10;
        const clickedSegment = Math.floor(clickX / segmentWidth) + 1;
        const value = Math.max(1, Math.min(10, clickedSegment));
        
        this.setStatValue(statName, value);
        this.updatePlayerCard();
    }
    
    setStatValue(statName, value) {
        const bar = document.getElementById(`stat-${statName}-bar`);
        if (!bar) return;
        
        // Update segments
        const segments = bar.querySelectorAll('.stat-segment');
        segments.forEach((segment, index) => {
            if (index < value) {
                segment.classList.add('filled');
            } else {
                segment.classList.remove('filled');
            }
        });
        
        // Store value as data attribute
        bar.dataset.value = value;
    }
    
    getStatValue(statName) {
        const bar = document.getElementById(`stat-${statName}-bar`);
        return bar ? parseInt(bar.dataset.value || 5) : 5;
    }
    
    setDefaultStats() {
        ['hp', 'damage', 'speed', 'range'].forEach(stat => {
            this.setStatValue(stat, this.defaultStats[stat]);
        });
        this.renderPreview();
        this.updatePlayerCard();
    }

    populateItemsPool() {
        // Only allow the two real items in the pool
        this.availableItems = this.availableItems.slice(0, 2);
    }

    setupDragAndDrop() {
        // Make items draggable
        document.addEventListener('dragstart', (e) => {
            if (e.target.classList.contains('draggable-item') || e.target.classList.contains('item-in-slot')) {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', e.target.dataset.itemId);
                e.dataTransfer.setData('source', e.target.dataset.slot || 'pool');
            }
        });

        // Setup drop zones (inventory slots)
        const slots = document.querySelectorAll('.inventory-slot');
        slots.forEach(slot => {
            slot.addEventListener('dragover', (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                slot.classList.add('drag-over');
            });

            slot.addEventListener('dragleave', () => {
                slot.classList.remove('drag-over');
            });

            slot.addEventListener('drop', (e) => {
                e.preventDefault();
                slot.classList.remove('drag-over');
                
                const itemId = e.dataTransfer.getData('text/plain');
                const sourceSlot = e.dataTransfer.getData('source');
                const targetSlot = parseInt(slot.dataset.slot);

                this.handleItemDrop(itemId, sourceSlot, targetSlot);
            });
        });
    }

    handleItemDrop(itemId, sourceSlot, targetSlot) {
        const item = this.availableItems.find(i => i.id === itemId);
        if (!item) return;

        // If dropping from another slot, clear the source
        if (sourceSlot !== 'pool') {
            this.currentInventory[parseInt(sourceSlot)] = null;
            this.updateInventorySlot(parseInt(sourceSlot));
        }

        // Set the target slot
        this.currentInventory[targetSlot] = item;
        this.updateInventorySlot(targetSlot);
        
        // Update preview to show new weapons
        this.renderPreview();
    }

    updateInventorySlot(slotIndex) {
        const slotContent = document.getElementById(`inv-slot-${slotIndex}`);
        const itemNameLabel = document.getElementById(`item-name-${slotIndex}`);
        if (!slotContent || !itemNameLabel) return;
        const item = this.currentInventory[slotIndex];
        if (item) {
            slotContent.innerHTML = `
                <div class="item-in-slot" draggable="true" data-item-id="${item.id}" data-slot="${slotIndex}" style="display: flex; flex-direction: column; align-items: center; justify-content: flex-start; height: 100%; width: 100%;">
                    <span style="font-size: 48px; line-height: 1; flex: 2 1 66%; display: flex; align-items: flex-start; justify-content: center; width: 100%">${item.icon}</span>
                </div>
            `;
            itemNameLabel.textContent = item.name;
        } else {
            slotContent.innerHTML = 'Empty';
            slotContent.className = 'slot-content';
            itemNameLabel.textContent = '';
        }
    }

    setupPlayerCardDrag() {
        // Card removed from UI - functionality moved to roster integration
    }

    getCurrentPlayerData() {
        const nameInput = document.getElementById('player-name');
        const name = (nameInput ? nameInput.value : '') || generateAgentName();
        
        // Get stat values from bars (1-10 scale)
        const hp = this.getStatValue('hp');
        const damage = this.getStatValue('damage');
        const speed = this.getStatValue('speed');
        const range = this.getStatValue('range');
        
        // Convert to game scale (hp: 10-100, damage: 1-20, speed: 1-10, range: 1-5)
        const gameHp = hp * 10; // 10-100
        const gameDamage = Math.ceil(damage * 2); // 2-20
        const gameSpeed = speed; // 1-10
        const gameRange = Math.ceil(range / 2); // 1-5

        return {
            name,
            hp: gameHp,
            maxHp: gameHp,
            damage: gameDamage,
            speed: gameSpeed,
            range: gameRange,
            team: 'left',
            inventory: this.currentInventory.filter(item => item !== null)
        };
    }

    renderPreview() {
        const canvas = document.getElementById('preview-canvas');
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        
        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Generate or use existing face
        if (!this.currentFaceCanvas) {
            const result = generateFaceCanvas();
            this.currentFaceCanvas = result.canvas;
            this.currentFacePalette = result.palette;
        }
        
        // Draw face (centered at top, scaled up for 128x160 canvas)
        const faceScale = 5; // Larger scale for 128x160 canvas
        const faceSize = 16 * faceScale; // 80px
        const faceX = (canvas.width - faceSize) / 2;
        const faceY = 4; // Small top padding
        
        ctx.drawImage(this.currentFaceCanvas, faceX, faceY, faceSize, faceSize);
        
        // Draw simple body below face
        const bodyTop = faceY + faceSize;
        const bodyWidth = 56;
        const bodyHeight = 36;
        const bodyX = (canvas.width - bodyWidth) / 2;
        
        // Body (rectangle)
        // ctx.fillStyle = '#2a2a2a';
        // ctx.strokeStyle = '#000000';
        // ctx.lineWidth = 1;
        // ctx.fillRect(bodyX, bodyTop, bodyWidth, bodyHeight);
        // ctx.strokeRect(bodyX, bodyTop, bodyWidth, bodyHeight);
        
        // Draw hands at shoulder level
        const handY = faceY + faceSize + 8;
        const handRadius = 9;
        const handXLeft = faceX - 4;
        const handXRight = faceX + faceSize + 4;
        
        // Left hand
        ctx.fillStyle = '#fbe6c2';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(handXLeft, handY, handRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        
        // Right hand
        ctx.beginPath();
        ctx.arc(handXRight, handY, handRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        
        // Draw weapons on hands (larger emojis for better visibility)
        const inventory = this.currentInventory;
        
        // Check for gun (right hand)
        if (inventory.some(item => item && item.id === 'basicGun')) {
            ctx.font = '27px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('🔫', handXRight, handY);
        }
        
        // Check for brass knuckles (both hands)
        if (inventory.some(item => item && item.id === 'brassKnuckles')) {
            ctx.font = '24px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('👊', handXLeft, handY);
            ctx.fillText('👊', handXRight, handY);
        }
    }

    updatePlayerCard() {
        // Just update internal data - card UI removed
        const playerData = this.getCurrentPlayerData();
        this.currentPlayerData = playerData;
    }

    randomizeAll() {
        // Random name
        const nameInput = document.getElementById('player-name');
        if (nameInput) nameInput.value = generateAgentName();

        // Random stats (1-10 for each bar)
        ['hp', 'damage', 'speed', 'range'].forEach(stat => {
            const randomValue = Math.floor(Math.random() * 10) + 1; // 1-10
            this.setStatValue(stat, randomValue);
        });

        // Random items (0-3 items)
        const numItems = Math.floor(Math.random() * 4);
        this.currentInventory = [null, null, null];
        
        const shuffled = [...this.availableItems].sort(() => Math.random() - 0.5);
        for (let i = 0; i < numItems && i < shuffled.length; i++) {
            this.currentInventory[i] = shuffled[i];
        }

        // Update all slots
        for (let i = 0; i < 3; i++) {
            this.updateInventorySlot(i);
        }
        
        // Generate new face
        this.currentFaceCanvas = null;
        this.currentFacePalette = null;
        
        this.renderPreview();
        this.updatePlayerCard();
    }

    addPlayerToBattle() {
        const playerData = this.getCurrentPlayerData();

        console.log('[PlayerGenerator] Adding player to battle:', playerData);
        
        // TODO: Will integrate with battle scene later
        alert(`Player ${playerData.name} ready! (Battle integration pending)`);

        this.close();
    }

    open() {
        if (!this.modal) return;
        
        this.modal.classList.add('active');
        const nameInput = document.getElementById('player-name');
        if (nameInput && !nameInput.value) {
            nameInput.value = generateAgentName();
        }
        this.renderPreview();
        this.updatePlayerCard();
    }

    close() {
        if (!this.modal) return;
        this.modal.classList.remove('active');
    }
}

// Item pool modal handlers
const itemsPoolModal = document.getElementById('items-pool-modal');
const openItemsPoolBtn = document.getElementById('open-items-pool-btn');
const closeItemsPoolBtn = document.getElementById('close-items-pool');
if (openItemsPoolBtn) {
    openItemsPoolBtn.addEventListener('click', () => {
        if (itemsPoolModal) itemsPoolModal.classList.add('active');
    });
}
if (closeItemsPoolBtn) {
    closeItemsPoolBtn.addEventListener('click', () => {
        if (itemsPoolModal) itemsPoolModal.classList.remove('active');
    });
}
if (itemsPoolModal) {
    itemsPoolModal.addEventListener('click', (e) => {
        if (e.target === itemsPoolModal) itemsPoolModal.classList.remove('active');
    });
}
