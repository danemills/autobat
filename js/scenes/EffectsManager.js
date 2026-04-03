/**
 * Effects Manager
 * Handles visual effects for attacks, damage, and other battle animations
 */

import { toIsometric } from '../utils/geometry.js';
import { CELL_SIZE_SCALE, COLORS } from '../config/gameConfig.js';

export default class EffectsManager {
    constructor(scene) {
        this.scene = scene;
    }
    
    /**
     * Get speed multiplier based on current battle speed
     * Normal speed (300ms) = 1.0x, faster = <1.0x, slower = >1.0x
     */
    getSpeedMultiplier() {
        const battleSpeed = window.gameState?.battleSpeed || 300;
        return battleSpeed / 300;
    }
    
    /**
     * Create attack visual effect
     * @param {Object} attacker - Attacking fighter
     * @param {Object} target - Target fighter
     * @param {string} attackType - 'ranged' or 'melee'
     * @returns {Promise} Resolves when effect completes
     */
    async playAttackEffect(attacker, target, attackType = 'ranged') {
        if (attackType === 'ranged') {
            return this.playRangedAttack(attacker, target);
        } else {
            return this.playMeleeAttack(attacker, target);
        }
    }
    
    /**
     * Play ranged attack animation (bullet projectile)
     */
    async playRangedAttack(attacker, target) {
        return new Promise(resolve => {
            const attackerIso = toIsometric(attacker.animX || attacker.x, attacker.animY || attacker.y);
            const targetIso = toIsometric(target.animX || target.x, target.animY || target.y);
            
            const gridOriginX = this.scene._lastGridOriginX || 0;
            const gridOriginY = this.scene._lastGridOriginY || 0;
            const cellSizeScale = CELL_SIZE_SCALE;
            
            const centerX = gridOriginX + attackerIso.x * cellSizeScale;
            const centerY = gridOriginY + attackerIso.y * cellSizeScale;
            const endX = gridOriginX + targetIso.x * cellSizeScale;
            const endY = gridOriginY + targetIso.y * cellSizeScale;

            // Bullet starts from gun muzzle (left hand position in world space)
            const handXOffset = this.scene.cellSize * (this.scene.HAND_OFFSET_MULTIPLIER || 0.18) * (this.scene.CELL_SIZE_SCALE || 1.02);
            const handYOffset = this.scene.cellSize * (this.scene.HAND_Y_OFFSET_MULTIPLIER || 0.2) * (this.scene.CELL_SIZE_SCALE || 1.02);
            const muzzleX = centerX - handXOffset;
            const muzzleY = centerY + handYOffset;
            // Nudge muzzle origin toward target so bullet appears from barrel tip
            const shootDx = endX - muzzleX;
            const shootDy = endY - muzzleY;
            const shootLen = Math.sqrt(shootDx * shootDx + shootDy * shootDy) || 1;
            const startX = muzzleX + (shootDx / shootLen) * 8;
            const startY = muzzleY + (shootDy / shootLen) * 8;

            // Gun cock (recoil) animation
            const attackerSprite = this.scene.fighterSprites[attacker.id];
            const gunText = attackerSprite && attackerSprite.gunText;
            const gunBaseX = attackerSprite && attackerSprite.gunLocalX != null ? attackerSprite.gunLocalX : -handXOffset;
            const gunBaseY = attackerSprite && attackerSprite.gunLocalY != null ? attackerSprite.gunLocalY : handYOffset;
            const speedMultiplier = this.getSpeedMultiplier();
            if (gunText) {
                // Recoil direction is opposite to shoot direction (in local space, roughly -x for forward shoot)
                const recoilX = -(shootDx / shootLen) * 5;
                const recoilY = -(shootDy / shootLen) * 3;
                this.scene.tweens.add({
                    targets: gunText,
                    x: gunBaseX + recoilX,
                    y: gunBaseY + recoilY,
                    duration: 50 * speedMultiplier,
                    yoyo: true,
                    ease: 'Quad.easeOut',
                    onComplete: () => { gunText.x = gunBaseX; gunText.y = gunBaseY; }
                });
            }
            
            // Create bullet
            const bullet = this.scene.add.graphics();
            bullet.fillStyle(0xffff00, 1);
            bullet.fillCircle(0, 0, 3);
            bullet.setPosition(startX, startY);
            bullet.setDepth(1000);
            
            // Muzzle flash at gun barrel
            const flash = this.scene.add.graphics();
            flash.fillStyle(0xffaa00, 0.8);
            flash.fillCircle(startX, startY, 8);
            flash.setDepth(999);
            for (let i = 0; i < 5; i++) {
                const smoke = this.scene.add.graphics();
                smoke.fillStyle(0x888888, 0.6);
                smoke.fillCircle(0, 0, Math.random() * 4 + 2);
                smoke.setPosition(muzzleX, muzzleY);
                smoke.setDepth(998);
                const angle = Math.random() * Math.PI * 2;
                const speed = Math.random() * 15 + 10;
                this.scene.tweens.add({
                    targets: smoke,
                    x: muzzleX + Math.cos(angle) * speed,
                    y: muzzleY + Math.sin(angle) * speed,
                    alpha: 0,
                    duration: (300 + Math.random() * 200) * this.getSpeedMultiplier(),
                    ease: 'Quad.easeOut',
                    onComplete: () => smoke.destroy()
                });
            }

            // Fade out flash
            this.scene.tweens.add({
                targets: flash,
                alpha: 0,
                duration: 100 * speedMultiplier,
                onComplete: () => flash.destroy()
            });
            
            // Animate bullet
            const distance = Math.sqrt((endX - startX) ** 2 + (endY - startY) ** 2);
            const duration = Math.max(100, distance * 0.8) * speedMultiplier;
            
            this.scene.tweens.add({
                targets: bullet,
                x: endX,
                y: endY,
                duration: duration,
                ease: 'Linear',
                onComplete: () => {
                    bullet.destroy();
                    // Impact effect (smoke burst at target)
                    this.playImpactEffect(endX, endY);
                    resolve();
                }
            });
        });
    }
    
