import { generateAgentName } from '../utils/nameGenerator.js';
import { generateFaceCanvas } from '../faceGenerator.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';
// --- Items Container UI ---
// --- Items Container UI (now handled in injectRosterManagerUI) ---

// ── Shared item tooltip ────────────────────────────────────────────────────
function _ensureItemTooltip() {
    if (document.getElementById('item-tooltip')) return;
    const tip = document.createElement('div');
    tip.id = 'item-tooltip';
    tip.style.cssText = [
        'position:fixed', 'z-index:99999', 'pointer-events:none', 'display:none',
        'background:rgba(10,14,22,0.97)', 'border:1px solid #555', 'border-radius:3px',
        'padding:5px 8px', 'max-width:160px', 'box-shadow:0 2px 8px rgba(0,0,0,0.7)'
    ].join(';');
    document.body.appendChild(tip);
}
function _showItemTooltip(e, icon) {
    _ensureItemTooltip();
    const tip = document.getElementById('item-tooltip');
    const ICON_TO_ID = {};
    for (const [id, def] of Object.entries(ITEM_DEFS)) ICON_TO_ID[def.icon] = id;
    const itemId  = ICON_TO_ID[icon];
    const itemDef = itemId ? ITEM_DEFS[itemId] : null;
    if (!itemDef) { tip.style.display = 'none'; return; }
    tip.innerHTML = `<span style="font-size:10px;font-weight:700;color:#7cf3ff;font-family:Inter,sans-serif;">${itemDef.name}</span><span style="font-size:9px;color:#ffcc44;font-family:Inter,sans-serif;"> · ${itemDef.cost}pt</span><br><span style="font-size:9px;color:#cccccc;font-family:Inter,sans-serif;line-height:1.3;">${itemDef.description}</span>`;
    tip.style.display = 'block';
    _positionItemTooltip(e);
}
function _positionItemTooltip(e) {
    const tip = document.getElementById('item-tooltip');
    if (!tip || tip.style.display === 'none') return;
    const x = e.clientX + 12;
    const y = e.clientY + 12;
    tip.style.left = Math.min(x, window.innerWidth  - tip.offsetWidth  - 8) + 'px';
    tip.style.top  = Math.min(y, window.innerHeight - tip.offsetHeight - 8) + 'px';
}
function _hideItemTooltip() {
    const tip = document.getElementById('item-tooltip');
    if (tip) tip.style.display = 'none';
}

