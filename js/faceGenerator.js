// Face Generation System — 32x32 pixel art faces

const S = 32; // canvas size
const T = 'rgba(0,0,0,0)'; // transparent sentinel

const faceColors = {
    transparent: T,
    skin1_light: '#ffdbcf', skin1_medium: '#fdbcb4', skin1_dark: '#e6a599', skin1_shadow: '#d19487',
    skin2_light: '#f9d3b6', skin2_medium: '#f4c2a1', skin2_dark: '#dfab8c', skin2_shadow: '#ca9a7a',
    skin3_light: '#f1c99f', skin3_medium: '#e6b88a', skin3_dark: '#d1a375', skin3_shadow: '#bc9263',
    skin4_light: '#e9b689', skin4_medium: '#d4a574', skin4_dark: '#bf905f', skin4_shadow: '#aa7f4d',
    skin5_light: '#dda682', skin5_medium: '#c8956d', skin5_dark: '#b38058', skin5_shadow: '#9e6f46',
    skin6_light: '#c59e6c', skin6_medium: '#b08d57', skin6_dark: '#9b7842', skin6_shadow: '#86632d',
    skin7_light: '#a26639', skin7_medium: '#8d5524', skin7_dark: '#78440f', skin7_shadow: '#633300',
    skin8_light: '#805538', skin8_medium: '#6b4423', skin8_dark: '#56330e', skin8_shadow: '#412200',
    hair1_h: '#a0522d', hair1_m: '#8b4513', hair1_s: '#654321',
    hair2_h: '#c8a060', hair2_m: '#b08030', hair2_s: '#8b6020',
    hair3_h: '#5a3f2d', hair3_m: '#3e2419', hair3_s: '#2a1810',
    hair4_h: '#ffff99', hair4_m: '#ffd700', hair4_s: '#daa520',
    hair5_h: '#ff9999', hair5_m: '#ff5555', hair5_s: '#cc2222',
    hair6_h: '#cccccc', hair6_m: '#999999', hair6_s: '#666666',
    eyeWhite: '#ffffff',
    eye_black: '#111111', eye_brown: '#654321', eye_blue: '#3a7fd5',
    eye_green: '#3a8c3a', eye_gray: '#708090', eye_amber: '#cc8800',
    mouth_line: '#8b4545',
    mouth_interior: '#4a2525',
    mouth_teeth: '#f0f0e8',
    scar: '#cc8888',
};

const skinPalettes = [
    { light: faceColors.skin1_light, medium: faceColors.skin1_medium, dark: faceColors.skin1_dark, shadow: faceColors.skin1_shadow },
    { light: faceColors.skin2_light, medium: faceColors.skin2_medium, dark: faceColors.skin2_dark, shadow: faceColors.skin2_shadow },
    { light: faceColors.skin3_light, medium: faceColors.skin3_medium, dark: faceColors.skin3_dark, shadow: faceColors.skin3_shadow },
    { light: faceColors.skin4_light, medium: faceColors.skin4_medium, dark: faceColors.skin4_dark, shadow: faceColors.skin4_shadow },
    { light: faceColors.skin5_light, medium: faceColors.skin5_medium, dark: faceColors.skin5_dark, shadow: faceColors.skin5_shadow },
    { light: faceColors.skin6_light, medium: faceColors.skin6_medium, dark: faceColors.skin6_dark, shadow: faceColors.skin6_shadow },
    { light: faceColors.skin7_light, medium: faceColors.skin7_medium, dark: faceColors.skin7_dark, shadow: faceColors.skin7_shadow },
    { light: faceColors.skin8_light, medium: faceColors.skin8_medium, dark: faceColors.skin8_dark, shadow: faceColors.skin8_shadow },
];

const hairPalettes = [
    { dark: faceColors.hair1_s, medium: faceColors.hair1_m, highlight: faceColors.hair1_h },
    { dark: faceColors.hair2_s, medium: faceColors.hair2_m, highlight: faceColors.hair2_h },
    { dark: faceColors.hair3_s, medium: faceColors.hair3_m, highlight: faceColors.hair3_h },
    { dark: faceColors.hair4_s, medium: faceColors.hair4_m, highlight: faceColors.hair4_h },
    { dark: faceColors.hair5_s, medium: faceColors.hair5_m, highlight: faceColors.hair5_h },
    { dark: faceColors.hair6_s, medium: faceColors.hair6_m, highlight: faceColors.hair6_h },
];

