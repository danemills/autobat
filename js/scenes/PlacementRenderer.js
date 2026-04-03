// PlacementRenderer.js
// Contains placement and drag logic for BattleScene

import { toIsometric } from '../utils/geometry.js';
import { CELL_SIZE_SCALE, FIGHTER_FACE_SIZE_MULTIPLIER, HAND_RADIUS_MULTIPLIER, HAND_OFFSET_MULTIPLIER, HAND_Y_OFFSET_MULTIPLIER, COLORS } from '../config/gameConfig.js';
import { ITEM_DEFS } from '../config/itemDatabase.js';

/**
 * Create a container for a placed player
 */
function createPlayerContainer(scene, playerIndex, x, y, data) {
    const gridOriginX = scene._lastGridOriginX || 0;
    const gridOriginY = scene._lastGridOriginY || 0;
    const faceSize = scene.cellSize * FIGHTER_FACE_SIZE_MULTIPLIER * CELL_SIZE_SCALE;
    const handXOffset = scene.cellSize * HAND_OFFSET_MULTIPLIER * CELL_SIZE_SCALE;
    const handYOffset = scene.cellSize * HAND_Y_OFFSET_MULTIPLIER * CELL_SIZE_SCALE;
    const handRadius = scene.cellSize * HAND_RADIUS_MULTIPLIER * CELL_SIZE_SCALE;
    const tileW = scene.cellSize * CELL_SIZE_SCALE;
    const tileH = (scene.cellSize / 2) * CELL_SIZE_SCALE;

    const iso = toIsometric(x, y);
    const worldX = gridOriginX + iso.x * CELL_SIZE_SCALE;
    const worldY = gridOriginY + iso.y * CELL_SIZE_SCALE;

    // Place container at the tile's VISUAL CENTER (tileH/2 below the top-vertex).
    // This aligns Phaser's hit-test origin with the center of the visible diamond,
    // so a simple centered rectangle exactly covers the clickable area.
    const centerX = worldX;
    const centerY = worldY + tileH / 2;

    const container = scene.add.container(centerX, centerY);
    // Hit area: rectangle covering tile diamond + face above it, centered on visual center.
    // Diamond is ±tileW/2 wide and ±tileH/2 tall around centerY.
    // Face extends faceSize/2 above the tile top-vertex, i.e. above local y = -tileH/2.
    container.setSize(tileW, tileH + faceSize);
    container.setInteractive();
    scene.input.setDraggable(container, true);
    container.setDepth(10000 + worldY);

    container.on('pointerdown', () => console.log('[PlacementRenderer] Container pointerdown', playerIndex));
    container.on('pointerup', () => console.log('[PlacementRenderer] Container pointerup', playerIndex));
    container.playerIndex = playerIndex;

    // All child visuals are positioned relative to the visual center (container origin).
    // Tile top-vertex is at local y = -tileH/2.

    // Underlay (blue tile) — diamond centered at (0,0) in local space
    // Always use PLAYER_ZONE color for player tile underlay (dark blue)
    const underlay = scene.add.graphics();
    underlay.fillStyle(COLORS.PLAYER_ZONE, 0.7);
    underlay.lineStyle(2, 0x222222, 0.7);
    underlay.beginPath();
    underlay.moveTo(0, -tileH / 2);        // top vertex
    underlay.lineTo(tileW / 2, 0);          // right vertex
    underlay.lineTo(0, tileH / 2);          // bottom vertex
    underlay.lineTo(-tileW / 2, 0);         // left vertex
    underlay.closePath();
    underlay.fillPath();
    underlay.strokePath();
    container.add(underlay);

    // Face — centered at tile top-vertex, i.e. local y = -tileH/2
    // With origin(0.5, 1.0): bottom of face at sprite.y, so center at sprite.y - faceSize/2.
    // We want center at -tileH/2, so sprite.y = -tileH/2 + faceSize/2.
    const faceLocalY = -tileH / 2 + faceSize / 2;
    // Use the same key format as drawFighters() so the texture is reused on battle start (no flash)
    const faceKey = `face_p${playerIndex}`;
    const addFaceSprite = (texKey) => {
        scene.textures.get(texKey).setFilter(Phaser.Textures.FilterMode.NEAREST);
        const sprite = scene.add.image(0, faceLocalY, texKey);
        sprite.setDisplaySize(faceSize, faceSize);
        sprite.setOrigin(0.5, 1.0);
        container.add(sprite);
    };
    if (data.faceData) {
        if (scene.textures.exists(faceKey)) {
            addFaceSprite(faceKey);
        } else {
            const img = new window.Image();
            img.onload = () => {
                if (!scene.textures.exists(faceKey)) {
                    const canvasTexture = scene.textures.createCanvas(faceKey, img.width, img.height);
                    if (canvasTexture && canvasTexture.context) {
                        canvasTexture.context.drawImage(img, 0, 0);
                        canvasTexture.refresh();
                    }
                }
                addFaceSprite(faceKey);
            };
            img.src = data.faceData;
        }
    }

    // Hands — shift up by tileH/2 to keep same world position as before
    const handsLocalY = handYOffset - tileH / 2;
    const handsGraphics = scene.add.graphics();
    handsGraphics.fillStyle(COLORS.HAND_COLOR, 1);
    handsGraphics.lineStyle(1.5, 0x000000, 1);
    handsGraphics.fillCircle(-handXOffset, handsLocalY, handRadius);
    handsGraphics.strokeCircle(-handXOffset, handsLocalY, handRadius);
    handsGraphics.fillCircle(handXOffset, handsLocalY, handRadius);
    handsGraphics.strokeCircle(handXOffset, handsLocalY, handRadius);
    container.add(handsGraphics);

    // Items
    if (data.items && data.items.length > 0) {
        const hasGun = data.items.some(item =>
            (typeof item === 'string' && item === 'basicGun') ||
            (typeof item === 'object' && item.name && item.name.toLowerCase().includes('gun'))
        );
        const hasKnuckles = data.items.some(item =>
            (typeof item === 'string' && item === 'brassKnuckles') ||
            (typeof item === 'object' && item.name && item.name.toLowerCase().includes('knuckle'))
        );
        if (hasGun) {
            const gunText = scene.add.text(-handXOffset, handsLocalY, '🔫', {
                fontSize: '16px', stroke: '#000000', strokeThickness: 2
            });
            gunText.setOrigin(0.5);
            container.add(gunText);
        }
        if (hasKnuckles) {
            const knuckleFontSize = Math.round(handRadius * 2.2);
            const leftKnuckle = scene.add.text(-handXOffset, handsLocalY, '👊', {
                fontSize: knuckleFontSize + 'px', stroke: '#000000', strokeThickness: 1.2
            });
            leftKnuckle.setOrigin(0.5);
            container.add(leftKnuckle);
            const rightKnuckle = scene.add.text(handXOffset, handsLocalY, '👊', {
                fontSize: knuckleFontSize + 'px', stroke: '#000000', strokeThickness: 1.2
            });
            rightKnuckle.setOrigin(0.5);
            container.add(rightKnuckle);
        }

        // Badge row: non-hand items shown as small icons above the face
        // Items can be either string IDs (from AI/Fighter) or {icon,name} objects (from roster drag)
        const handWeaponIcons = { '🔫': true, '👊': true };
        const handWeaponIds   = { basicGun: true, brassKnuckles: true };

        // Build a reverse icon→id map for object-format items
        const ICON_TO_ID = {};
        for (const [id, def] of Object.entries(ITEM_DEFS)) ICON_TO_ID[def.icon] = id;

        const badgeIcons = [];
        data.items.forEach(item => {
            if (typeof item === 'string') {
                if (handWeaponIds[item]) return;          // skip hand weapons
                const def = ITEM_DEFS[item];
                if (def) badgeIcons.push(def.icon);
            } else if (item && item.icon) {
                if (handWeaponIcons[item.icon]) return;   // skip hand weapons
                badgeIcons.push(item.icon);
            }
        });

        badgeIcons.forEach((icon, i) => {
            if (!icon) return;
            const bx = (i - (badgeIcons.length - 1) / 2) * 10;
            // faceLocalY is the face BOTTOM (origin 1.0), so top of face = faceLocalY - faceSize
            const badgeY = faceLocalY - faceSize - 4;
            const badge = scene.add.text(bx, badgeY, icon, {
                fontSize: '8px', stroke: '#000000', strokeThickness: 1
            });
            badge.setOrigin(0.5);
            container.add(badge);
        });
    }

    // Name text — below face
    // faceLocalY is the face BOTTOM (origin 1.0), so just add a small gap
    const nameLocalY = faceLocalY + 5;
    const nameText = scene.add.text(0, nameLocalY, data.name || '?', {
        fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
        fontSize: '7px', fontWeight: '300', color: '#ffffff',
        stroke: '', strokeThickness: 0, resolution: 4,
        padding: { left: 0, right: 0, top: 0, bottom: 0 }
    });
    nameText.setOrigin(0.5);
    container.add(nameText);

    // HP bar
    const barWidth = faceSize * 0.5;
    const barY = faceLocalY + 10;
    const barGraphics = scene.add.graphics();
    barGraphics.fillStyle(0x1a1a1a, 1);
    barGraphics.fillRect(-barWidth / 2, barY, barWidth, 1.5);
    barGraphics.fillStyle(0x00ff00, 1);
    barGraphics.fillRect(-barWidth / 2, barY, barWidth, 1.5);
    container.add(barGraphics);

        // Drag events for container
        let dragHighlight = null;
        container.on('dragstart', (pointer) => {
            console.log('[PhaserDrag] dragstart', playerIndex);
            scene._draggingPlayer = playerIndex;
            
            // Get current placement position (not the original x,y from creation)
            const currentPlacement = scene.placementManager.placedPlayers.get(playerIndex);
            scene._dragStart = currentPlacement ? { x: currentPlacement.x, y: currentPlacement.y } : { x, y };
            
            container.setAlpha(0.5); // Make original translucent
            // Boost depth to 20000 to be above all other containers during drag
            container.setDepth(20000);
            if (container.parentContainer) {
                container.parentContainer.bringToTop(container);
            }
        });
        container.on('drag', (pointer, dragX, dragY) => {
            // Container origin is at tile visual center. worldToGridCoords expects top-vertex Y,
            // so subtract tileH/2 from pointer.worldY before converting.
            const gridPos = scene.worldToGridCoords(pointer.worldX, pointer.worldY - tileH / 2);
            const iso = toIsometric(gridPos.x, gridPos.y);
            const px = gridOriginX + iso.x * CELL_SIZE_SCALE;
            const py = gridOriginY + iso.y * CELL_SIZE_SCALE;
            // Place container at visual center (tileH/2 below top-vertex)
            container.x = px;
            container.y = py + tileH / 2;
            // Green highlight diamond drawn from top-vertex
            if (dragHighlight) dragHighlight.destroy();
            dragHighlight = scene.add.graphics();
            dragHighlight.fillStyle(0x00ff00, 0.3);
            dragHighlight.lineStyle(2, 0x00ff00, 0.8);
            dragHighlight.beginPath();
            dragHighlight.moveTo(px, py);
            dragHighlight.lineTo(px + tileW / 2, py + tileH / 2);
            dragHighlight.lineTo(px, py + tileH);
            dragHighlight.lineTo(px - tileW / 2, py + tileH / 2);
            dragHighlight.closePath();
            dragHighlight.fillPath();
            dragHighlight.strokePath();
            dragHighlight.setDepth(9998);
        });
        container.on('dragend', (pointer) => {
            console.log('[PhaserDrag] dragend', playerIndex);
            // container.y is at visual center; top-vertex Y = container.y - tileH/2
            const gridPos = scene.worldToGridCoords(container.x, container.y - tileH / 2);

            const currentPlacement = scene.placementManager.placedPlayers.get(playerIndex);
            const origX = currentPlacement ? currentPlacement.x : x;
            const origY = currentPlacement ? currentPlacement.y : y;

            console.log(`[PhaserDrag] Drop at grid(${gridPos.x}, ${gridPos.y}), original was (${origX}, ${origY})`);

            if (gridPos.x !== origX || gridPos.y !== origY) {
                if (scene.placementManager.isValidPlacement(gridPos.x, gridPos.y, playerIndex)) {
                    scene.placementManager.repositionPlayer(playerIndex, gridPos.x, gridPos.y);
                    container.setDepth(10000 + container.y - tileH / 2);
                    console.log(`[BattleScene] Drag-repositioned player ${playerIndex} to (${gridPos.x}, ${gridPos.y})`);
                } else {
                    const snapIso = toIsometric(origX, origY);
                    const snapX = gridOriginX + snapIso.x * CELL_SIZE_SCALE;
                    const snapY = gridOriginY + snapIso.y * CELL_SIZE_SCALE;
                    console.log(`[PhaserDrag] Invalid drop, snapping back to (${origX}, ${origY})`);
                    container.x = snapX;
                    container.y = snapY + tileH / 2;
                    container.setDepth(10000 + snapY);
                }
            } else {
                console.log('[PhaserDrag] Dropped at same position, no change needed');
                container.setDepth(10000 + container.y - tileH / 2);
            }
            container.setAlpha(1);
            if (dragHighlight) dragHighlight.destroy();
            scene._draggingPlayer = undefined;
            scene._dragStart = undefined;
        });

    return container;
}