export function injectRosterManagerUI() {
    // Only insert the roster slots container, no tall box or roster label
    // Move near top, reduce gap for 7 cards
    const rosterHTML = `
        <div id="roster-slots" style="display: flex; flex-direction: column; gap: 3px; position:fixed; top:10px; left:130px; z-index:1000;">
            <button id="deploy-all-btn" style="display:none;">Lock In Team</button>
        </div>`;
    document.body.insertAdjacentHTML('beforeend', rosterHTML);
        // Deploy All button logic
        setTimeout(() => {
            const deployBtn = document.getElementById('deploy-all-btn');
            if (deployBtn) {
                deployBtn.onclick = function() {
                    // Get all player data from roster cards
                    const rosterCards = document.querySelectorAll('.roster-player-card');
                    const players = [];
                    rosterCards.forEach((card, idx) => {
                        const nameLabel = card.querySelector('.name-label');
                        const statBars = card.querySelectorAll('.stat-bar');
                        const inventorySlots = card.querySelectorAll('.inventory-slot');
                        const canvas = card.querySelector('.roster-canvas');
                        // Extract stats — order: [0]=HP, [1]=MSPD, [2]=ASPD, [3]=INT, [4]=ACC
                        const hpBar   = statBars[0];
                        const mspdBar = statBars[1];
                        const aspdBar = statBars[2];
                        const intBar  = statBars[3];
                        const accBar  = statBars[4];
                        const hp        = hpBar   ? parseInt(hpBar.dataset.value   || '5') : 5;
                        const moveSpeed = mspdBar ? parseInt(mspdBar.dataset.value || '5') : 5;
                        const attackSpeed = aspdBar ? parseInt(aspdBar.dataset.value || '5') : 5;
                        const intelligence = intBar ? parseInt(intBar.dataset.value || '5') : 5;
                        const accuracy    = accBar  ? parseInt(accBar.dataset.value  || '5') : 5;
                        // Extract items
                        const items = [];
                        inventorySlots.forEach(slot => {
                            const icon = slot.querySelector('.slot-content');
                            const itemName = slot.querySelector('.item-name');
                            if (icon && icon.textContent) {
                                items.push({
                                    icon: icon.textContent,
                                    name: itemName ? itemName.textContent : ''
                                });
                            }
                        });
                        // Get face-only data (saved before hands are drawn)
                        let faceData = null;
                        if (canvas) {
                            faceData = card.faceData || canvas.toDataURL();
                        }
                        players.push({
                            name: nameLabel ? nameLabel.textContent : `Player ${idx + 1}`,
                            hp, moveSpeed, attackSpeed, intelligence, accuracy, items, faceData, idx
                        });
                    });
                    // Lock in the roster — auto-deployed when battle round begins.
                    window._pendingRosterDeployment = players;
                    // Enemy budget = total pts the player actually spent (fighters + items)
                    // so the enemy team always matches player power exactly.
                    if (window.runState?.isRunActive) {
                        let spent = 0;
                        document.querySelectorAll('#roster-slots .roster-player-card .point-value').forEach(el => {
                            spent += parseInt(el.textContent || '0') || 0;
                        });
                        window.runState.roundBudget = Math.max(3, spent);
                        window.ENEMY_BUDGET = window.runState.roundBudget;
                    }
                    window.battleSelectScreen?.show();
                };
            }
        }, 0);
    // Items container — left-side widget with pts display + 3x3 item grid
    const itemsContainer = document.createElement('div');
    itemsContainer.id = 'items-container';
    itemsContainer.style.position = 'fixed';
    itemsContainer.style.top = '10px';
    itemsContainer.style.left = '10px';
    itemsContainer.style.right = '';
    itemsContainer.style.zIndex = '30000';
    itemsContainer.style.background = 'rgba(10,14,18,0.92)';
    itemsContainer.style.border = '1px solid #666666';
    itemsContainer.style.boxShadow = '0 0 8px rgba(102,102,102,0.12)';
    itemsContainer.style.borderRadius = '4px';
    itemsContainer.style.padding = '8px';
    itemsContainer.style.width = '110px';
    itemsContainer.style.display = 'block';
    // ── Points display header ──
    const ptsDisplay = document.createElement('div');
    ptsDisplay.id = 'left-pts-display';
    ptsDisplay.style.cssText = [
        'display:flex', 'flex-direction:column', 'align-items:center',
        'padding-bottom:7px', 'margin-bottom:7px',
        'border-bottom:1px solid rgba(102,102,102,0.4)',
    ].join(';');
    ptsDisplay.innerHTML = `
        <span style="font-size:9px;color:#888;text-transform:uppercase;letter-spacing:1px;line-height:1;">Coins</span>
        <span id="left-pts-value" style="font-size:26px;font-weight:900;color:#ffe066;line-height:1.1;font-family:'VT323',monospace;">0</span>
    `;
    itemsContainer.appendChild(ptsDisplay);
    // Expose updater so other screens can refresh the display
    window.updateLeftPtsDisplay = () => {
        const el = document.getElementById('left-pts-value');
        if (el) el.textContent = window.runState?.spendablePoints ?? window.gameState?.availablePoints ?? 0;
    };
    // Roster toggle button
    const rosterBtn = document.createElement('button');
    rosterBtn.id = 'left-roster-btn';
    rosterBtn.textContent = 'Roster ▼';
    rosterBtn.style.cssText = [
        'width:100%', 'padding:4px 0', 'margin-bottom:7px',
        'background:rgba(0,255,136,0.15)', 'border:1px solid rgba(0,255,136,0.4)',
        'border-radius:3px', 'color:#00ff88', 'font-size:10px',
        'font-weight:700', 'letter-spacing:1px', 'text-transform:uppercase',
        'cursor:pointer', 'transition:background 0.1s',
    ].join(';');
    rosterBtn.addEventListener('mouseenter', () => { rosterBtn.style.background = 'rgba(0,255,136,0.3)'; });
    rosterBtn.addEventListener('mouseleave', () => { rosterBtn.style.background = 'rgba(0,255,136,0.15)'; });
    rosterBtn.addEventListener('click', () => {
        const rs = document.getElementById('roster-slots');
        if (!rs) return;
        const show = rs.style.display === 'none';
        rs.style.display = show ? 'flex' : 'none';
        rosterBtn.textContent = show ? 'Roster ▲' : 'Roster ▼';
    });
    itemsContainer.appendChild(rosterBtn);
    // 3x3 item grid
    const grid = document.createElement('div');
    grid.style.display = 'grid';
    grid.style.gridTemplateColumns = 'repeat(3, 1fr)';
    grid.style.gridTemplateRows = 'repeat(3, 1fr)';
    grid.style.gap = '4px';
    grid.style.width = '90px';
    grid.style.height = '90px';
    grid.style.margin = '0 auto';
    itemsContainer.appendChild(grid);
    // Item grid — cells populated dynamically from runState.unequippedItems
    const itemCells = [];
    for (let i = 0; i < 9; i++) {
        const cell = document.createElement('div');
        cell.className = 'item-cell';
        cell.style.background = '#2a3a5a'; // Match Phaser grid player tile color
        cell.style.border = '2px solid #666';
        cell.style.borderRadius = '2px'; // less rounded
        cell.style.display = 'flex';
        cell.style.flexDirection = 'column';
        cell.style.alignItems = 'center';
        cell.style.justifyContent = 'center';
        cell.style.height = '26px';
        cell.style.width = '26px';
        cell.style.cursor = 'grab';
        cell.innerHTML = `<span class="item-icon" style="font-size:1.2em;"></span><span class="item-name" style="display:none;"></span>`;
        grid.appendChild(cell);
        itemCells.push(cell);
        // Tooltip on hover
        cell.addEventListener('mouseenter', (e) => { const ic = cell.querySelector('.item-icon').textContent.trim(); if (ic) _showItemTooltip(e, ic); });
        cell.addEventListener('mousemove',  (e) => _positionItemTooltip(e));
        cell.addEventListener('mouseleave', ()  => _hideItemTooltip());
        // --- Drag and Drop for item container cells ---
        cell.setAttribute('draggable', 'true');
        cell.addEventListener('dragstart', function(e) {
            const icon = cell.querySelector('.item-icon').textContent;
            const name = cell.querySelector('.item-name') ? cell.querySelector('.item-name').textContent : '';
            if (!icon) { e.preventDefault(); return; }
            e.dataTransfer.setData('text/plain', JSON.stringify({icon, name, fromContainer: true, fromCell: i}));
            // Track drag so dragend can restore on failed drop
            window._autobatItemDrag = { type: 'container', cellEl: cell, icon, name, consumed: false };
            // Set custom drag image
            const dragImg = document.createElement('div');
            dragImg.style.width = '32px';
            dragImg.style.height = '32px';
            dragImg.style.background = '#2a3a5a'; // Match Phaser grid player tile color
            dragImg.style.border = '2px solid #666';
            dragImg.style.borderRadius = '2px';
            dragImg.style.display = 'flex';
            dragImg.style.alignItems = 'center';
            dragImg.style.justifyContent = 'center';
            dragImg.style.fontSize = '1.7em';
            dragImg.style.color = '#7cf3ff';
            dragImg.innerHTML = icon;
            document.body.appendChild(dragImg);
            e.dataTransfer.setDragImage(dragImg, 16, 16);
            setTimeout(() => { document.body.removeChild(dragImg); }, 0);
            setTimeout(() => { cell.classList.add('dragging'); }, 0);
        });
        cell.addEventListener('dragend', function() {
            cell.classList.remove('dragging');
            // If the drop never landed on a valid target, restore the item to this cell
            const drag = window._autobatItemDrag;
            if (drag && drag.type === 'container' && drag.cellEl === cell && !drag.consumed) {
                cell.querySelector('.item-icon').textContent = drag.icon;
                cell.querySelector('.item-name').textContent = drag.name;
            }
            if (drag && drag.cellEl === cell) window._autobatItemDrag = null;
        });
        cell.addEventListener('dragover', function(e) {
            e.preventDefault();
            cell.classList.add('drag-over');
        });
        cell.addEventListener('dragleave', function() {
            cell.classList.remove('drag-over');
        });
        cell.addEventListener('drop', function(e) {
            e.preventDefault();
            e.stopPropagation();
            cell.classList.remove('drag-over');
            const data = JSON.parse(e.dataTransfer.getData('text/plain'));
            if (!data.icon) return;
            // Use this cell if empty, otherwise find the first empty cell
            let dest = cell;
            if (dest.querySelector('.item-icon').textContent) {
                const allCells = document.querySelectorAll('#items-container .item-cell');
                dest = null;
                for (const c of allCells) {
                    if (!c.querySelector('.item-icon').textContent) { dest = c; break; }
                }
            }
            if (!dest) return; // shop full
            dest.querySelector('.item-icon').textContent = data.icon;
            dest.querySelector('.item-name').textContent = data.name;
            // If the source was another container cell, clear it
            if (data.fromContainer) {
                const srcCell = document.querySelectorAll('#items-container .item-cell')[data.fromCell];
                if (srcCell && srcCell !== dest) {
                    srcCell.querySelector('.item-icon').textContent = '';
                    srcCell.querySelector('.item-name').textContent = '';
                }
            }
            // Mark drag consumed so dragend won't restore source
            if (window._autobatItemDrag) window._autobatItemDrag.consumed = true;
            // Update roster pts after item returned
            const ptsEl = document.getElementById('playerPtsDisplay');
            if (ptsEl) {
                let total = 0;
                document.querySelectorAll('.roster-player-card .point-value').forEach(e => { total += parseInt(e.textContent || '0') || 0; });
                ptsEl.textContent = total + ' pts';
            }
        });
    }
    // Container-level catch-all so drops on the padding area still land
    itemsContainer.addEventListener('dragover', (e) => e.preventDefault());
    itemsContainer.addEventListener('drop', function(e) {
        e.preventDefault();
        const data = JSON.parse(e.dataTransfer.getData('text/plain') || '{}');
        if (!data.icon) return;
        const allCells = document.querySelectorAll('#items-container .item-cell');
        for (const c of allCells) {
            if (!c.querySelector('.item-icon').textContent) {
                c.querySelector('.item-icon').textContent = data.icon;
                c.querySelector('.item-name').textContent = data.name;
                if (data.fromContainer) {
                    const srcCell = allCells[data.fromCell];
                    if (srcCell && srcCell !== c) { srcCell.querySelector('.item-icon').textContent = ''; srcCell.querySelector('.item-name').textContent = ''; }
                }
                // Mark drag consumed so dragend won't restore source
                if (window._autobatItemDrag) window._autobatItemDrag.consumed = true;
                break;
            }
        }
    });
    // Expose a refresher so other screens can sync the grid with runState.unequippedItems
    window.refreshItemsContainer = () => {
        const rs = window.runState;
        const unequipped = rs?.unequippedItems || [];
        itemCells.forEach((cell, i) => {
            const itemId = unequipped[i] || null;
            const def = itemId ? ITEM_DEFS[itemId] : null;
            cell.querySelector('.item-icon').textContent = def ? def.icon : '';
            cell.querySelector('.item-name').textContent = def ? def.name : '';
        });
    };
    // Turn counter row (updated by BattleScene.updateUI)
    const turnRow = document.createElement('div');
    turnRow.id = 'left-turn-row';
    turnRow.style.cssText = 'margin-top:8px;padding-top:7px;border-top:1px solid rgba(102,102,102,0.4);display:flex;flex-direction:column;align-items:center;';
    turnRow.innerHTML = [
        '<span style="font-size:9px;color:#888;text-transform:uppercase;letter-spacing:1px;line-height:1;">Turn</span>',
        '<span id="left-turn-display" style="font-size:22px;font-weight:900;color:#7cf3ff;line-height:1.1;font-family:\'VT323\',monospace;">0</span>',
    ].join('');
    itemsContainer.appendChild(turnRow);
    // Speed slider — inside the left column widget so it inherits its high z-index
    const speedRow = document.createElement('div');
    speedRow.style.cssText = 'margin-top:8px;padding-top:7px;border-top:1px solid rgba(102,102,102,0.4);';
    speedRow.innerHTML = [
        '<span style="color:#00ff88;font-size:9px;text-transform:uppercase;letter-spacing:1px;">Speed</span>',
        '<input type="range" id="speedSlider" min="100" max="300" value="200" step="10"',
        '       style="width:90px;cursor:pointer;margin-top:2px;display:block;">',
    ].join('');
    itemsContainer.appendChild(speedRow);

    window.refreshItemsContainer();
    document.body.appendChild(itemsContainer);

    // Floating START BATTLE button — shown after fighters are auto-deployed, hidden when battle begins
    const startRogueBtn = document.createElement('button');
    startRogueBtn.id = 'roguelike-start-btn';
    startRogueBtn.textContent = 'Start Battle';
    startRogueBtn.style.cssText = [
        'position:fixed', 'bottom:32px', 'left:50%', 'transform:translateX(-50%)',
        'z-index:2000', 'display:none',
        'background:rgba(0,200,80,0.92)', 'color:#fff',
        'border:2px solid #00ff88', 'border-radius:6px',
        'padding:12px 48px', 'font-size:18px', 'font-weight:800',
        "font-family:'Inter','Segoe UI',Arial,sans-serif",
        'letter-spacing:2px', 'text-transform:uppercase',
        'cursor:pointer', 'box-shadow:0 4px 24px rgba(0,200,80,0.4)',
        'transition:background 0.15s'
    ].join(';');
    startRogueBtn.addEventListener('mouseenter', () => { startRogueBtn.style.background = 'rgba(0,230,100,1)'; });
    startRogueBtn.addEventListener('mouseleave', () => { startRogueBtn.style.background = 'rgba(0,200,80,0.92)'; });
    startRogueBtn.addEventListener('click', () => {
        const scene = window.game?.scene?.getScene('BattleScene');
        if (scene) scene.startBattle();
    });
    document.body.appendChild(startRogueBtn);

    // Add roster toggle logic (external button in index.html — only toggles roster-slots)
    const rosterToggleBtn = document.getElementById('roster-toggle');
    const rosterSlots = document.getElementById('roster-slots');
    if (rosterToggleBtn && rosterSlots) {
        rosterToggleBtn.addEventListener('click', () => {
            const show = rosterSlots.style.display === 'none';
            rosterSlots.style.display = show ? 'flex' : 'none';
        });
    }
    // Insert 3 identical player cards using a prototype
    const cardPrototype = `
        <div class="roster-player-card roster-slot" style="background: rgba(10,14,18,0.92); border: 1px solid #666666; box-shadow: 0 0 8px rgba(102,102,102,0.12); border-radius: 5px; padding: 5px 8px; margin-bottom: 0; display:flex; flex-direction:row; min-width:300px; max-width:460px; position:relative; align-items:center; gap:6px; box-sizing:border-box;">
            <div class="point-label" style="flex:0 0 22px; display:flex; flex-direction:column; align-items:center; justify-content:center; padding-right:5px; border-right:1px solid #444444; margin-right:1px; pointer-events:none; gap:0; align-self:stretch;">
                <span style="font-size:6px; color:#aaaaaa; text-transform:uppercase; letter-spacing:0.3px; line-height:1;">PTS</span>
                <span class="point-value" style="font-size:14px; font-weight:700; color:#ffe066; line-height:1.1;">3</span>
            </div>
            <div style="display:flex; flex:1; align-items:center; gap:6px; min-width:0;">
                <!-- Avatar + name -->
                <div class="photo-frame" style="flex:0 0 54px; height:70px; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                    <div style="position:relative; width:46px; height:46px; display:flex; align-items:center; justify-content:center;">
                        <button class="dice-btn" style="position:absolute; top:-8px; left:-8px; width:16px; height:16px; font-size:11px; background:none; border:none; box-shadow:none; color:#fff; padding:0; z-index:3; cursor:pointer;">🎲</button>
                        <canvas class="roster-canvas" width="46" height="46" style="background:#222; border-radius:3px; width:46px; height:46px; display:block; image-rendering:pixelated; image-rendering:crisp-edges;"></canvas>
                    </div>
                    <div class="name-label" style="font-size:9px; font-weight:600; color:#fff; margin-top:2px; text-align:center; width:54px; letter-spacing:0.3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></div>
                </div>
                <!-- Stats + inventory -->
                <div style="flex:1; min-width:0; display:flex; flex-direction:column; justify-content:center; gap:3px;">
                    <!-- Top row: stat columns + inventory slots side by side -->
                    <div style="display:flex; flex-direction:row; align-items:flex-start; gap:6px;">
                        <!-- Two-column stat layout -->
                        <div class="stat-bars" style="flex:0 0 auto; display:flex; flex-direction:row; gap:5px; align-items:flex-start;">
                            <!-- Column A: HP / MSPD -->
                            <div style="display:flex; flex-direction:column; gap:2px;">
                                <div class="stat-row-bar" style="display:flex; flex-direction:column; gap:0;">
                                    <div class="stat-bar" style="display:flex; gap:1px;" data-value="5">
                                        <div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div>
                                    </div>
                                    <div class="stat-label" style="display:block; text-align:left; align-self:flex-start; font-size:6px; color:#fff; text-transform:uppercase; white-space:nowrap; margin-top:1px; line-height:1;">Health</div>
                                </div>
                                <div class="stat-row-bar" style="display:flex; flex-direction:column; gap:0;">
                                    <div class="stat-bar" style="display:flex; gap:1px;" data-value="5">
                                        <div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div>
                                    </div>
                                    <div class="stat-label" style="display:block; text-align:left; align-self:flex-start; font-size:6px; color:#ff6b6b; text-transform:uppercase; white-space:nowrap; margin-top:1px; line-height:1;">Move Speed</div>
                                </div>
                            </div>
                            <!-- Column B: ASPD / INT / ACC -->
                            <div style="display:flex; flex-direction:column; gap:2px;">
                                <div class="stat-row-bar" style="display:flex; flex-direction:column; gap:0;">
                                    <div class="stat-bar" style="display:flex; gap:1px;" data-value="5">
                                        <div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div>
                                    </div>
                                    <div class="stat-label" style="display:block; text-align:left; align-self:flex-start; font-size:6px; color:#00ccff; text-transform:uppercase; white-space:nowrap; margin-top:1px; line-height:1;">Attack Speed</div>
                                </div>
                                <div class="stat-row-bar" style="display:flex; flex-direction:column; gap:0;">
                                    <div class="stat-bar" style="display:flex; gap:1px;" data-value="5">
                                        <div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div>
                                    </div>
                                    <div class="stat-label" style="display:block; text-align:left; align-self:flex-start; font-size:6px; color:#ffe066; text-transform:uppercase; white-space:nowrap; margin-top:1px; line-height:1;">Intelligence</div>
                                </div>
                                <div class="stat-row-bar" style="display:flex; flex-direction:column; gap:0;">
                                    <div class="stat-bar" style="display:flex; gap:1px;" data-value="5">
                                        <div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div><div class="stat-segment" style="width:6px; height:6px; border-radius:1px;"></div>
                                    </div>
                                    <div class="stat-label" style="display:block; text-align:left; align-self:flex-start; font-size:6px; color:#a8ff78; text-transform:uppercase; white-space:nowrap; margin-top:1px; line-height:1;">Accuracy</div>
                                </div>
                            </div>
                        </div>
                        <!-- Inventory: 3 square slots + abilities fine print beneath -->
                        <div style="flex:0 0 auto; margin-left:auto; display:flex; flex-direction:column; gap:2px; justify-content:flex-start; align-items:flex-start;">
                            <div class="inventory-list" style="display:flex; flex-direction:row; align-items:flex-start; gap:3px; padding:2px; background:rgba(0,0,0,0.13); border-radius:3px;">
                                <div class="inventory-slot" data-slot="0" style="width:26px; height:26px; min-width:26px; min-height:26px; max-width:26px; max-height:26px; background:rgba(10,24,51,0.7); border:1px solid #666666; border-radius:2px; display:flex; align-items:center; justify-content:center; flex-shrink:0; box-sizing:border-box;">
                                    <span class="slot-content" style="font-size:15px; line-height:1; color:#7cf3ff;"></span>
                                    <span class="item-name" style="display:none;"></span>
                                </div>
                                <div class="inventory-slot" data-slot="1" style="width:26px; height:26px; min-width:26px; min-height:26px; max-width:26px; max-height:26px; background:rgba(10,24,51,0.7); border:1px solid #666666; border-radius:2px; display:flex; align-items:center; justify-content:center; flex-shrink:0; box-sizing:border-box;">
                                    <span class="slot-content" style="font-size:15px; line-height:1; color:#7cf3ff;"></span>
                                    <span class="item-name" style="display:none;"></span>
                                </div>
                                <div class="inventory-slot" data-slot="2" style="width:26px; height:26px; min-width:26px; min-height:26px; max-width:26px; max-height:26px; background:rgba(10,24,51,0.7); border:1px solid #666666; border-radius:2px; display:flex; align-items:center; justify-content:center; flex-shrink:0; box-sizing:border-box;">
                                    <span class="slot-content" style="font-size:15px; line-height:1; color:#7cf3ff;"></span>
                                    <span class="item-name" style="display:none;"></span>
                                </div>
                            </div>
                            <!-- Fine-print abilities under the slots -->
                            <div class="abilities-line" style="font-size:7px; color:#7cf3ff; font-style:italic; letter-spacing:0.3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:92px; pointer-events:none; padding-left:2px; min-height:9px;"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
    const slotsContainer = document.getElementById('roster-slots');

    // ── Unique card IDs so item-drag cross-card lookups never use stale indices ──
    let _cardIdCounter = 0;

    // ── + Fighter button ──────────────────────────────────────────────────────────
    const addCardBtn = document.createElement('button');
    addCardBtn.id = 'add-fighter-btn';
    addCardBtn.textContent = '+ Fighter';
    addCardBtn.style.cssText = 'display:none;';
    addCardBtn.addEventListener('mouseenter', () => { addCardBtn.style.background = '#0a3320'; });
    addCardBtn.addEventListener('mouseleave', () => { addCardBtn.style.background = '#0d1f14'; });

    function _refreshPtsDisplay() {
        const el = document.getElementById('playerPtsDisplay');
        if (el) {
            let total = 0;
            document.querySelectorAll('.roster-player-card .point-value').forEach(e => { total += parseInt(e.textContent || '0') || 0; });
            el.textContent = total + ' pts';
        }
        // Also refresh the HP bar so it reflects the current roster size/HP
        const bs = window.game?.scene?.getScene?.('BattleScene');
        if (bs && typeof bs.updateTeamHPBars === 'function') bs.updateTeamHPBars();
    }

    function addRosterCard() {
        // Hard cap: no more than 7 fighters on any team
        if (slotsContainer.querySelectorAll('.roster-player-card').length >= 7) {
            addCardBtn.style.borderColor = '#ff4444';
            addCardBtn.style.color = '#ff4444';
            setTimeout(() => { addCardBtn.style.borderColor = '#00ff88'; addCardBtn.style.color = '#00ff88'; }, 500);
            return;
        }
        // In roguelike mode, spend from runState. Fallback to legacy ENEMY_BUDGET gate.
        const COST = 3; // FIGHTER_COST
        if (window.runState?.isRunActive) {
            if (!window.runState.spendPoints(COST)) {
                addCardBtn.style.borderColor = '#ff4444';
                addCardBtn.style.color = '#ff4444';
                setTimeout(() => { addCardBtn.style.borderColor = '#00ff88'; addCardBtn.style.color = '#00ff88'; }, 500);
                return;
            }
            window.updateLeftPtsDisplay?.();
        } else {
            const BUDGET = window.ENEMY_BUDGET || 13;
            let currentCost = 0;
            document.querySelectorAll('#roster-slots .roster-player-card .point-value').forEach(e => { currentCost += parseInt(e.textContent || '0') || 0; });
            if (currentCost + COST > BUDGET) {
                addCardBtn.style.borderColor = '#ff4444';
                addCardBtn.style.color = '#ff4444';
                setTimeout(() => { addCardBtn.style.borderColor = '#00ff88'; addCardBtn.style.color = '#00ff88'; }, 500);
                return;
            }
        }
        slotsContainer.insertBefore(createCardElement(), addCardBtn);
        const cards = slotsContainer.querySelectorAll('.roster-player-card');
        const newCard = cards[cards.length - 1];
        initRosterCard(newCard);
        newCard._randomizePlayer();
    }

    addCardBtn.addEventListener('click', addRosterCard);

    // ── Card DOM factory ──────────────────────────────────────────────────────────
    function createCardElement() {
        const tmp = document.createElement('div');
        tmp.innerHTML = cardPrototype.trim();
        return tmp.firstElementChild;
    }

    // ── Core card initializer — call once per card element ────────────────────────
    function initRosterCard(card) {
        const cardId = 'c' + (++_cardIdCounter);
        card.dataset.cardId = cardId;

        // × remove button
        const removeBtn = document.createElement('button');
        removeBtn.textContent = '×';
        removeBtn.title = 'Remove fighter';
        removeBtn.style.cssText = 'position:absolute; top:3px; right:5px; background:none; border:none; color:#666; font-size:16px; line-height:1; cursor:pointer; padding:0; z-index:5;';
        removeBtn.addEventListener('mouseenter', () => { removeBtn.style.color = '#ff4444'; });
        removeBtn.addEventListener('mouseleave', () => { removeBtn.style.color = '#666'; });
        removeBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            if (document.querySelectorAll('#roster-slots .roster-player-card').length <= 1) return;
            // Return equipped items to the shop before removing
            const itemCells = document.querySelectorAll('#items-container .item-cell');
            const _removeIconToId = {};
            for (const [id, def] of Object.entries(ITEM_DEFS)) _removeIconToId[def.icon] = id;
            card.querySelectorAll('.inventory-slot').forEach(slot => {
                const icon = slot.querySelector('.slot-content')?.textContent;
                const name = slot.querySelector('.item-name')?.textContent;
                if (icon && name) {
                    // Return to runState inventory
                    const itemId = _removeIconToId[icon];
                    if (itemId && window.runState?.isRunActive) window.runState.addItem(itemId);
                    for (const cell of itemCells) {
                        if (!cell.querySelector('.item-icon').textContent) {
                            cell.querySelector('.item-icon').textContent = icon;
                            cell.querySelector('.item-name').textContent = name;
                            break;
                        }
                    }
                }
            });
            card.remove();
            // Refund the fighter cost to runState
            if (window.runState?.isRunActive) {
                window.runState.addPoints(3);
                window.updateLeftPtsDisplay?.();
            }
            _refreshPtsDisplay();
        });
        card.appendChild(removeBtn);

        // ── Photo-frame drag (places fighter on board) ──────────────────────────
        const dragArea = card.querySelector('.photo-frame');
        dragArea.setAttribute('draggable', 'true');
        dragArea.addEventListener('dragstart', function(e) {
            const nameLabel = card.querySelector('.name-label');
            const statBars  = card.querySelectorAll('.stat-bar');
            const invSlots  = card.querySelectorAll('.inventory-slot');
            const cnv       = dragArea.querySelector('canvas');
            // Bar order: [0]=HP, [1]=MSPD, [2]=ASPD, [3]=INT, [4]=ACC
            const hp          = statBars[0] ? parseInt(statBars[0].dataset.value || '5') : 5;
            const moveSpeed   = statBars[1] ? parseInt(statBars[1].dataset.value || '5') : 5;
            const attackSpeed = statBars[2] ? parseInt(statBars[2].dataset.value || '5') : 5;
            const intelligence = statBars[3] ? parseInt(statBars[3].dataset.value || '5') : 5;
            const accuracy    = statBars[4] ? parseInt(statBars[4].dataset.value || '5') : 5;
            const items = [];
            invSlots.forEach(slot => {
                const ic = slot.querySelector('.slot-content');
                const nm = slot.querySelector('.item-name');
                if (ic && ic.textContent) items.push({ icon: ic.textContent, name: nm ? nm.textContent : '' });
            });
            const liveIdx = Array.from(document.querySelectorAll('#roster-slots .roster-player-card')).indexOf(card);
            const playerData = { name: nameLabel ? nameLabel.textContent : 'Player', hp, moveSpeed, attackSpeed, intelligence, accuracy, items, faceData: card.faceData };
            e.dataTransfer.setData('text/plain', JSON.stringify({ playerIndex: liveIdx, playerData }));
            if (window.game?.scene?.getScene('BattleScene')) {
                const bs = window.game.scene.getScene('BattleScene');
                if (bs.placementManager) bs.placementManager.startDragFromRoster(liveIdx, playerData);
            }
            // Drag image
            const dragImg = document.createElement('div');
            dragImg.style.cssText = 'position:absolute; left:-9999px; top:0; display:flex; flex-direction:column; align-items:center; justify-content:center; width:64px; height:80px; background:transparent;';
            if (cnv) {
                const img = document.createElement('img');
                img.src = cnv.toDataURL(); img.style.cssText = 'width:56px; height:56px; opacity:0.6; border-radius:4px;';
                dragImg.appendChild(img);
            }
            if (nameLabel) {
                const nd = document.createElement('div');
                nd.textContent = nameLabel.textContent;
                nd.style.cssText = 'font-size:11px; font-weight:600; color:#fff; margin-top:2px; opacity:0.7; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%;';
                dragImg.appendChild(nd);
            }
            document.body.appendChild(dragImg);
            e.dataTransfer.setDragImage(dragImg, 32, 40);
            setTimeout(() => { document.body.removeChild(dragImg); }, 0);
        });

        const canvas       = card.querySelector('.roster-canvas');
        const diceBtn      = card.querySelector('.dice-btn');
        const statSegments = card.querySelectorAll('.stat-bar');
        const statHp       = card.querySelector('.stat-hp');
        const statDmg      = card.querySelector('.stat-dmg');
        const statSpd      = card.querySelector('.stat-spd');
        const statRng      = card.querySelector('.stat-rng');
        const inventorySlots = card.querySelectorAll('.inventory-slot');

        // ── Helpers shared by drop handler ──────────────────────────────────────
        const flashReject = (slot) => {
            slot.style.borderColor = '#ff4444';
            slot.style.background  = 'rgba(255,40,40,0.25)';
            setTimeout(() => { slot.style.borderColor = '#666666'; slot.style.background = 'rgba(10,24,51,0.7)'; }, 500);
        };
        const restoreSource = (data) => {
            if (data.fromContainer) {
                const grid = document.querySelectorAll('#items-container .item-cell')[data.fromCell];
                if (grid) { grid.querySelector('.item-icon').textContent = data.icon; grid.querySelector('.item-name').textContent = data.name; }
            } else {
                const fc = document.querySelector(`#roster-slots .roster-player-card[data-card-id="${data.fromCardId}"]`);
                if (fc) {
                    const fs = fc.querySelectorAll('.inventory-slot')[data.fromSlot];
                    if (fs) { fs.querySelector('.slot-content').textContent = data.icon; fs.querySelector('.item-name').textContent = data.name; }
                }
            }
            if (typeof card.updateStats === 'function') card.updateStats();
        };

        // ── Inventory slot drag & drop ──────────────────────────────────────────
        inventorySlots.forEach((slot, slotIdx) => {
            slot.setAttribute('draggable', 'true');
            slot.addEventListener('dragstart', function(e) {
                const icon = slot.querySelector('.slot-content').textContent;
                const name = slot.querySelector('.item-name').textContent;
                if (!icon) { e.preventDefault(); return; }
                e.dataTransfer.setData('text/plain', JSON.stringify({ icon, name, fromCardId: cardId, fromSlot: slotIdx }));
                const di = document.createElement('div');
                di.style.cssText = 'width:32px; height:32px; background:rgba(10,24,51,0.7); border:2px solid #666; border-radius:4px; display:flex; align-items:center; justify-content:center; font-size:2em; color:#7cf3ff;';
                di.innerHTML = icon;
                document.body.appendChild(di);
                e.dataTransfer.setDragImage(di, 16, 16);
                setTimeout(() => { document.body.removeChild(di); }, 0);
                setTimeout(() => { slot.classList.add('dragging'); }, 0);
                slot.querySelector('.slot-content').textContent = '';
                slot.querySelector('.item-name').textContent = '';
                if (typeof card.updateStats === 'function') card.updateStats();
                // Track drag so dragend can restore if drop lands nowhere valid
                window._autobatItemDrag = { type: 'slot', slotEl: slot, icon, name, consumed: false };
            });
            slot.addEventListener('dragend', function() {
                slot.classList.remove('dragging');
                const drag = window._autobatItemDrag;
                if (drag && drag.type === 'slot' && drag.slotEl === slot && !drag.consumed) {
                    // Drop was not received — restore the item to this slot
                    slot.querySelector('.slot-content').textContent = drag.icon;
                    slot.querySelector('.item-name').textContent = drag.name;
                    if (typeof card.updateStats === 'function') card.updateStats();
                }
                if (drag && drag.slotEl === slot) window._autobatItemDrag = null;
            });
            slot.addEventListener('mouseenter', (e) => { const ic = slot.querySelector('.slot-content').textContent.trim(); if (ic) _showItemTooltip(e, ic); });
            slot.addEventListener('mousemove',  (e) => _positionItemTooltip(e));
            slot.addEventListener('mouseleave', ()  => _hideItemTooltip());
            slot.addEventListener('dragover',  (e) => { e.preventDefault(); slot.classList.add('drag-over'); });
            slot.addEventListener('dragleave', ()  => slot.classList.remove('drag-over'));
            slot.addEventListener('drop', function(e) {
                e.preventDefault();
                slot.classList.remove('drag-over');
                const data = JSON.parse(e.dataTransfer.getData('text/plain'));
                if (!data.icon) return;

                const ICON_TO_ID = {};
                for (const [id, def] of Object.entries(ITEM_DEFS)) ICON_TO_ID[def.icon] = id;

                const incomingId  = ICON_TO_ID[data.icon];
                const incomingDef = incomingId ? ITEM_DEFS[incomingId] : null;

                // Conflict check
                const otherEquipped = [];
                inventorySlots.forEach((s, si) => {
                    if (si === slotIdx) return;
                    const ic = s.querySelector('.slot-content').textContent.trim();
                    if (ic && ICON_TO_ID[ic]) otherEquipped.push(ICON_TO_ID[ic]);
                });
                const conflicts = incomingDef ? (incomingDef.conflictsWith || []) : [];
                const blocked   = conflicts.some(cid => otherEquipped.includes(cid)) ||
                                  otherEquipped.some(eid => (ITEM_DEFS[eid]?.conflictsWith || []).includes(incomingId)) ||
                                  (incomingId && otherEquipped.includes(incomingId)); // block duplicate of same item
                if (blocked) { flashReject(slot); restoreSource(data); return; }

                // Budget check — skip in roguelike mode: items in the container are
                // pre-owned inventory drops and equip for free; only adding fighters costs pts.
                if (!window.runState?.isRunActive) {
                    const BUDGET = window.ENEMY_BUDGET || 13;
                    let projectedCost = 0;
                    document.querySelectorAll('#roster-slots .roster-player-card').forEach(otherCard => {
                        let cc = 3;
                        otherCard.querySelectorAll('.inventory-slot').forEach((s, si) => {
                            const isTarget = (otherCard === card && si === slotIdx);
                            const ic = isTarget ? data.icon : s.querySelector('.slot-content').textContent.trim();
                            if (ic && ICON_TO_ID[ic]) { const def = ITEM_DEFS[ICON_TO_ID[ic]]; if (def) cc += def.cost; }
                        });
                        projectedCost += cc;
                    });
                    if (projectedCost > BUDGET) { flashReject(slot); restoreSource(data); return; }
                }

                // Evict current occupant back to shop
                const prevIcon = slot.querySelector('.slot-content').textContent;
                const prevName = slot.querySelector('.item-name').textContent;
                if (prevIcon && prevName) {
                    // Return to runState inventory so refreshItemsContainer shows it again
                    const prevId = ICON_TO_ID[prevIcon];
                    if (prevId && window.runState?.isRunActive) window.runState.addItem(prevId);
                    for (const cell of document.querySelectorAll('#items-container .item-cell')) {
                        if (!cell.querySelector('.item-icon').textContent) {
                            cell.querySelector('.item-icon').textContent = prevIcon;
                            cell.querySelector('.item-name').textContent = prevName;
                            break;
                        }
                    }
                }
                // Clear source slot
                if (data.fromContainer) {
                    const grid = document.querySelectorAll('#items-container .item-cell')[data.fromCell];
                    if (grid) { grid.querySelector('.item-icon').textContent = ''; grid.querySelector('.item-name').textContent = ''; }
                    // Consume from runState (item is now equipped on a fighter)
                    if (incomingId && window.runState?.isRunActive) window.runState.consumeItem(incomingId);
                    // Mark the drag as consumed so dragend won't restore the inventory cell
                    if (window._autobatItemDrag) window._autobatItemDrag.consumed = true;
                } else {
                    const fc = document.querySelector(`#roster-slots .roster-player-card[data-card-id="${data.fromCardId}"]`);
                    if (fc) {
                        const fs = fc.querySelectorAll('.inventory-slot')[data.fromSlot];
                        if (fs) { fs.querySelector('.slot-content').textContent = ''; fs.querySelector('.item-name').textContent = ''; }
                    }
                    // Mark the drag as consumed so the source slot's dragend won't restore it
                    if (window._autobatItemDrag) window._autobatItemDrag.consumed = true;
                }
                slot.querySelector('.slot-content').textContent = data.icon;
                slot.querySelector('.item-name').textContent    = data.name;
                if (typeof card.updateStats === 'function') card.updateStats();
            });
        });

        // ── updateStats ─────────────────────────────────────────────────────────
        card.updateStats = function() {
            if (typeof card.updateBoardColor === 'function') card.updateBoardColor();
            const ICON_TO_ID = {};
            for (const [id, def] of Object.entries(ITEM_DEFS)) ICON_TO_ID[def.icon] = id;
            const equippedIds = [];
            inventorySlots.forEach(slot => {
                const icon = slot.querySelector('.slot-content').textContent.trim();
                if (icon && ICON_TO_ID[icon]) equippedIds.push(ICON_TO_ID[icon]);
            });
            let dmgBonus = 0, rngBonus = 0, replacesMelee = false;
            const abilityTags = [];
            let pointCost = 3;
            // Per-bar item bonuses: [HP, MSPD, ASPD, INT, ACC]
            const barBonuses = [0, 0, 0, 0, 0];
            equippedIds.forEach(id => {
                const def = ITEM_DEFS[id]; if (!def) return;
                pointCost += def.cost;
                if (def.replacesMelee) replacesMelee = true;
                if (def.statBonuses?.dmg) dmgBonus += def.statBonuses.dmg;
                if (def.statBonuses?.rng) rngBonus += def.statBonuses.rng;
                if (def.abilities?.length) abilityTags.push(...def.abilities);
                if (def.statBonuses?.hp)  barBonuses[0] += def.statBonuses.hp;
                if (def.statBonuses?.spd) barBonuses[1] += def.statBonuses.spd;
                if (def.statBonuses?.atk) barBonuses[2] += def.statBonuses.atk;
            });
            // Bar order: [0]=HP, [1]=MSPD, [2]=ASPD, [3]=INT
            // Read from dataset.base (canonical baseline without items); fall back to dataset.value for legacy cards
            const hp   = parseInt(statSegments[0]?.dataset.base || statSegments[0]?.dataset.value || '5', 10);
            const spd  = parseInt(statSegments[1]?.dataset.base || statSegments[1]?.dataset.value || '5', 10);
            const aspd = parseInt(statSegments[2]?.dataset.base || statSegments[2]?.dataset.value || '5', 10);
            const int  = parseInt(statSegments[3]?.dataset.base || statSegments[3]?.dataset.value || '5', 10);
            const acc  = parseInt(statSegments[4]?.dataset.base || statSegments[4]?.dataset.value || '5', 10);
            // Write total (base + bonuses) to dataset.value — what BattleScene reads at battle time
            if (statSegments[0]) statSegments[0].dataset.value = hp   + barBonuses[0];
            if (statSegments[1]) statSegments[1].dataset.value = spd  + barBonuses[1];
            if (statSegments[2]) statSegments[2].dataset.value = aspd + barBonuses[2];
            if (statSegments[3]) statSegments[3].dataset.value = int  + barBonuses[3];
            if (statSegments[4]) statSegments[4].dataset.value = acc  + barBonuses[4];
            // Show INT behavior hint as a tooltip on the INT stat row
            const _intRow = statSegments[3]?.parentElement;
            if (_intRow) _intRow.title = int >= 9
                ? `INT ${int} — elite: gang-up, flanks, threat-aware`
                : int >= 7 ? `INT ${int} — smart: focuses fire, avoids danger`
                : `INT ${int} — standard targeting`;
            const pointLabel = card.querySelector('.point-label .point-value');
            if (pointLabel) pointLabel.textContent = pointCost;
            _refreshPtsDisplay();
            const abilitiesLine = card.querySelector('.abilities-line');
            if (abilitiesLine) abilitiesLine.textContent = abilityTags.join(' · ');
            const statDefs = [{ base: hp, bonus: barBonuses[0] }, { base: spd, bonus: barBonuses[1] }, { base: aspd, bonus: barBonuses[2] }, { base: int, bonus: barBonuses[3] }, { base: acc, bonus: barBonuses[4] }];
            statSegments.forEach((bar, i) => {
                const { base, bonus } = statDefs[i] || { base: 5, bonus: 0 };
                const isInt  = (i === 3);
                const isAspd = (i === 2);
                const isAcc  = (i === 4);
                bar.querySelectorAll('.stat-segment').forEach((seg, j) => {
                    seg.style.border     = '1px solid #666666';
                    seg.style.boxSizing  = 'border-box';
                    if (isAcc) {
                        seg.style.background = j < base + bonus ? 'rgba(168,255,120,0.75)' : 'rgba(10,24,51,0.7)';
                    } else if (isInt) {
                        seg.style.background = j < base + bonus ? '#ffe066' : 'rgba(10, 24, 51, 0.7)';
                    } else if (isAspd) {
                        seg.style.background = j < base ? 'rgba(0, 180, 255, 0.75)' : (j < base + bonus ? '#ffe066' : 'rgba(10, 24, 51, 0.7)');
                    } else if (j < base)         seg.style.background = 'rgba(255, 40, 40, 0.65)';
                    else if (j < base + bonus) seg.style.background = '#ffe066';
                    else                       seg.style.background = 'rgba(10, 24, 51, 0.7)';
                });
            });
            // Redraw board so placed fighters reflect item changes
            window.game?.scene?.getScene('BattleScene')?.drawPlacedPlayers?.();
        };

        // ── randomizePlayer ─────────────────────────────────────────────────────
        function randomizePlayer() {
            card.style.background = 'rgba(10,14,18,0.92)';
            card.updateBoardColor = function(tileColor, hpRatio) {
                if (!tileColor) { card.style.background = 'rgba(10,14,18,0.92)'; return; }
                const alpha = 0.92 * (0.5 + 0.5 * hpRatio);
                const color = tileColor.replace(/rgba?\(([^)]+)\)/, (m, c) => {
                    const parts = c.split(',').map(x => x.trim());
                    if (parts.length === 3) parts.push(alpha); else parts[3] = alpha;
                    return `rgba(${parts.join(',')})`;
                });
                card.style.background = color;
            };
            if (card.querySelector('.name-label')) card.querySelector('.name-label').textContent = generateAgentName();
            // Return items to pool
            const itemCells = document.querySelectorAll('#items-container .item-cell');
            inventorySlots.forEach(slot => {
                const iconSpan = slot.querySelector('.slot-content');
                const nameSpan = slot.querySelector('.item-name');
                const icon = iconSpan ? iconSpan.textContent : '';
                const name = nameSpan ? nameSpan.textContent : '';
                if (icon && name) {
                    for (const cell of itemCells) {
                        if (!cell.querySelector('.item-icon').textContent) {
                            cell.querySelector('.item-icon').textContent = icon;
                            cell.querySelector('.item-name').textContent = name;
                            break;
                        }
                    }
                }
                if (iconSpan) iconSpan.textContent = '';
                if (nameSpan) nameSpan.textContent = '';
            });
            // HP + moveSpeed + attackSpeed + intelligence + accuracy = 33, each minimum 5.
            // Four random cut-points split 8 extra points among the five stats.
            const _extra = 8; // 33 - 5*5
            const _r     = [Math.floor(Math.random() * (_extra + 1)),
                            Math.floor(Math.random() * (_extra + 1)),
                            Math.floor(Math.random() * (_extra + 1)),
                            Math.floor(Math.random() * (_extra + 1))].sort((a, b) => a - b);
            let hp   = 5 + _r[0];
            let spd  = 5 + (_r[1] - _r[0]);
            let aspd = 5 + (_r[2] - _r[1]);
            let int  = 5 + (_r[3] - _r[2]);
            let acc  = 5 + (_extra - _r[3]);
            let hasKnuckles = false, hasGun = false;
            inventorySlots.forEach(slot => {
                const icon = slot.querySelector('.slot-content').textContent;
                if (icon === '👊') hasKnuckles = true;
                if (icon === '🔫') hasGun = true;
            });
            let pointCost = 3;
            if (hasKnuckles) pointCost += 2;
            if (hasGun) pointCost += 3;
            const dmg = hasKnuckles ? 2 : 1;
            const rng = hasGun ? 3 : 1;
            if (statHp)  statHp.textContent  = hp * 10;
            if (statSpd) statSpd.textContent = spd;
            // Bar order: [0]=HP, [1]=MSPD, [2]=ASPD, [3]=INT
            if (statSegments[0]) { statSegments[0].dataset.value = hp;   statSegments[0].dataset.base = hp;   }
            if (statSegments[1]) { statSegments[1].dataset.value = spd;  statSegments[1].dataset.base = spd;  }
            if (statSegments[2]) { statSegments[2].dataset.value = aspd; statSegments[2].dataset.base = aspd; }
            if (statSegments[3]) { statSegments[3].dataset.value = int;  statSegments[3].dataset.base = int;  }
            if (statSegments[4]) { statSegments[4].dataset.value = acc;  statSegments[4].dataset.base = acc;  }
            // Show INT behavior hint as a tooltip on the INT stat row
            const _intRowR = statSegments[3]?.parentElement;
            if (_intRowR) _intRowR.title = int >= 9
                ? `INT ${int} — elite: gang-up, flanks, threat-aware`
                : int >= 7 ? `INT ${int} — smart: focuses fire, avoids danger`
                : `INT ${int} — standard targeting`;
            const pointLabel = card.querySelector('.point-label .point-value');
            if (pointLabel) pointLabel.textContent = pointCost;
            _refreshPtsDisplay();
            statSegments.forEach((bar, i) => {
                const segments  = bar.querySelectorAll('.stat-segment');
                const statType  = ['HP', 'MSPD', 'ASPD', 'INT', 'ACC'][i];
                const base      = [hp, spd, aspd, int, acc][i] ?? 5;
                segments.forEach((seg, j) => {
                    seg.style.border    = '1px solid #666666';
                    seg.style.boxSizing = 'border-box';
                    if (statType === 'HP' || statType === 'MSPD') {
                        seg.style.background = j < base ? 'rgba(255, 40, 40, 0.65)' : 'rgba(10, 24, 51, 0.7)';
                    } else if (statType === 'ASPD') {
                        seg.style.background = j < base ? 'rgba(0, 180, 255, 0.75)' : 'rgba(10, 24, 51, 0.7)';
                    } else if (statType === 'INT') {
                        seg.style.background = j < base ? '#ffe066' : 'rgba(10, 24, 51, 0.7)';
                    } else if (statType === 'ACC') {
                        seg.style.background = j < base ? 'rgba(168,255,120,0.75)' : 'rgba(10, 24, 51, 0.7)';
                    }
                });
            });
            try {
                const result = generateFaceCanvas();
                if (result?.canvas) {
                    const faceCanvas = result.canvas;
                    const ctx = canvas.getContext('2d');
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                    ctx.imageSmoothingEnabled = false;
                    ctx.save();
                    const drawW = canvas.width;
                    ctx.drawImage(faceCanvas, 0, 0, faceCanvas.width, faceCanvas.height, (canvas.width - drawW) / 2, 0, drawW, drawW);
                    card.faceData = canvas.toDataURL();
                    ctx.restore();
                }
            } catch (faceErr) { console.error('[RosterFace] Error drawing face:', faceErr); }
        }

        diceBtn.addEventListener('click', function(e) { e.stopPropagation(); randomizePlayer(); });
        card._randomizePlayer = randomizePlayer;
    }

    // ── Start with an empty roster — player buys fighters with their starting points ──
    slotsContainer.appendChild(addCardBtn);

    // ── generateRosterFaces: refresh all cards ────────────────────────────────────
    const generateRosterFaces = () => {
        document.querySelectorAll('#roster-slots .roster-player-card').forEach(card => {
            if (typeof card._randomizePlayer === 'function') card._randomizePlayer();
        });
    };
    window.regenerateRosterFaces = generateRosterFaces;

    // ── addFighterCardToRoster: create a full styled roster card from a Fighter instance ──
    window.addFighterCardToRoster = function(fighter) {
        // Append a new card — do not remove existing ones

        const card = createCardElement();
        slotsContainer.insertBefore(card, addCardBtn);
        initRosterCard(card);

        // Name
        const nameEl = card.querySelector('.name-label');
        if (nameEl) nameEl.textContent = fighter.name;

        // Stat values — bar order: [0]=HP [1]=MSPD [2]=ASPD [3]=INT [4]=ACC
        const statBars = card.querySelectorAll('.stat-bar');
        const statVals = [
            fighter.stats.hp,
            fighter.stats.moveSpeed,
            fighter.stats.attackSpeed,
            fighter.stats.intelligence,
            fighter.stats.accuracy ?? 5,
        ];
        statBars.forEach((bar, i) => {
            if (statVals[i] !== undefined) { bar.dataset.value = statVals[i]; bar.dataset.base = statVals[i]; }
        });

        // Draw the fighter's pixel face onto the roster canvas
        const canvas = card.querySelector('.roster-canvas');
        if (canvas && fighter.faceCanvas) {
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(fighter.faceCanvas, 0, 0, fighter.faceCanvas.width, fighter.faceCanvas.height, 0, 0, canvas.width, canvas.height);
            card.faceData = canvas.toDataURL();
        }

        // Fill any pre-equipped items into the inventory slots
        const invSlots = card.querySelectorAll('.inventory-slot');
        (fighter.items || []).forEach((itemId, i) => {
            if (i >= invSlots.length) return;
            const def = ITEM_DEFS[itemId];
            if (!def) return;
            const ic = invSlots[i].querySelector('.slot-content');
            const nm = invSlots[i].querySelector('.item-name');
            if (ic) ic.textContent = def.icon;
            if (nm) nm.textContent = def.name;
        });

        // Render stat bar segment colors
        if (typeof card.updateStats === 'function') card.updateStats();

        // Ensure the roster panel is visible
        slotsContainer.style.display = 'flex';
    };

    // ── buildRosterCardElement: build a full roster card from a Fighter, don't append anywhere ──
    window.buildRosterCardElement = function(fighter) {
        const card = createCardElement();
        initRosterCard(card);

        // Hide interactive controls not relevant outside the roster
        const rmBtn = card.querySelector('button[title="Remove fighter"]');
        if (rmBtn) rmBtn.style.display = 'none';
        const diceBtn = card.querySelector('.dice-btn');
        if (diceBtn) diceBtn.style.display = 'none';

        // Name
        const nameEl = card.querySelector('.name-label');
        if (nameEl) nameEl.textContent = fighter.name;

        // Stat bars: [0]=HP [1]=MSPD [2]=ASPD [3]=INT [4]=ACC
        const statBars = card.querySelectorAll('.stat-bar');
        const statVals = [
            fighter.stats.hp,
            fighter.stats.moveSpeed,
            fighter.stats.attackSpeed,
            fighter.stats.intelligence,
            fighter.stats.accuracy ?? 5,
        ];
        statBars.forEach((bar, i) => { if (statVals[i] !== undefined) { bar.dataset.value = statVals[i]; bar.dataset.base = statVals[i]; } });

        // Face
        const canvas = card.querySelector('.roster-canvas');
        if (canvas && fighter.faceCanvas) {
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(fighter.faceCanvas, 0, 0, fighter.faceCanvas.width, fighter.faceCanvas.height, 0, 0, canvas.width, canvas.height);
            card.faceData = canvas.toDataURL();
        }

        // Pre-equipped items
        const invSlots = card.querySelectorAll('.inventory-slot');
        (fighter.items || []).forEach((itemId, i) => {
            if (i >= invSlots.length) return;
            const def = ITEM_DEFS[itemId];
            if (!def) return;
            const ic = invSlots[i].querySelector('.slot-content');
            const nm = invSlots[i].querySelector('.item-name');
            if (ic) ic.textContent = def.icon;
            if (nm) nm.textContent = def.name;
        });

        if (typeof card.updateStats === 'function') card.updateStats();
        return card;
    };

    generateRosterFaces();
    console.log('[ModalTemplates] Roster Manager UI injected');
}

/**
 * Initialize all UI templates
 */
export function initializeUITemplates() {
    injectRosterManagerUI();
}