const hairPatterns = ['Short', 'Mohawk', 'Long', 'Bald', 'Wavy', 'Buzz'];

const eyeColors = [
    faceColors.eye_black, faceColors.eye_brown, faceColors.eye_blue,
    faceColors.eye_green, faceColors.eye_gray, faceColors.eye_amber,
];

function rnd(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

export function generateFaceCanvas() {
    const face = Array.from({ length: S }, () => Array(S).fill(T));

    const skinPalette = rnd(skinPalettes);
    const hairPalette = rnd(hairPalettes);
    const eyeColor    = rnd(eyeColors);

    const set    = (y, x, c) => { if (y >= 0 && y < S && x >= 0 && x < S) face[y][x] = c; };
    const isSkin = (y, x)    => y >= 0 && y < S && x >= 0 && x < S && face[y][x] !== T;

    // Face shape
    const cx = 16;
    let topY, botY, leftX, rightX;

    const shape = rnd(['round', 'square', 'oval', 'wide', 'angular', 'heart']);
    switch (shape) {
        case 'round': {
            const [rx, ry, fy] = [8, 10, 16];
            for (let y = 0; y < S; y++)
                for (let x = 0; x < S; x++) {
                    const dx = x - cx, dy = y - fy;
                    if (dx*dx/(rx*rx) + dy*dy/(ry*ry) <= 1) set(y, x, skinPalette.light);
                }
            [topY, botY, leftX, rightX] = [fy - ry, fy + ry, cx - rx, cx + rx];
            break;
        }
        case 'square': {
            for (let y = 5; y <= 26; y++)
                for (let x = 8; x <= 24; x++) set(y, x, skinPalette.light);
            [topY, botY, leftX, rightX] = [5, 26, 8, 24];
            break;
        }
        case 'oval': {
            const [rx, ry, fy] = [6, 12, 16];
            for (let y = 0; y < S; y++)
                for (let x = 0; x < S; x++) {
                    const dx = x - cx, dy = y - fy;
                    if (dx*dx/(rx*rx) + dy*dy/(ry*ry) <= 1) set(y, x, skinPalette.light);
                }
            [topY, botY, leftX, rightX] = [fy - ry, fy + ry, cx - rx, cx + rx];
            break;
        }
        case 'wide': {
            const [rx, ry, fy] = [11, 8, 16];
            for (let y = 0; y < S; y++)
                for (let x = 0; x < S; x++) {
                    const dx = x - cx, dy = y - fy;
                    if (dx*dx/(rx*rx) + dy*dy/(ry*ry) <= 1) set(y, x, skinPalette.light);
                }
            [topY, botY, leftX, rightX] = [fy - ry, fy + ry, cx - rx, cx + rx];
            break;
        }
        case 'angular': {
            for (let y = 5; y <= 27; y++) {
                const t = (y - 5) / 22;
                const w = t < 0.5
                    ? Math.round(3 + (9 - 3) * (t / 0.5))
                    : Math.round(9 + (3 - 9) * ((t - 0.5) / 0.5));
                for (let x = cx - w; x <= cx + w; x++) set(y, x, skinPalette.light);
            }
            [topY, botY, leftX, rightX] = [5, 27, cx - 9, cx + 9];
            break;
        }
        case 'heart': {
            for (let y = 4; y <= 26; y++) {
                const t = (y - 4) / 22;
                const w = t < 0.35
                    ? Math.round(6 + (t / 0.35) * 5)
                    : Math.round(11 * (1 - (t - 0.35) / 0.65));
                for (let x = cx - w; x <= cx + w; x++) set(y, x, skinPalette.light);
            }
            [topY, botY, leftX, rightX] = [4, 26, cx - 11, cx + 11];
            break;
        }
    }

    const faceH = botY - topY;
    const faceW = rightX - leftX;
    const fcx   = Math.round((leftX + rightX) / 2);

    // Shading — bottom gradient + side edge darkening
    const shadeStart = topY + Math.floor(faceH * 0.55);
    for (let y = shadeStart; y <= botY; y++) {
        const t = (y - shadeStart) / Math.max(1, botY - shadeStart);
        for (let x = 0; x < S; x++)
            if (isSkin(y, x)) face[y][x] = t > 0.6 ? skinPalette.shadow : skinPalette.dark;
    }
    for (let y = topY; y <= botY; y++) {
        let L = -1, R = -1;
        for (let x = 0; x < S; x++) { if (isSkin(y, x)) { if (L < 0) L = x; R = x; } }
        if (L >= 0) { set(y, L, skinPalette.shadow); if (isSkin(y, L + 1)) set(y, L + 1, skinPalette.medium); }
        if (R >= 0 && R !== L) { set(y, R, skinPalette.shadow); if (isSkin(y, R - 1)) set(y, R - 1, skinPalette.medium); }
    }

    // Hair
    const hairStyle = rnd(hairPatterns);
    switch (hairStyle) {
        case 'Short':
            for (let y = topY - 3; y <= topY + 1; y++)
                for (let x = leftX - 1; x <= rightX + 1; x++)
                    if (y >= 0 && x >= 0 && x < S && (!isSkin(y, x) || y <= topY))
                        set(y, x, hairPalette.dark);
            for (let x = fcx - 2; x <= fcx + 2; x++) if (topY - 2 >= 0) set(topY - 2, x, hairPalette.highlight);
            break;
        case 'Mohawk':
            for (let x = leftX; x <= rightX; x++) {
                set(topY,     x, hairPalette.dark);
                set(topY - 1, x, hairPalette.medium);
            }
            for (let y = topY - 8; y < topY; y++) {
                if (y < 0) continue;
                set(y, fcx - 1, hairPalette.dark);
                set(y, fcx,     hairPalette.highlight);
                set(y, fcx + 1, hairPalette.dark);
            }
            break;
        case 'Long':
            for (let y = topY - 3; y <= topY; y++)
                for (let x = leftX; x <= rightX; x++)
                    if (y >= 0) set(y, x, y === topY - 3 ? hairPalette.medium : hairPalette.dark);
            for (let y = topY; y <= botY - 2; y++) {
                if (leftX - 2 >= 0) set(y, leftX - 2, hairPalette.dark);
                if (leftX - 1 >= 0) set(y, leftX - 1, hairPalette.medium);
                if (rightX + 2 < S) set(y, rightX + 2, hairPalette.dark);
                if (rightX + 1 < S) set(y, rightX + 1, hairPalette.medium);
            }
            break;
        case 'Buzz':
            for (let y = topY - 2; y <= topY; y++)
                for (let x = leftX; x <= rightX; x++)
                    if (y >= 0 && (x + y) % 2 === 0) set(y, x, hairPalette.dark);
            break;
        case 'Wavy':
            for (let y = topY - 5; y <= topY + 1; y++)
                for (let x = leftX - 1; x <= rightX + 1; x++) {
                    if (y < 0 || x < 0 || x >= S) continue;
                    const wave = Math.round(Math.sin(x * 0.9) * 2);
                    if (y + wave <= topY + 1) set(y, x, hairPalette.dark);
                }
            for (let x = fcx - 3; x <= fcx + 3; x++) if (topY - 3 >= 0) set(topY - 3, x, hairPalette.highlight);
            break;
        // Bald: nothing
    }

    // Eyes
    const eyeY       = topY + Math.floor(faceH * 0.38);
    const eyeSpacing = Math.max(3, Math.floor(faceW * 0.28));
    const lEx = fcx - eyeSpacing - 1;
    const rEx = fcx + eyeSpacing - 1;

    const eyeType = rnd(['normal', 'squint', 'wide', 'almond', 'sleepy']);
    const drawEye = (ey, ex) => {
        switch (eyeType) {
            case 'normal':
                set(ey,     ex,     eyeColor);
                set(ey,     ex + 1, faceColors.eyeWhite);
                set(ey + 1, ex,     eyeColor);
                set(ey + 1, ex + 1, eyeColor);
                break;
            case 'squint':
                set(ey, ex - 1, eyeColor);
                set(ey, ex,     eyeColor);
                set(ey, ex + 1, eyeColor);
                break;
            case 'wide':
                if (isSkin(ey - 1, ex))     set(ey - 1, ex,     faceColors.eyeWhite);
                if (isSkin(ey - 1, ex + 1)) set(ey - 1, ex + 1, faceColors.eyeWhite);
                if (isSkin(ey,     ex - 1)) set(ey,     ex - 1, faceColors.eyeWhite);
                set(ey, ex,     eyeColor);
                set(ey, ex + 1, eyeColor);
                if (isSkin(ey,     ex + 2)) set(ey,     ex + 2, faceColors.eyeWhite);
                if (isSkin(ey + 1, ex))     set(ey + 1, ex,     faceColors.eyeWhite);
                if (isSkin(ey + 1, ex + 1)) set(ey + 1, ex + 1, faceColors.eyeWhite);
                break;
            case 'almond':
                if (isSkin(ey,     ex - 1)) set(ey,     ex - 1, faceColors.eyeWhite);
                set(ey, ex,     eyeColor);
                set(ey, ex + 1, eyeColor);
                if (isSkin(ey,     ex + 2)) set(ey,     ex + 2, faceColors.eyeWhite);
                if (isSkin(ey - 1, ex))     set(ey - 1, ex,     faceColors.eyeWhite);
                if (isSkin(ey - 1, ex + 1)) set(ey - 1, ex + 1, faceColors.eyeWhite);
                break;
            case 'sleepy':
                set(ey,     ex,     eyeColor);
                set(ey,     ex + 1, eyeColor);
                set(ey - 1, ex,     skinPalette.shadow);
                set(ey - 1, ex + 1, skinPalette.shadow);
                break;
        }
    };

    drawEye(eyeY, lEx);
    drawEye(eyeY, rEx);

    // Eyebrows
    const browY     = eyeY - 2;
    const browStyle = rnd(['flat', 'arched', 'thin', 'furrowed']);
    const browColor = hairPalette.dark;

    const drawBrow = (by, bx, m) => {
        switch (browStyle) {
            case 'flat':
                for (let i = -2; i <= 2; i++) if (isSkin(by, bx + i)) set(by, bx + i, browColor);
                break;
            case 'arched':
                if (isSkin(by + 1, bx - 2 * m)) set(by + 1, bx - 2 * m, browColor);
                if (isSkin(by,     bx - m))      set(by,     bx - m,     browColor);
                if (isSkin(by - 1, bx))          set(by - 1, bx,         browColor);
                if (isSkin(by,     bx + m))      set(by,     bx + m,     browColor);
                if (isSkin(by + 1, bx + 2 * m)) set(by + 1, bx + 2 * m, browColor);
                break;
            case 'thin':
                for (let i = -1; i <= 1; i++) if (isSkin(by, bx + i)) set(by, bx + i, browColor);
                break;
            case 'furrowed':
                if (isSkin(by + 1, bx - 2 * m)) set(by + 1, bx - 2 * m, browColor);
                if (isSkin(by + 1, bx - m))     set(by + 1, bx - m,     browColor);
                if (isSkin(by,     bx))          set(by,     bx,         browColor);
                if (isSkin(by - 1, bx + m))     set(by - 1, bx + m,     browColor);
                if (isSkin(by - 1, bx + 2 * m)) set(by - 1, bx + 2 * m, browColor);
                break;
        }
    };

    drawBrow(browY, lEx + 1,  1);
    drawBrow(browY, rEx + 1, -1);

    // Nose
    const noseY   = topY + Math.floor(faceH * 0.55);
    const noseType = rnd(['dot', 'button', 'wide', 'pointed']);
    switch (noseType) {
        case 'dot':
            set(noseY, fcx, skinPalette.shadow);
            break;
        case 'button':
            set(noseY, fcx - 1, skinPalette.shadow);
            set(noseY, fcx + 1, skinPalette.shadow);
            break;
        case 'wide':
            set(noseY,     fcx - 2, skinPalette.shadow);
            set(noseY,     fcx,     skinPalette.dark);
            set(noseY,     fcx + 2, skinPalette.shadow);
            set(noseY - 1, fcx,     skinPalette.medium);
            break;
        case 'pointed':
            set(noseY - 1, fcx,     skinPalette.dark);
            set(noseY,     fcx - 1, skinPalette.shadow);
            set(noseY,     fcx + 1, skinPalette.shadow);
            break;
    }

    // Mouth
    const mouthY    = topY + Math.floor(faceH * 0.75);
    const mouthType = rnd(['smile', 'grin', 'open', 'smirk', 'frown', 'neutral']);
    switch (mouthType) {
        case 'smile':
            for (let i = -2; i <= 2; i++) if (isSkin(mouthY, fcx + i)) set(mouthY, fcx + i, faceColors.mouth_line);
            set(mouthY + 1, fcx - 3, skinPalette.shadow);
            set(mouthY + 1, fcx + 3, skinPalette.shadow);
            break;
        case 'grin':
            for (let i = -3; i <= 3; i++) if (isSkin(mouthY,     fcx + i)) set(mouthY,     fcx + i, faceColors.mouth_line);
            for (let i = -2; i <= 2; i++) if (isSkin(mouthY + 1, fcx + i)) set(mouthY + 1, fcx + i, faceColors.mouth_teeth);
            break;
        case 'open':
            for (let i = -2; i <= 2; i++) if (isSkin(mouthY,     fcx + i)) set(mouthY,     fcx + i, faceColors.mouth_line);
            for (let i = -1; i <= 1; i++) if (isSkin(mouthY + 1, fcx + i)) set(mouthY + 1, fcx + i, faceColors.mouth_interior);
            break;
        case 'smirk':
            set(mouthY, fcx - 2, skinPalette.shadow);
            for (let i = -1; i <= 2; i++) if (isSkin(mouthY, fcx + i)) set(mouthY, fcx + i, faceColors.mouth_line);
            set(mouthY - 1, fcx + 3, skinPalette.shadow);
            break;
        case 'frown':
            for (let i = -2; i <= 2; i++) if (isSkin(mouthY, fcx + i)) set(mouthY, fcx + i, faceColors.mouth_line);
            set(mouthY - 1, fcx - 3, skinPalette.shadow);
            set(mouthY - 1, fcx + 3, skinPalette.shadow);
            break;
        case 'neutral':
            for (let i = -1; i <= 1; i++) if (isSkin(mouthY, fcx + i)) set(mouthY, fcx + i, faceColors.mouth_line);
            break;
    }

    // Beard / stubble (30% chance)
    if (Math.random() < 0.3) {
        const beardColor = hairPalette.dark;
        const beardStart = mouthY + 2;
        if (Math.random() < 0.5) {
            for (let y = beardStart; y <= Math.min(beardStart + 4, botY - 1); y++)
                for (let x = fcx - 5; x <= fcx + 5; x++)
                    if (isSkin(y, x) && Math.random() < 0.35) set(y, x, beardColor);
        } else {
            for (let y = beardStart; y <= botY - 1; y++)
                for (let x = leftX + 1; x <= rightX - 1; x++)
                    if (isSkin(y, x) && (x + y) % 2 === 0) set(y, x, beardColor);
        }
    }

    // Freckles (20% chance)
    if (Math.random() < 0.2) {
        for (let i = 0; i < 8; i++) {
            const fx = fcx + Math.floor(Math.random() * 12) - 6;
            const fy = eyeY + 2 + Math.floor(Math.random() * 4);
            if (isSkin(fy, fx)) set(fy, fx, skinPalette.shadow);
        }
    }

    // Scar (10% chance)
    if (Math.random() < 0.1) {
        const sx = leftX + 2 + Math.floor(Math.random() * Math.max(1, faceW - 4));
        const sy = eyeY + Math.floor(Math.random() * 5) - 2;
        for (let i = 0; i < 4; i++) if (isSkin(sy + i, sx)) set(sy + i, sx, faceColors.scar);
    }

    // Render to canvas
    const canvas = document.createElement('canvas');
    canvas.width  = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const c = face[y][x];
            if (c !== T) {
                ctx.fillStyle = c;
                ctx.fillRect(x, y, 1, 1);
            }
        }
    }

    return { canvas, palette: skinPalette };
}

export { faceColors, skinPalettes, hairPalettes, hairPatterns, eyeColors };
export default generateFaceCanvas;
