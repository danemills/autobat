/**
 * Face Modal Handler
 * Manages the face generator modal UI
 */

import { generateFaceCanvas } from '../faceGenerator.js';

export function initFaceModal() {
    const openBtn = document.getElementById('openFaceGenBtn');
    const modal = document.getElementById('faceGenModal');
    const closeBtn = document.getElementById('closeFaceGenBtn');
    const genBtn = document.getElementById('generateFaceBtn');
    const canvas = document.getElementById('faceGenCanvas');
    
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    
    function drawFaceToCanvas() {
        const result = generateFaceCanvas();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // Draw 16x16 face at 8x scale (128x128)
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(result.canvas, 0, 0, 128, 128);
    }
    
    if (openBtn && modal) {
        openBtn.addEventListener('click', () => {
            modal.style.display = 'block';
            drawFaceToCanvas();
        });
    }
    
    if (closeBtn && modal) {
        closeBtn.addEventListener('click', () => {
            modal.style.display = 'none';
        });
    }
    
    if (genBtn) {
        genBtn.addEventListener('click', drawFaceToCanvas);
    }
    
    // Close on outside click
    if (modal && openBtn) {
        window.addEventListener('mousedown', (e) => {
            if (modal.style.display === 'block' && 
                !modal.contains(e.target) && 
                e.target !== openBtn) {
                modal.style.display = 'none';
            }
        });
    }
}

export default initFaceModal;
