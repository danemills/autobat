/**
 * Game Configuration
 * Contains all game constants and Phaser game configuration
 */

// Grid and rendering constants
export const GRID_SIZE = 9;
export const CELL_SIZE = 90;

// Game economy constants
export const FIGHTER_BASE_COST = 9;  // Default fighter shop price in coins
export const FIGHTER_COST = FIGHTER_BASE_COST; // alias used throughout codebase
export const STARTING_POINTS = 30;
export const ENEMY_BUDGET = 27;  // Default enemy budget (= 3 fighters at base cost)

// Roguelike campaign constants
export const ROGUELIKE_STARTING_COINS = 0;  // No starting coins — first screen gives a free fighter + item
export const ROGUELIKE_STARTING_POINTS = ROGUELIKE_STARTING_COINS; // alias
export const PLAYER_STARTING_SHIELD    = 3; // Shield HP each player fighter gets at the start of each battle
export const STARTING_ITEMS            = []; // No free starter items — first screen selection covers this

// Speed constants — fighters' speed stat ranges from MIN_SPEED to MAX_SPEED
export const MIN_SPEED = 1;
export const MAX_SPEED = 10;

// Battle speed presets (in milliseconds)
export const BATTLE_SPEEDS = {
    SLOW: 600,
    NORMAL: 300,
    FAST: 200
};

// Camera settings
export const CAMERA_ZOOM = 1.6;
export const CELL_SIZE_SCALE = 1.02; // Slight zoom adjustment for grid

// Grid rendering origin offsets (isometric centering adjustment)
export const GRID_OFFSET_X = 265;
export const GRID_OFFSET_Y = 120;

// Visual settings
export const FIGHTER_FACE_SIZE_MULTIPLIER = 0.39;
export const HAND_RADIUS_MULTIPLIER = 0.05;        // Smaller hands on board
export const HAND_OFFSET_MULTIPLIER = 0.18;          // X offset (matches battle renderer handXOffset = faceWidth * 0.38)
export const HAND_Y_OFFSET_MULTIPLIER = 0.2;       // Higher hands on board

// Phaser game configuration
export const PHASER_CONFIG = {
    type: Phaser.AUTO,
    parent: 'game-container',
    width: 1366,
    height: 768,
    transparent: false,
    backgroundColor: '#080808',
    pixelArt: true,
    roundPixels: true,
    input: {
        keyboard: true,
        mouse: true,
        touch: true,
        gamepad: false
    },
    scale: {
        mode: Phaser.Scale.NONE,
        autoCenter: Phaser.Scale.NO_CENTER,
        width: 1366,
        height: 768,
        fullscreenTarget: document.body
    },
    physics: {
        default: 'arcade',
        arcade: {
            gravity: { y: 0 },
            debug: false
        }
    },
    scene: [] // Scenes will be added in main.js
};

// Color palette
export const COLORS = {
    PLAYER_TEAM: 0x0066ff,
    ENEMY_TEAM: 0xff4444,
    NEUTRAL_TILE: 0x2e2e2e,
    PLAYER_ZONE: 0x2a3a5a,
    ENEMY_ZONE: 0x6a3a3a,
    GRID_LINE: 0x666666,
    BACKGROUND: 0x080808,
    HAND_COLOR: 0xfbe6c2
};

// Terrain tile types — color shown on the isometric tile + gameplay effect
export const TERRAIN_TYPES = {
    water:  { color: 0x1a6aff, alpha: 0.50, label: 'Water' },
    spikes: { color: 0x999999, alpha: 0.85, label: 'Spikes' },
    fire:   { color: 0xff4400, alpha: 0.70, label: 'Fire' },
    poison: { color: 0x44cc44, alpha: 0.65, label: 'Poison' },
    heal:   { color: 0x00ff88, alpha: 0.55, label: 'Heal' },
};
// How many clusters per terrain type and how large each cluster can grow
export const TERRAIN_CLUSTER_COUNT = 1;
export const TERRAIN_CLUSTER_SIZE = 3;

// Team spawn zones
export const SPAWN_ZONES = {
    PLAYER: { xStart: 0, xEnd: 3 },
    ENEMY: { xStart: 6, xEnd: GRID_SIZE }
};

// Item unlock schedule: items become available in the shop/reward pool at this round
// longSword is intentionally omitted — disabled until combat tuning is done
export const ITEM_UNLOCK_ROUNDS = {
    basicGun:       1,
    brassKnuckles:  1,
    bladeGloves:    1,
    diagonalBoots:  2,
    bodyArmor:      3,
    medkit:         3,
    springBoots:    3,
    batteringRam:   4,
    climbingShoes:  4,
    ironAnchor:     4,
    swiftBoots:     5,
    sniperScope:    5,
    repulsorVest:   6,
    battleHardened: 7,
};

// The three items offered as a free pick at the start of every run
export const STARTER_ITEMS = ['basicGun', 'brassKnuckles', 'bladeGloves'];

// Milestone rounds — peaks of difficulty and reward
export const ELITE_ROUNDS        = [3];   // Elite: extra enemy budget + bonus coins for player
export const BOSS_ROUNDS         = [6];   // Boss: buffed lead enemy + free item pick reward
export const ELITE_BUDGET_BONUS  = 15;   // Extra enemy budget coins on elite rounds
export const BOSS_BUDGET_BONUS   = 15;   // Extra enemy budget coins on boss rounds
export const ELITE_COIN_BONUS    = 6;    // Bonus coins awarded to player on elite win
export const BOSS_COIN_BONUS     = 12;   // Bonus coins awarded to player on boss win

// ── Overworld Campaign constants ──────────────────────────────────────────────
export const OVERWORLD_BASE_BUDGET        = 9;    // Enemy budget at progress=0 (1 fighter, matches player start)
export const OVERWORLD_BUDGET_RANGE       = 24;   // Additional budget added at progress=1.0 (was 45 — reduced for gentler scaling)
export const OVERWORLD_ELITE_MULTIPLIER   = 1.3;  // Budget multiplier for elite nodes (was 1.5)
export const OVERWORLD_BOSS_MULTIPLIER    = 1.8;  // Budget multiplier for boss node (was 2.2)
export const OVERWORLD_NODE_COUNT         = 20;   // Target number of non-start/boss nodes
export const OVERWORLD_MAX_FORWARD_EDGES  = 3;    // Max forward paths from any single node
