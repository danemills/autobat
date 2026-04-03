/**
 * Roster Manager
 * Manages the left team roster with 7 slots for player-controlled fighters
 */

export class RosterManager {
    constructor(scene) {
        this.scene = scene;
        this.leftRoster = new Array(3).fill(null); // Only 3 slots for now
        console.log('[RosterManager] Initialized');
    }

    init() {
        console.log('[RosterManager] Setting up UI...');
        this.setupRosterDragAndDrop();
    }

    setupRosterDragAndDrop() {
        const rosterSlots = document.querySelectorAll('.roster-slot');
        console.log(`[RosterManager] Found ${rosterSlots.length} roster slots`);

        rosterSlots.forEach(slot => {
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
                
                const playerDataJson = e.dataTransfer.getData('application/json');
                if (!playerDataJson) return;

                const playerData = JSON.parse(playerDataJson);
                const targetSlot = parseInt(slot.dataset.slot);

                const sourceSlot = e.dataTransfer.getData('sourceSlot');

                if (sourceSlot !== '') {
                    this.movePlayerInRoster(parseInt(sourceSlot), targetSlot);
                } else {
                    this.addPlayerToRoster(playerData, targetSlot);
                }
            });
        });

        document.addEventListener('dragstart', (e) => {
            if (e.target.classList.contains('roster-fighter')) {
                const slot = e.target.closest('.roster-slot');
                const slotIndex = parseInt(slot.dataset.slot);
                // Drag logic here if needed
            }
        });
    }

    movePlayerInRoster(sourceSlot, targetSlot) {
        const playerData = this.leftRoster[sourceSlot];
        if (!playerData) return;

        const targetPlayer = this.leftRoster[targetSlot];
        this.leftRoster[targetSlot] = playerData;
        if (targetPlayer) {
            this.leftRoster[sourceSlot] = targetPlayer;
        } else {
            this.leftRoster[sourceSlot] = null;
        }
        this.updateRosterSlot(sourceSlot);
        this.updateRosterSlot(targetSlot);
    }

    removePlayerFromRoster(slotIndex) {
        this.leftRoster[slotIndex] = null;
        this.updateRosterSlot(slotIndex);
        console.log(`[RosterManager] Removed player from slot ${slotIndex + 1}`);
    }

    updateRosterSlot(slotIndex) {
        const player = this.leftRoster[slotIndex];
        const slotElem = document.querySelector(`.roster-slot[data-slot="${slotIndex}"]`);
        if (!slotElem) return;
        if (player) {
            slotElem.innerHTML = `
                <div class="roster-fighter" draggable="true">
                    <span style="font-size: 18px; color: #fff;">${player.name}</span>
                </div>
            `;
        } else {
            slotElem.innerHTML = '';
        }
    }

    addPlayerToRoster(playerData, slotIndex) {
        this.leftRoster[slotIndex] = playerData;
        this.updateRosterSlot(slotIndex);
        console.log(`[RosterManager] Added ${playerData.name} to roster slot ${slotIndex + 1}`);
    }

    movePlayerInRoster(sourceSlot, targetSlot) {
        const playerData = this.leftRoster[sourceSlot];
        if (!playerData) return;

        const targetPlayer = this.leftRoster[targetSlot];
        
        this.leftRoster[targetSlot] = playerData;
        
        if (targetPlayer) {
            this.leftRoster[sourceSlot] = targetPlayer;
        } else {
            this.leftRoster[sourceSlot] = null;
        }

        this.updateRosterSlot(sourceSlot);
        this.updateRosterSlot(targetSlot);
    }

    removePlayerFromRoster(slotIndex) {
        this.leftRoster[slotIndex] = null;
        this.updateRosterSlot(slotIndex);
        console.log(`[RosterManager] Removed player from slot ${slotIndex + 1}`);
    }

    updateRosterSlot(slotIndex) {
        const player = this.leftRoster[slotIndex];
            this.leftRoster[slotIndex] = playerData;
            this.updateRosterSlot(slotIndex);
            console.log(`[RosterManager] Added ${playerData.name} to roster slot ${slotIndex + 1}`);
        
        const slotElement = document.querySelector(
            `.roster-slot[data-team="left"][data-slot="${slotIndex}"]`
        );
        
        if (!slotElement) return;
        
        const slotContent = slotElement.querySelector('.slot-content');

        if (player) {
            slotElement.classList.add('filled');
            slotContent.innerHTML = `
                <div class="roster-fighter" draggable="true">
                    <div class="roster-fighter-name">${player.name}</div>
                    <div class="roster-fighter-stats">
                        HP: ${player.hp} | DMG: ${player.damage} | SPD: ${player.speed} | RNG: ${player.range}
                    </div>
                </div>
                <button class="roster-fighter-remove" onclick="window.rosterManager.removePlayerFromRoster(${slotIndex})">×</button>
            `;
        } else {
            slotElement.classList.remove('filled');
            slotContent.innerHTML = 'Empty';
        }
    }

    deployAllToBattle() {
        const allPlayers = this.leftRoster.filter(p => p !== null);

        if (allPlayers.length === 0) {
            alert('No players in roster to deploy!');
            return;
        }

        console.log(`[RosterManager] Deploying ${allPlayers.length} players to battle`);
        
        // TODO: Will integrate with battle scene later
        alert(`Ready to deploy ${allPlayers.length} players! (Integration pending)`);
    }

    getPlayerData(slotIndex) {
        return this.leftRoster[slotIndex];
    }
}
