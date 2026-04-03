// Centralized animator using requestAnimationFrame
// Keeps a list of active animations, updates them each frame,
// calls the main `render()` once per frame, and draws overlay
// visuals provided by animations.
(function(global){
    const animations = [];
    let running = false;
    let pendingRender = false; // when true, ensure at least one render happens even if no animations

    function tick(ts) {
        // If there are no animations and no pending render request, stop the loop
        if (animations.length === 0 && !pendingRender) {
            running = false;
            return;
        }

        // Update animations; animations signal completion by returning true
        for (let i = 0; i < animations.length; i++) {
            try {
                const done = animations[i].update(ts);
                animations[i]._done = !!done;
            } catch (err) {
                console.error('Animator update error', err);
                animations[i]._done = true;
            }
        }

        // Call the shared render once per frame (if available)
        try {
            if (typeof render === 'function') render();
        } catch (err) {
            console.error('Animator render error', err);
        }

        // Clear any pending one-shot render request after calling render
        pendingRender = false;

        // Draw overlays after the main render
        try {
            const canvas = global.document && global.document.getElementById && global.document.getElementById('gameCanvas');
            if (canvas) {
                const ctx = canvas.getContext('2d');
                for (let i = 0; i < animations.length; i++) {
                    const a = animations[i];
                    if (typeof a.draw === 'function') {
                        try { a.draw(ctx); } catch (err) { console.error('Animator draw error', err); }
                    }
                }
            }
        } catch (err) {
            console.error('Animator overlay draw error', err);
        }

        // Remove completed animations
        for (let i = animations.length - 1; i >= 0; i--) {
            if (animations[i]._done) animations.splice(i, 1);
        }

        // Schedule next frame if still have animations or a pending render
        if (animations.length > 0 || pendingRender) {
            requestAnimationFrame(tick);
        } else {
            running = false;
        }
    }

    const Animator = {
        add(anim) {
            // anim must provide update(ts) -> boolean(done) and optionally draw(ctx)
            animations.push(anim);
            if (!running) {
                running = true;
                requestAnimationFrame(tick);
            }
        },
        requestRender() {
            // Schedule a one-shot render on next frame (or keep loop running)
            pendingRender = true;
            if (!running) {
                running = true;
                requestAnimationFrame(tick);
            }
        },
        clear() {
            animations.length = 0;
        },
        isRunning() { return running; }
    };

    global.Animator = Animator;
})(window);