    /**
     * Play melee attack animation (fist punch, or sword swing for longSword)
     */
    async playMeleeAttack(attacker, target) {
        return new Promise(resolve => {
            const attackerSprite = this.scene.fighterSprites[attacker.id];
            if (!attackerSprite || !attackerSprite.container) {
                resolve();
                return;
            }

            const speedMultiplier = this.getSpeedMultiplier();

            // ── Sword swing animation ─────────────────────────────────────
            const sword = attackerSprite.swordGraphics;
            if (sword && attacker.skills?.cardinalReach2) {
                const REST_ANGLE = 90; // blade pointing right/outward at rest
                // 3-phase swing: wind-up → slash-through → return
                this.scene.tweens.add({
                    targets: sword,
                    angle: REST_ANGLE - 55,        // wind up (blade tilts upward)
                    duration: 55 * speedMultiplier,
                    ease: 'Quad.easeOut',
                    onComplete: () => {
                        this.scene.tweens.add({
                            targets: sword,
                            angle: REST_ANGLE + 100, // slash downward through
                            duration: 90 * speedMultiplier,
                            ease: 'Quad.easeIn',
                            onComplete: () => {
                                this.scene.tweens.add({
                                    targets: sword,
                                    angle: REST_ANGLE,
                                    duration: 60 * speedMultiplier,
                                    ease: 'Quad.easeOut'
                                });
                            }
                        });
                    }
                });
                // Slash impact flash — Graphics positioned AT impact so scaling stays centred
                const targetIso = toIsometric(target.animX ?? target.x, target.animY ?? target.y);
                const gox = this.scene._lastGridOriginX || 0;
                const goy = this.scene._lastGridOriginY || 0;
                const impX = gox + targetIso.x * CELL_SIZE_SCALE;
                const impY = goy + targetIso.y * CELL_SIZE_SCALE;
                const slash = this.scene.add.graphics();
                slash.setPosition(impX, impY);
                slash.lineStyle(3, 0xffffff, 0.9);
                const sl = 14;
                slash.beginPath(); slash.moveTo(-sl, -sl * 0.4); slash.lineTo(sl, sl * 0.4); slash.strokePath();
                slash.beginPath(); slash.moveTo(-sl * 0.5, -sl); slash.lineTo(sl * 0.5, sl); slash.strokePath();
                slash.setDepth(1001);
                this.scene.tweens.add({
                    targets: slash,
                    alpha: 0,
                    scaleX: 1.5, scaleY: 1.5,
                    duration: 200 * speedMultiplier,
                    ease: 'Quad.easeOut',
                    onComplete: () => slash.destroy()
                });
                // Lunge toward target
                const dx = target.x - attacker.x;
                const dy = target.y - attacker.y;
                const lx = dx * 5, ly = dy * 5;
                const ox = attackerSprite.container.x, oy = attackerSprite.container.y;
                this.scene.tweens.add({
                    targets: attackerSprite.container,
                    x: ox + lx, y: oy + ly,
                    duration: 80 * speedMultiplier,
                    yoyo: true,
                    ease: 'Quad.easeOut',
                    onComplete: () => {
                        attackerSprite.container.x = ox;
                        attackerSprite.container.y = oy;
                        resolve();
                    }
                });
                return;
            }

            // ── Default fist punch animation ──────────────────────────────
            const dx = (target.x - attacker.x) * 5;
            const dy = (target.y - attacker.y) * 5;
            
            const originalX = attackerSprite.container.x;
            const originalY = attackerSprite.container.y;
            
            this.scene.tweens.add({
                targets: attackerSprite.container,
                x: originalX + dx,
                y: originalY + dy,
                duration: 80 * speedMultiplier,
                yoyo: true,
                ease: 'Quad.easeOut',
                onComplete: () => {
                    attackerSprite.container.x = originalX;
                    attackerSprite.container.y = originalY;
                    resolve();
                }
            });

            // Animate hands: extend toward target, snap back
            const handsGraphics = attackerSprite.handsGraphics;
            if (handsGraphics) {
                const punchDx = (target.x - attacker.x) > 0 ? 10 : (target.x - attacker.x) < 0 ? -10 : 0;
                const punchDy = (target.y - attacker.y) > 0 ? 5  : (target.y - attacker.y) < 0 ? -5  : 0;
                this.scene.tweens.add({
                    targets: handsGraphics,
                    x: punchDx,
                    y: punchDy,
                    duration: 60 * speedMultiplier,
                    yoyo: true,
                    ease: 'Quad.easeOut',
                    onComplete: () => { handsGraphics.x = 0; handsGraphics.y = 0; }
                });
            }

            // Show fist emoji briefly
            const targetIso = toIsometric(target.x, target.y);
            const gridOriginX = this.scene._lastGridOriginX || 0;
            const gridOriginY = this.scene._lastGridOriginY || 0;
            const cellSizeScale = CELL_SIZE_SCALE;
            
            const impactX = gridOriginX + targetIso.x * cellSizeScale;
            const impactY = gridOriginY + targetIso.y * cellSizeScale;
            
            const fist = this.scene.add.text(impactX, impactY, '👊', {
                fontSize: '24px'
            });
            fist.setOrigin(0.5);
            fist.setDepth(1000);
            
            this.scene.tweens.add({
                targets: fist,
                alpha: 0,
                y: impactY - 20,
                duration: 300 * speedMultiplier,
                ease: 'Quad.easeOut',
                onComplete: () => fist.destroy()
            });
        });
    }
    
