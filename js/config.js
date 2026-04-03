// LEGACY — Canvas version only (index-canvas.html). DO NOT ADD NEW CONSTANTS HERE.
// Source of truth for the Phaser version: js/config/gameConfig.js
// This file will be deleted when the canvas version is retired (Phase 9).

// Game Configuration and Constants

const GRID_SIZE = 9;
let STARTING_POINTS = 27;
const FIGHTER_COST = 3;
// Speed settings (1..MAX_SPEED). Use 10 for easy mental model.
const MAX_SPEED = 10;
const MIN_SPEED = 1;

// Canvas setup
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Calculate cell size to fill vertical space - 1.7x for a slightly smaller grid
const viewportHeight = window.innerHeight;
const CELL_SIZE = Math.floor(viewportHeight / GRID_SIZE * 1.7);

// Set canvas size - make it twice as wide
canvas.width = CELL_SIZE * GRID_SIZE * 2;
canvas.height = CELL_SIZE * GRID_SIZE;

// Face colors
const faceColors = {
    transparent: 'rgba(0,0,0,0)',
    skin1_light: '#ffdbcf', skin1_medium: '#fdbcb4', skin1_dark: '#e6a599', skin1_shadow: '#d19488',
    skin2_light: '#f9d3b6', skin2_medium: '#f4c2a1', skin2_dark: '#dfab8c', skin2_shadow: '#ca9677',
    skin3_light: '#f1c99f', skin3_medium: '#e6b88a', skin3_dark: '#d1a375', skin3_shadow: '#bc8e60',
    skin4_light: '#e9b689', skin4_medium: '#d4a574', skin4_dark: '#bf905f', skin4_shadow: '#aa7b4a',
    skin5_light: '#dda682', skin5_medium: '#c8956d', skin5_dark: '#b38058', skin5_shadow: '#9e6b43',
    skin6_light: '#c59e6c', skin6_medium: '#b08d57', skin6_dark: '#9b7842', skin6_shadow: '#86632d',
    skin7_light: '#a26639', skin7_medium: '#8d5524', skin7_dark: '#78440f', skin7_shadow: '#633300',
    skin8_light: '#805538', skin8_medium: '#6b4423', skin8_dark: '#56330e', skin8_shadow: '#412200',
    hair1_h: '#a0522d', hair1_m: '#8b4513', hair1_s: '#654321',
    hair2_h: '#7a5230', hair2_m: '#654321', hair2_s: '#4a3018',
    hair3_h: '#3e2419', hair3_m: '#2f1b14', hair3_s: '#1f120e',
    hair4_h: '#ffff99', hair4_m: '#ffd700', hair4_s: '#daa520',
    hair5_h: '#ff6347', hair5_m: '#ff4500', hair5_s: '#cd3700',
    hair6_h: '#2f2f2f', hair6_m: '#000000', hair6_s: '#000000',
    eyeWhite: '#ffffff',
    eye_black: '#000000', eye_brown_dark: '#654321', eye_blue_dark: '#4169e1', eye_green_dark: '#228b22',
    mouth_medium: '#cd853f', mouth_interior_dark: '#4a0e0e'
};

const skinPalettes = [
    {light: faceColors.skin1_light, medium: faceColors.skin1_medium, dark: faceColors.skin1_dark, shadow: faceColors.skin1_shadow},
    {light: faceColors.skin2_light, medium: faceColors.skin2_medium, dark: faceColors.skin2_dark, shadow: faceColors.skin2_shadow},
    {light: faceColors.skin3_light, medium: faceColors.skin3_medium, dark: faceColors.skin3_dark, shadow: faceColors.skin3_shadow},
    {light: faceColors.skin4_light, medium: faceColors.skin4_medium, dark: faceColors.skin4_dark, shadow: faceColors.skin4_shadow},
    {light: faceColors.skin5_light, medium: faceColors.skin5_medium, dark: faceColors.skin5_dark, shadow: faceColors.skin5_shadow},
    {light: faceColors.skin6_light, medium: faceColors.skin6_medium, dark: faceColors.skin6_dark, shadow: faceColors.skin6_shadow},
    {light: faceColors.skin7_light, medium: faceColors.skin7_medium, dark: faceColors.skin7_dark, shadow: faceColors.skin7_shadow},
    {light: faceColors.skin8_light, medium: faceColors.skin8_medium, dark: faceColors.skin8_dark, shadow: faceColors.skin8_shadow}
];

const hairPalettes = [
    {highlight: faceColors.hair1_h, medium: faceColors.hair1_m, shadow: faceColors.hair1_s},
    {highlight: faceColors.hair2_h, medium: faceColors.hair2_m, shadow: faceColors.hair2_s},
    {highlight: faceColors.hair3_h, medium: faceColors.hair3_m, shadow: faceColors.hair3_s},
    {highlight: faceColors.hair4_h, medium: faceColors.hair4_m, shadow: faceColors.hair4_s},
    {highlight: faceColors.hair5_h, medium: faceColors.hair5_m, shadow: faceColors.hair5_s},
    {highlight: faceColors.hair6_h, medium: faceColors.hair6_m, shadow: faceColors.hair6_s}
];

const eyeColors = [faceColors.eye_black, faceColors.eye_brown_dark, faceColors.eye_blue_dark, faceColors.eye_green_dark];

const hairPatterns = ['Bald', 'Short', 'Mohawk', 'Long'];
