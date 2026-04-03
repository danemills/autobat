// UI cache: grab frequently-used DOM nodes once to reduce lookups
(function(global){
    const ui = {};

    function init() {
        ui.pointsDisplay = document.getElementById('pointsDisplay');
        ui.turnDisplay = document.getElementById('turnDisplay');
        ui.addFighterBtn = document.getElementById('addFighterBtn');
        ui.randomTeamBtn = document.getElementById('randomTeamBtn');
        ui.startBattleBtn = document.getElementById('startBattleBtn');
        ui.resetBtn = document.getElementById('resetBtn');
        ui.fighterList = document.getElementById('fighterList');
        ui.battleLogContent = document.querySelector('#battleLog .battle-log-content') || document.getElementById('battleLog');
        ui.speedFast = document.getElementById('speedFast');
        ui.speedMedium = document.getElementById('speedMedium');
        ui.speedSlow = document.getElementById('speedSlow');
        // provide a safe getter
        global.uiCache = ui;
        return ui;
    }

    // Initialize now (scripts are at end of body so DOM exists)
    try { init(); } catch (e) { console.warn('ui.js init failed', e); }

})(window);
