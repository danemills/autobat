/**
 * Main Entry Point
 * Initializes the Phaser game with all scenes and modules
 */

import { PHASER_CONFIG } from './config/gameConfig.js';
import BattleScene from './scenes/BattleScene.js';
import UIScene from './scenes/UIScene.js';

import initFaceModal from './ui/FaceModal.js';
import { PlayerGenerator } from './ui/PlayerGenerator.js';
import { RosterManager } from './ui/RosterManager.js';
import { initializeUITemplates } from './ui/modalTemplates.js';

// Roguelike campaign modules
import { runState } from './systems/RunState.js';
import { runStartScreen } from './ui/RunStartScreen.js';
import { battleSelectScreen } from './ui/BattleSelectScreen.js';
import { postBattleScreen } from './ui/PostBattleScreen.js';
import { shopScreen } from './ui/ShopScreen.js';
import { modeSelectScreen } from './ui/ModeSelectScreen.js';
import { quickBattleScreen } from './ui/QuickBattleScreen.js';

// Overworld Campaign modules
import { overworldRunState } from './systems/OverworldRunState.js';
import { overworldScreen } from './ui/OverworldScreen.js';

// Initialize everything after DOM is ready
window.addEventListener('DOMContentLoaded', () => {
    // Inject UI templates first
    initializeUITemplates();
    // Initialize face generator modal
    initFaceModal();

    // Get the battle scene after game creation
    const config = {
        ...PHASER_CONFIG,
        scene: [BattleScene, UIScene]
    };
    const game = new Phaser.Game(config);
    window.game = game;
    game.events.once('ready', () => {
        try {
            const battleScene = game.scene.getScene('BattleScene');
            window.rosterManager = new RosterManager(battleScene);
            window.rosterManager.init();
            window.playerGenerator = new PlayerGenerator(battleScene);
            window.playerGenerator.init();

            // Expose populateRosterFromFighters globally (set again after scene is live)
            window.populateRosterFromFighters = (fighters) =>
                battleScene.populateRosterFromFighters(fighters);

            console.log('[AUTOBAT] Player Generator and Roster Manager initialized');

            // Start the roguelike run
            runState.initRun();
            // Sync HUD
            window.updateLeftPtsDisplay?.();
            window.refreshItemsContainer?.();

            // Expose generateTeam and Fighter for OverworldScreen mini-fights
            import('./systems/TeamGenerator.js').then(m => { window.generateTeam = window._generateTeam = m.generateTeam; });
            import('./entities/Fighter.js').then(m => { window._FighterClass = m.default; });

            // Show the mode picker — player chooses Campaign, Quick Battle, or Overworld
            modeSelectScreen.show();
        } catch (error) {
            console.warn('[AUTOBAT] Error initializing player tools:', error);
        }
    });
    console.log('[AUTOBAT] Game initialized with modular architecture');
    console.log('[AUTOBAT] Phaser version:', Phaser.VERSION);
});
