# Grid Autobattler - Modular File Structure

## Project Structure

```
AUTOBAT/
├── index.html              # Main HTML file (loads all modules)
├── autobattler.html        # Original single-file version (backup)
├── css/
│   └── styles.css          # All game styling
└── js/
    ├── config.js           # Game constants and configuration data
    ├── nameGenerator.js    # Phoneme-based name generation
    ├── faceGenerator.js    # 16x16 pixel face generation
    ├── fighter.js          # Fighter class and upgrade system
    ├── game.js             # Game state, logic, and battle system
    └── renderer.js         # Isometric rendering and animations
```

## File Descriptions

### index.html
- Main entry point for the game
- Loads all CSS and JavaScript modules
- Contains HTML structure for UI panels and canvas
- Initializes the game on load

### css/styles.css
- Complete game styling
- Panel layouts (left control panel, right battle log)
- Button styles and hover effects
- Tooltip and upgrade panel styling
- Animations and scrollbar customization

### js/config.js
- `GRID_SIZE` (9x9 grid)
- `STARTING_POINTS` (27 points)
- `FIGHTER_COST` (3 points per fighter)
- `CELL_SIZE` calculation
- Face color palettes (8 skin tones, 6 hair colors, 4 eye colors)
- Face patterns (shapes, eyes, hair styles, mouth types)

### js/nameGenerator.js
- Phoneme-based name generation
- Functions: `hasVowel()`, `randomFrom()`, `buildName()`, `generateAgentName()`
- Creates unique two-part names (5-9 characters total)
- Uses commonWordPhonemes dictionary with start/middle/end syllables

### js/faceGenerator.js
- Generates unique 16x16 pixel face canvases
- Function: `generateFaceCanvas()`
- Supports:
  - 8 skin tone variations
  - 6 hair colors and 4 hair styles
  - 4 eye types and 4 eye colors
  - 3 face shapes
  - 3 mouth types

### js/fighter.js
- `Fighter` class with stats and skills
- `BASIC_UPGRADES` constant
- Stats: HP, move range, attack range, attacks per turn, damage, speed
- Skills: melee, ranged, diagonal, pierce, projectiles, AoE, shield
- Integrates face and name generation

### js/game.js (1115 lines)
- **Game State:** Tracks phase, points, teams, turn info
- **Fighter Management:** addFighter(), duplicateFighter(), deleteFighter(), upgradeFighter()
- **Team Generation:** generateEnemyTeam(), generateRandomTeam()
- **Battle System:** startBattle(), runBattleTurn(), processFighterTurn()
- **Combat Logic:** moveFighter(), attackEnemy(), getEnemiesInRange()
- **UI Updates:** updateUI(), addLog(), showUpgradePanel(), hideUpgradePanel()
- **Input Handling:** Canvas clicks, mouse movement, upgrade panel interactions

### js/renderer.js (285 lines)
- **Coordinate Conversion:** toIsometric(), fromIsometric()
- **Main Render:** render() - draws grid, fighters, HP bars, faces, names
- **Animations:**
  - animateMovement() - smooth position transitions
  - animateMeleeAttack() - flash effects
  - animateRangedAttack() - projectile and AoE explosions
- **Visual Effects:** Selection glow, depth-based layering

## How to Use

1. Open `index.html` in a web browser
2. The game will automatically load all modules and initialize
3. All functionality from the original autobattler.html is preserved

## Key Features

- **Isometric View:** Diamond-tile perspective with depth-based rendering
- **Zone Layout:** Blue team on left (columns 0-2), red team on right (columns 6-8)
- **Fighter System:** Unique faces and names for each fighter
- **Upgrade System:** HP, move, speed, attacks, ranged, diagonal, pierce, AoE, shield
- **Random Team:** Generate complete teams within point budget
- **Battle System:** Turn-based combat with movement and attacks
- **Animations:** Movement, melee attacks, ranged projectiles, AoE explosions

## Development Notes

- Original `autobattler.html` kept as backup (2186 lines)
- Code split into logical modules for easier maintenance
- All files use consistent naming and commenting
- No functionality changed - pure reorganization
- Load order matters: config → generators → fighter → game → renderer

## Browser Compatibility

- Requires modern browser with ES6 support
- Uses Canvas API for rendering
- Font: VT323 from Google Fonts
- No external dependencies beyond fonts
