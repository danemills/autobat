/**
 * UIScene - Overlay scene for future UI improvements
 * Currently minimal, prepared for expansion with items, tooltips, etc.
 */

export default class UIScene extends Phaser.Scene {
    constructor() {
        super({ key: 'UIScene' });
    }
    
    preload() {
        // Preload UI assets if needed
    }
    
    create() {
        console.log('[UIScene] Created - ready for future UI expansion');
        
        // This scene runs in parallel with BattleScene
        // Can be used for:
        // - Item tooltips
        // - Fighter detail panels
        // - Inventory management
        // - Upgrade UI
        // - Battle log overlay
        
        // For now, it's a placeholder
    }
    
    update(time, delta) {
        // UI updates
    }
    
    /**
     * Show a tooltip at a position
     * @param {number} x - Screen X position
     * @param {number} y - Screen Y position
     * @param {string} text - Tooltip text
     */
    showTooltip(x, y, text) {
        // Placeholder for future tooltip system
        console.log(`Tooltip at (${x}, ${y}): ${text}`);
    }
    
    /**
     * Show fighter details panel
     * @param {Object} fighter - Fighter to show details for
     */
    showFighterDetails(fighter) {
        // Placeholder for future fighter detail panel
        console.log('Fighter details:', fighter);
    }
}