/**
 * Add a single placed player container without destroying existing ones
 */
export function addPlacedPlayerContainer(scene, playerIndex, x, y, data) {
    if (!scene.placementSprites) {
        scene.placementSprites = [];
    }
    const container = createPlayerContainer(scene, playerIndex, x, y, data);
    scene.placementSprites.push(container);
    console.log(`[PlacementRenderer] Added container for player ${playerIndex} at (${x}, ${y})`);
}

/**
 * Redraw all placed players (destroys and recreates all containers)
 */
export function drawPlacedPlayers(scene) {
    // Clear any existing placement sprites
    if (scene.placementSprites) {
        scene.placementSprites.forEach(sprite => sprite.destroy());
    }
    scene.placementSprites = [];
    if (!scene.placementManager) return;
    const placements = scene.placementManager.getAllPlacements();

    placements.forEach(placement => {
        const { x, y, data, playerIndex } = placement;
        // Always read items from the live DOM card so the board reflects current equipment
        const rosterCards = document.querySelectorAll('#roster-slots .roster-player-card');
        const liveCard = rosterCards[playerIndex];
        if (liveCard) {
            data.items = [];
            liveCard.querySelectorAll('.inventory-slot').forEach(slot => {
                const icon = slot.querySelector('.slot-content')?.textContent?.trim();
                const name = slot.querySelector('.item-name')?.textContent?.trim() || '';
                if (icon) data.items.push({ icon, name });
            });
        }
        const container = createPlayerContainer(scene, playerIndex, x, y, data);
        scene.placementSprites.push(container);
    });
    
    console.log(`[BattleScene] Drew ${placements.length} placed players`);
}

export function setupDragAndDrop(scene) {
    const canvas = scene.game.canvas;
    let htmlDragPreview = null;
    let htmlDragHighlight = null;
    let htmlDragPlayerData = null;

    canvas.addEventListener('dragover', (e) => {
        e.preventDefault();
        htmlDragPreview = e.target;
        htmlDragHighlight = e.target;
        htmlDragPlayerData = e.target;
    });

    canvas.addEventListener('dragleave', (e) => {
        e.preventDefault();
        htmlDragPreview = null;
        htmlDragHighlight = null;
        htmlDragPlayerData = null;
    });

    canvas.addEventListener('drop', (e) => {
        e.preventDefault();
        htmlDragPreview = null;
        htmlDragHighlight = null;
        htmlDragPlayerData = null;
    });

    return { htmlDragPreview, htmlDragHighlight, htmlDragPlayerData };
}