    /**
     * Play impact/hit effect
     */
    playImpactEffect(x, y) {
        const speedMultiplier = this.getSpeedMultiplier();
        // Smoke particles
        for (let i = 0; i < 5; i++) {
            const smoke = this.scene.add.graphics();
            smoke.fillStyle(0x888888, 0.6);
            smoke.fillCircle(0, 0, Math.random() * 4 + 2);
            smoke.setPosition(x, y);
            smoke.setDepth(998);
            
            const angle = Math.random() * Math.PI * 2;
            const speed = Math.random() * 15 + 10;
            
            this.scene.tweens.add({
                targets: smoke,
                x: x + Math.cos(angle) * speed,
                y: y + Math.sin(angle) * speed,
                alpha: 0,
                duration: (300 + Math.random() * 200) * speedMultiplier,
                ease: 'Quad.easeOut',
                onComplete: () => smoke.destroy()
            });
        }
    }
    
    /**
     * Play hit reaction on target — body and head recoil in the direction of impact.
     * Supports full diagonal recoil for both melee and ranged attacks.
     * @param {Object} fighter - The fighter being hit
     * @param {Object} attacker - The fighter dealing the hit (for direction)
     */
    playHitReaction(fighter, attacker) {
        const spriteData = this.scene.fighterSprites[fighter.id];
        if (!spriteData || !spriteData.container) return;

        // Use stored faceImage reference (reliable) or fall back to index scan
        const faceSprite = spriteData.faceImage ||
            spriteData.container.list.find(c => c.type === 'Image' || c.texture);
        if (!faceSprite) return;

        const speedMultiplier = this.getSpeedMultiplier();

        // --- Compute full normalized impact direction in isometric screen space ---
        // Default: impact pushes right (fallback when no attacker info)
        let nx = 1, ny = 0;

        if (attacker) {
            // toIsometric maps grid → iso screen coords:
            //   isoX = (gridX - gridY) * (CELL_SIZE / 2)
            //   isoY = (gridX + gridY) * (CELL_SIZE / 4)
            const aIso = toIsometric(attacker.x, attacker.y);
            const tIso = toIsometric(fighter.x, fighter.y);
            // Direction vector from attacker toward target (= direction impact pushes target)
            const dx = tIso.x - aIso.x;
            const dy = tIso.y - aIso.y;
            const len = Math.sqrt(dx * dx + dy * dy) || 1;
            nx = dx / len;
            ny = dy / len;
        }

        // --- 1. Whole-body (container) recoil along the impact direction ---
        // Target's body is pushed away from the attacker — diagonal attacks produce
        // diagonal recoil rather than a flat horizontal bounce.
        const container = spriteData.container;
        const origContX = container.x;
        const origContY = container.y;
        const BODY_RECOIL_X = 11;
        const BODY_RECOIL_Y = 7;

        this.scene.tweens.add({
            targets: container,
            x: origContX + nx * BODY_RECOIL_X,
            y: origContY + ny * BODY_RECOIL_Y,
            duration: 60 * speedMultiplier,
            yoyo: true,
            ease: 'Quad.easeOut',
            onComplete: () => {
                container.x = origContX;
                container.y = origContY;
            }
        });

        // --- 2. Head tilt & nudge relative to the container ---
        // Tilt is driven by the horizontal (x) component so the face leans into the
        // impact; vertical-dominant hits (directly above/below in iso) tilt less.
        // For a diagonal hit nx is intermediate, giving a proportional lean.
        const TILT_MAX   = 22;   // degrees at pure horizontal impact
        const FACE_NUDGE_X = 4;
        const FACE_NUDGE_Y = 3;

        const tiltAngle = nx * TILT_MAX;
        const nudgeX    = nx * FACE_NUDGE_X;
        const nudgeY    = ny * FACE_NUDGE_Y;

        const originalAngle = faceSprite.angle || 0;
        const originalX     = faceSprite.x     || 0;
        const originalY     = faceSprite.y     || 0;

        this.scene.tweens.add({
            targets: faceSprite,
            angle: originalAngle + tiltAngle,
            x: originalX + nudgeX,
            y: originalY + nudgeY,
            duration: 55 * speedMultiplier,
            yoyo: true,
            ease: 'Quad.easeOut',
            onComplete: () => {
                faceSprite.angle = originalAngle;
                faceSprite.x     = originalX;
                faceSprite.y     = originalY;
            }
        });
    }
    
