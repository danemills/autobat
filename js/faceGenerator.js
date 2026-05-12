// Face Generation System

// Color definitions
const faceColors = {
    transparent: 'rgba(0,0,0,0)',
    skin1_light: '#ffdbcf', skin1_medium: '#fdbcb4', skin1_dark: '#e6a599', skin1_shadow: '#d19487',
    skin2_light: '#f9d3b6', skin2_medium: '#f4c2a1', skin2_dark: '#dfab8c', skin2_shadow: '#ca9a7a',
    skin3_light: '#f1c99f', skin3_medium: '#e6b88a', skin3_dark: '#d1a375', skin3_shadow: '#bc9263',
    skin4_light: '#e9b689', skin4_medium: '#d4a574', skin4_dark: '#bf905f', skin4_shadow: '#aa7f4d',
    skin5_light: '#dda682', skin5_medium: '#c8956d', skin5_dark: '#b38058', skin5_shadow: '#9e6f46',
    skin6_light: '#ca9a6a', skin6_medium: '#b58050', skin6_dark: '#a06838', skin6_shadow: '#8b5022',
    skin7_light: '#8c5226', skin7_medium: '#7a4018', skin7_dark: '#65320c', skin7_shadow: '#502602',
    skin8_light: '#6b3e20', skin8_medium: '#5a2e12', skin8_dark: '#4a2008', skin8_shadow: '#3c1808',
    hair1_h: '#a0522d', hair1_m: '#8b4513', hair1_s: '#654321',
    hair2_h: '#7a5230', hair2_m: '#654321', hair2_s: '#4a3018',
    hair3_h: '#3e2419', hair3_m: '#2f1b14', hair3_s: '#1f120e',
    hair4_h: '#ffff99', hair4_m: '#ffd700', hair4_s: '#daa520',
    hair5_h: '#d0d0d0', hair5_m: '#a0a0a0', hair5_s: '#707070',
    hair6_h: '#c85020', hair6_m: '#a03818', hair6_s: '#7a2510',
    eyeWhite: '#ffffff',
    mouth_female: '#cc7799',
    eye_black: '#000000', eye_brown_dark: '#654321', eye_blue_dark: '#4169e1',
    mouth_medium: '#8b4545',
    mouth_interior_dark: '#4a2525'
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
    {dark: faceColors.hair1_s, medium: faceColors.hair1_m, highlight: faceColors.hair1_h},
    {dark: faceColors.hair2_s, medium: faceColors.hair2_m, highlight: faceColors.hair2_h},
    {dark: faceColors.hair3_s, medium: faceColors.hair3_m, highlight: faceColors.hair3_h},
    {dark: faceColors.hair4_s, medium: faceColors.hair4_m, highlight: faceColors.hair4_h},
    {dark: faceColors.hair5_s, medium: faceColors.hair5_m, highlight: faceColors.hair5_h},
    {dark: faceColors.hair6_s, medium: faceColors.hair6_m, highlight: faceColors.hair6_h}
];

const hairPatterns = ['Short', 'Mohawk', 'Long', 'Bald'];
const eyeColors = [faceColors.eye_black, faceColors.eye_brown_dark, faceColors.eye_blue_dark];

