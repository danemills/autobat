// Lightweight namespace shim: gather existing globals under `Game` for safer access
(function(window){
    const Game = window.Game || {};

    // Provide dynamic getters so Game always reflects current globals
    Object.defineProperty(Game, 'state', { get: () => (typeof gameState !== 'undefined' ? gameState : window.gameState) });
    Object.defineProperty(Game, 'ui', { get: () => (typeof uiCache !== 'undefined' ? uiCache : window.uiCache) });
    Object.defineProperty(Game, 'tileCache', { get: () => (typeof TileCache !== 'undefined' ? TileCache : window.TileCache) });
    Object.defineProperty(Game, 'animator', { get: () => (typeof Animator !== 'undefined' ? Animator : window.Animator) });

    Game.consts = {
        CELL_SIZE: (typeof CELL_SIZE !== 'undefined') ? CELL_SIZE : null,
        GRID_SIZE: (typeof GRID_SIZE !== 'undefined') ? GRID_SIZE : null,
        STARTING_POINTS: (typeof STARTING_POINTS !== 'undefined') ? STARTING_POINTS : null,
        FIGHTER_COST: (typeof FIGHTER_COST !== 'undefined') ? FIGHTER_COST : null,
        MAX_SPEED: (typeof MAX_SPEED !== 'undefined') ? MAX_SPEED : null,
        MIN_SPEED: (typeof MIN_SPEED !== 'undefined') ? MIN_SPEED : null
    };

    Game.api = {};
    Object.defineProperty(Game.api, 'addLog', { get: () => (typeof addLog !== 'undefined' ? addLog : window.addLog) });
    Object.defineProperty(Game.api, 'render', { get: () => (typeof render !== 'undefined' ? render : window.render) });
    Object.defineProperty(Game.api, 'updateUI', { get: () => (typeof updateUI !== 'undefined' ? updateUI : window.updateUI) });
    Object.defineProperty(Game.api, 'startBattle', { get: () => (typeof startBattle !== 'undefined' ? startBattle : window.startBattle) });
    Object.defineProperty(Game.api, 'stopBattle', { get: () => (typeof stopBattle !== 'undefined' ? stopBattle : window.stopBattle) });
    Object.defineProperty(Game.api, 'generateEnemyTeam', { get: () => (typeof generateEnemyTeam !== 'undefined' ? generateEnemyTeam : window.generateEnemyTeam) });
    Object.defineProperty(Game.api, 'requestRender', { get: () => (typeof requestRender !== 'undefined' ? requestRender : (window.Animator && window.Animator.requestRender ? window.Animator.requestRender.bind(window.Animator) : null)) });

    // Expose Game namespace
    window.Game = Game;

    // Freeze consts to avoid accidental writes
    try { Object.freeze(Game.consts); } catch(e) {}
})(window);