    /**
     * Show floating damage number
     */
    showDamage(fighter, damage) {
        const iso = toIsometric(fighter.x, fighter.y);
        const gridOriginX = this.scene._lastGridOriginX || 0;
        const gridOriginY = this.scene._lastGridOriginY || 0;
        const cellSizeScale = CELL_SIZE_SCALE;
        
        const x = gridOriginX + iso.x * cellSizeScale;
        const y = gridOriginY + iso.y * cellSizeScale;
        
        const speedMultiplier = this.getSpeedMultiplier();
        
        const damageText = this.scene.add.text(x, y - 20, `-${damage}`, {
            fontSize: '14px',
            color: '#ff4444',
            fontFamily: 'Inter',
            stroke: '#000000',
            strokeThickness: 3
        });
        damageText.setOrigin(0.5);
        damageText.setDepth(1001);
        
        this.scene.tweens.add({
            targets: damageText,
            y: y - 50,
            alpha: 0,
            duration: 800 * speedMultiplier,
            ease: 'Quad.easeOut',
            onComplete: () => damageText.destroy()
        });
    }

    /** Show a floating heal number in green */
    showHeal(fighter, amount) {
        const iso = toIsometric(fighter.x, fighter.y);
        const gridOriginX = this.scene._lastGridOriginX || 0;
        const gridOriginY = this.scene._lastGridOriginY || 0;
        const x = gridOriginX + iso.x * CELL_SIZE_SCALE;
        const y = gridOriginY + iso.y * CELL_SIZE_SCALE;
        const speedMultiplier = this.getSpeedMultiplier();
        const healText = this.scene.add.text(x, y - 20, `+${amount}`, {
            fontSize: '14px',
            color: '#00ff88',
            fontFamily: 'Inter',
            stroke: '#000000',
            strokeThickness: 3
        });
        healText.setOrigin(0.5);
        healText.setDepth(1001);
        this.scene.tweens.add({
            targets: healText,
            y: y - 50,
            alpha: 0,
            duration: 800 * speedMultiplier,
            ease: 'Quad.easeOut',
            onComplete: () => healText.destroy()
        });
    }

