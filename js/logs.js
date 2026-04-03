// Batched log buffer to reduce DOM churn from frequent `addLog` calls
(function(window){
    const buffer = [];
    let scheduled = false;

    // Safe reference to original (if any); we override global addLog below
    const originalAddLog = window.addLog || function(message, type) {
        const content = document.querySelector('#battleLog .battle-log-content') || document.getElementById('battleLog');
        if (!content) return;
        const entry = document.createElement('div');
        entry.className = 'log-entry';
        if (type === 'player') entry.classList.add('log-player');
        if (type === 'enemy') entry.classList.add('log-enemy');
        if (type === 'damage') entry.classList.add('log-damage');
        entry.innerHTML = message;
        content.appendChild(entry);
        if (content) content.scrollTop = content.scrollHeight;
    };








})(window);
// Floating pop-up message system for kill and win/lose events

(function(window){
    function showFloatingMessage(msg, type, opts) {
        // opts: {side: 'left'|'right'}
        let side = (opts && opts.side) || (type === 'damage' ? 'left' : 'right');
        const container = document.getElementById('floatingMessages');
        if (!container) {
            console.warn('Floating message container not found');
            return;
        }
        // Set container side class
        container.classList.remove('left', 'right');
        container.classList.add(side);
        const el = document.createElement('div');
        el.className = 'floating-message';
        if (type) el.classList.add('msg-' + type);
        el.innerHTML = msg;
        el.style.fontSize = '18px';
        el.style.padding = '7px 18px';
        el.style.position = 'absolute';
        el.style.top = '0';
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.4s, transform 0.4s';
        // Insert at top
        if (container.firstChild) {
            container.insertBefore(el, container.firstChild);
        } else {
            container.appendChild(el);
        }
        // Stack messages downward and dim older ones
        // Only show up to 10 messages, remove older
        const messages = Array.from(container.children);
        messages.slice(10).forEach(msgEl => msgEl.remove());
        const visibleMessages = messages.slice(0, 10);
        // Progressive dimming: each message is dimmer than the one above
        const minOpacity = 0.18;
        const maxOpacity = 1.0;
        const secondOpacity = 0.32; // Second message is much dimmer than the first
        const restSteps = visibleMessages.length > 2 ? visibleMessages.length - 2 : 1;
        visibleMessages.forEach((msgEl, i) => {
            msgEl.style.transform = `translateY(${i * 28}px)`;
            let opacity;
            if (i === 0) {
                opacity = maxOpacity;
            } else if (i === 1) {
                opacity = secondOpacity;
            } else {
                // Fade the rest incrementally from secondOpacity to minOpacity
                opacity = secondOpacity - ((i - 1) * (secondOpacity - minOpacity) / restSteps);
            }
            msgEl.style.opacity = opacity.toFixed(2);
        });
        // Fade in
        setTimeout(() => {
            el.style.opacity = '1';
        }, 30);
        // No auto-fade or removal; messages persist until replaced by new ones
    }

    window.showFloatingMessage = showFloatingMessage;
})(window);