function generateFaceCanvas() {
    const face = Array(16).fill().map(() => Array(16).fill(faceColors.transparent));
    
    // Pick gender and palettes
    const isFemale = Math.random() < 0.5;
    const skinPalette = skinPalettes[Math.floor(Math.random() * skinPalettes.length)];
    const hairPalette = hairPalettes[Math.floor(Math.random() * hairPalettes.length)];
    
    // Pick face shape
    const faceShapes = ['round', 'square', 'oval'];
    const faceShape = faceShapes[Math.floor(Math.random() * faceShapes.length)];
    
    // Apply face shape
    switch(faceShape) {
        case 'round':
            for (let y = 3; y < 13; y++) {
                const dist = Math.abs(y - 8);
                const width = Math.floor(5 - dist * 0.3);
                for (let x = 8 - width; x <= 8 + width; x++) {
                    face[y][x] = skinPalette.light;
                }
            }
            break;
        case 'square':
            for (let y = 3; y < 13; y++) {
                for (let x = 4; x < 12; x++) {
                    face[y][x] = skinPalette.light;
                }
            }
            break;
        case 'oval':
            for (let y = 2; y < 14; y++) {
                const dist = Math.abs(y - 8);
                const width = Math.floor(4 - dist * 0.25);
                for (let x = 8 - width; x <= 8 + width; x++) {
                    face[y][x] = skinPalette.light;
                }
            }
            break;
    }
    
    // Find face geometry
    let leftX = 16, rightX = 0, topY = 16, bottomY = 0;
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            if (face[y][x] !== faceColors.transparent) {
                leftX = Math.min(leftX, x);
                rightX = Math.max(rightX, x);
                topY = Math.min(topY, y);
                bottomY = Math.max(bottomY, y);
            }
        }
    }
    
    const width = rightX - leftX + 1;
    const height = bottomY - topY + 1;
    const centerX = Math.floor((leftX + rightX) / 2);
    const centerY = Math.floor((topY + bottomY) / 2);
    
    // Apply hair
    const femaleHairOptions = ['Short', 'Long', 'Long', 'Ponytail', 'Ponytail'];
    const hairStyle = isFemale
        ? femaleHairOptions[Math.floor(Math.random() * femaleHairOptions.length)]
        : hairPatterns[Math.floor(Math.random() * hairPatterns.length)];
    
    if (hairStyle === 'Short') {
        for (let y = topY - 2; y < topY + 2; y++) {
            for (let x = leftX; x <= rightX; x++) {
                if (y >= 0 && y < 16) face[y][x] = hairPalette.dark;
            }
        }
    } else if (hairStyle === 'Mohawk') {
        for (let y = topY - 3; y < topY + 1; y++) {
            if (y >= 0 && y < 16) {
                face[y][centerX - 1] = hairPalette.dark;
                face[y][centerX] = hairPalette.medium;
                face[y][centerX + 1] = hairPalette.dark;
            }
        }
    } else if (hairStyle === 'Long') {
        for (let y = topY - 2; y < bottomY; y++) {
            if (y >= 0 && y < 16) {
                if (leftX - 1 >= 0) face[y][leftX - 1] = hairPalette.dark;
                if (rightX + 1 < 16) face[y][rightX + 1] = hairPalette.dark;
            }
        }
        for (let x = leftX; x <= rightX; x++) {
            if (topY - 2 >= 0) face[topY - 2][x] = hairPalette.medium;
            if (topY - 1 >= 0) face[topY - 1][x] = hairPalette.dark;
        }
    } else if (hairStyle === 'Ponytail') {
        for (let x = leftX; x <= rightX; x++) {
            if (topY - 2 >= 0) face[topY - 2][x] = hairPalette.medium;
            if (topY - 1 >= 0) face[topY - 1][x] = hairPalette.dark;
        }
        const ponytailX = rightX + 1;
        if (ponytailX < 16) {
            for (let y = topY + 1; y < bottomY + 2 && y < 16; y++) {
                face[y][ponytailX] = hairPalette.dark;
            }
        }
    } else if (hairStyle === 'Bald') {
        // No hair
    }
    
    // Apply eyes
    const eyeTypes = ['dots', 'line', 'wide', 'small'];
    const eyeType = eyeTypes[Math.floor(Math.random() * eyeTypes.length)];
    const eyeColor = eyeColors[Math.floor(Math.random() * eyeColors.length)];
    
    const eyeY = topY + Math.floor(height * 0.4);
    const eyeSpacing = Math.max(2, Math.floor(width * 0.3));
    const leftEyeX = centerX - eyeSpacing;
    const rightEyeX = centerX + eyeSpacing;
    
    if (eyeType === 'dots') {
        if (eyeY >= 0 && eyeY < 16) {
            if (leftEyeX >= 0 && leftEyeX < 16 && face[eyeY][leftEyeX] !== faceColors.transparent) 
                face[eyeY][leftEyeX] = eyeColor;
            if (rightEyeX >= 0 && rightEyeX < 16 && face[eyeY][rightEyeX] !== faceColors.transparent) 
                face[eyeY][rightEyeX] = eyeColor;
        }
    } else if (eyeType === 'line') {
        if (eyeY >= 0 && eyeY < 16) {
            for (let i = -1; i <= 1; i++) {
                const lx = leftEyeX + i;
                const rx = rightEyeX + i;
                if (lx >= 0 && lx < 16 && face[eyeY][lx] !== faceColors.transparent) 
                    face[eyeY][lx] = eyeColor;
                if (rx >= 0 && rx < 16 && face[eyeY][rx] !== faceColors.transparent) 
                    face[eyeY][rx] = eyeColor;
            }
        }
    } else if (eyeType === 'wide') {
        if (eyeY >= 0 && eyeY < 16) {
            for (let i = -1; i <= 1; i++) {
                const lx = leftEyeX + i;
                const rx = rightEyeX + i;
                if (lx >= 0 && lx < 16 && face[eyeY][lx] !== faceColors.transparent) 
                    face[eyeY][lx] = eyeColor;
                if (rx >= 0 && rx < 16 && face[eyeY][rx] !== faceColors.transparent) 
                    face[eyeY][rx] = eyeColor;
            }
        }
        if (eyeY + 1 >= 0 && eyeY + 1 < 16) {
            if (leftEyeX >= 0 && leftEyeX < 16 && face[eyeY + 1][leftEyeX] !== faceColors.transparent) 
                face[eyeY + 1][leftEyeX] = eyeColor;
            if (rightEyeX >= 0 && rightEyeX < 16 && face[eyeY + 1][rightEyeX] !== faceColors.transparent) 
                face[eyeY + 1][rightEyeX] = eyeColor;
        }
    } else if (eyeType === 'small') {
        if (eyeY >= 0 && eyeY < 16) {
            if (leftEyeX >= 0 && leftEyeX < 16 && face[eyeY][leftEyeX] !== faceColors.transparent) 
                face[eyeY][leftEyeX] = skinPalette.shadow;
            if (rightEyeX >= 0 && rightEyeX < 16 && face[eyeY][rightEyeX] !== faceColors.transparent) 
                face[eyeY][rightEyeX] = skinPalette.shadow;
        }
    }
    
    // Apply eyebrows (thinner for female)
    const browY = eyeY - 1;
    if (browY >= 0 && browY < 16) {
        const browRange = isFemale ? [0] : [-1, 0, 1];
        for (const i of browRange) {
            const lx = leftEyeX + i;
            const rx = rightEyeX + i;
            if (lx >= 0 && lx < 16 && face[browY][lx] !== faceColors.transparent) {
                face[browY][lx] = skinPalette.shadow;
            }
            if (rx >= 0 && rx < 16 && face[browY][rx] !== faceColors.transparent) {
                face[browY][rx] = skinPalette.shadow;
            }
        }
    }
    
    // Apply nose
    if (face[centerY] && face[centerY][centerX] !== faceColors.transparent) {
        face[centerY][centerX] = skinPalette.shadow;
    }
    
    // Apply mouth
    const mouthY = topY + Math.floor(height * 0.75);
    const mouthColor = isFemale ? faceColors.mouth_female : faceColors.mouth_medium;
    const mouthType = Math.random();
    if (mouthType < 0.3) {
        // Small mouth
        if (mouthY >= 0 && mouthY < 16 && centerX >= 0 && centerX < 16 && face[mouthY][centerX] !== faceColors.transparent) {
            face[mouthY][centerX] = mouthColor;
        }
    } else if (mouthType < 0.7) {
        // Smile
        for (let i = 0; i < 4; i++) {
            const x = centerX - 2 + i;
            if (mouthY >= 0 && mouthY < 16 && x >= 0 && x < 16 && face[mouthY][x] !== faceColors.transparent) {
                face[mouthY][x] = mouthColor;
            }
        }
    } else {
        // Open mouth
        for (let i = 0; i < 3; i++) {
            const x = centerX - 1 + i;
            if (mouthY >= 0 && mouthY < 16 && x >= 0 && x < 16 && face[mouthY][x] !== faceColors.transparent) {
                face[mouthY][x] = i === 1 ? faceColors.mouth_interior_dark : mouthColor;
            }
        }
    }
    
    // Convert to canvas
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = 16;
    faceCanvas.height = 16;
    const faceCtx = faceCanvas.getContext('2d', { willReadFrequently: true });
    faceCtx.imageSmoothingEnabled = false;
    
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const color = face[y][x];
            if (color !== faceColors.transparent) {
                faceCtx.fillStyle = color;
                faceCtx.fillRect(x, y, 1, 1);
            }
        }
    }
    
    // Return the canvas, skin palette, and gender
    return { canvas: faceCanvas, palette: skinPalette, isFemale };
}

// Export for ES module use
export { generateFaceCanvas, faceColors, skinPalettes, hairPalettes, hairPatterns, eyeColors };
export default generateFaceCanvas;