    /** Show a floating terrain damage number (custom color per terrain type) */
    showTerrainDamage(fighter, amount, color = '#ffaa00') {
        const iso = toIsometric(fighter.x, fighter.y);
        const gridOriginX = this.scene._lastGridOriginX || 0;
        const gridOriginY = this.scene._lastGridOriginY || 0;
        const x = gridOriginX + iso.x * CELL_SIZE_SCALE;
        const y = gridOriginY + iso.y * CELL_SIZE_SCALE;
        const speedMultiplier = this.getSpeedMultiplier();
        const dmgText = this.scene.add.text(x + 8, y - 20, `-${amount}`, {
            fontSize: '15px',
            fontStyle: 'bold',
            color,
            fontFamily: 'Inter',
            stroke: '#000000',
            strokeThickness: 4
        });
        dmgText.setOrigin(0.5);
        dmgText.setDepth(1001);
        this.scene.tweens.add({
            targets: dmgText,
            y: y - 48,
            alpha: 0,
            duration: 800 * speedMultiplier,
            ease: 'Quad.easeOut',
            onComplete: () => dmgText.destroy()
        });
    }

    showMiss(fighter) {
        const iso = toIsometric(fighter.x, fighter.y);
        const gridOriginX = this.scene._lastGridOriginX || 0;
        const gridOriginY = this.scene._lastGridOriginY || 0;
        const x = gridOriginX + iso.x * CELL_SIZE_SCALE;
        const y = gridOriginY + iso.y * CELL_SIZE_SCALE;
        const speedMultiplier = this.getSpeedMultiplier();
        const missText = this.scene.add.text(x, y - 20, 'miss', {
            fontSize: '16px',
            color: '#cccccc',
            fontFamily: 'Inter',
            fontStyle: 'italic',
            stroke: '#000000',
            strokeThickness: 3
        });
        missText.setOrigin(0.5);
        missText.setDepth(1001);
        this.scene.tweens.add({
            targets: missText,
            y: y - 60,
            alpha: 0,
            duration: 1200 * speedMultiplier,
            ease: 'Quad.easeOut',
            onComplete: () => missText.destroy()
        });
    }

    /** Show a bold floating terrain label (e.g. "BURNING!") above a fighter */
    showTerrainLabel(fighter, label, color = '#ffaa00') {
        const iso = toIsometric(fighter.x, fighter.y);
        const gridOriginX = this.scene._lastGridOriginX || 0;
        const gridOriginY = this.scene._lastGridOriginY || 0;
        const x = gridOriginX + iso.x * CELL_SIZE_SCALE;
        const y = gridOriginY + iso.y * CELL_SIZE_SCALE;
        const speedMultiplier = this.getSpeedMultiplier();
        const t = this.scene.add.text(x, y - 36, label, {
            fontSize: '13px',
            color,
            fontFamily: 'Inter',
            fontStyle: 'bold',
            stroke: '#000000',
            strokeThickness: 4
        });
        t.setOrigin(0.5);
        t.setDepth(1002);
        this.scene.tweens.add({
            targets: t,
            y: y - 74,
            alpha: 0,
            duration: 1100 * speedMultiplier,
            ease: 'Quad.easeOut',
            onComplete: () => t.destroy()
        });
    }
    
    /**
     * Show kill message
     */
    showKillMessage(killerName, victimName) {
        const centerX = this.scene.cameras.main.width / 2;
        const centerY = this.scene.cameras.main.height / 4;
        
        const speedMultiplier = this.getSpeedMultiplier();
        
        const killText = this.scene.add.text(centerX, centerY, `${killerName} killed ${victimName}!`, {
            fontSize: '16px',
            color: '#ffaa00',
            fontFamily: 'Inter',
            stroke: '#000000',
            strokeThickness: 4
        });
        killText.setOrigin(0.5);
        killText.setDepth(2000);
        killText.setScrollFactor(0); // Stay in screen space
        
        this.scene.tweens.add({
            targets: killText,
            y: centerY - 30,
            alpha: 0,
            duration: 1500 * speedMultiplier,
            ease: 'Quad.easeOut',
            onComplete: () => killText.destroy()
        });
    }
    
    /**
     * Play death animation
     */
    async playDeathAnimation(fighter) {
        return new Promise(resolve => {
            const spriteData = this.scene.fighterSprites[fighter.id];
            if (!spriteData || !spriteData.container) {
                resolve();
                return;
            }
            
            const speedMultiplier = this.getSpeedMultiplier();
            
            this.scene.tweens.add({
                targets: spriteData.container,
                alpha: 0,
                duration: 500 * speedMultiplier,
                ease: 'Quad.easeOut',
                onComplete: () => {
                    resolve();
                }
            });
        });
    }
}
