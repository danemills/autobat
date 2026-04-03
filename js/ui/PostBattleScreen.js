/**
 * PostBattleScreen
 * Shown after every battle.  Victory path → item reward + shop → next fight.
 * Defeat path → run summary → start new run.
 * Styled to match the existing game UI (dark panels, green accents, Inter font).
 */

import { ITEM_DEFS } from '../config/itemDatabase.js';

const OVERLAY_ID = 'post-battle-screen';

// ── Style tokens (derived from COLORS in gameConfig.js) ──────────────────────
// Grid palette: bg=#080808  neutral=#2e2e2e  player-zone=#2a3a5a  enemy-zone=#6a3a3a  grid-line=#666
const PANEL_BG  = '#090909';
const BORDER    = '1px solid #353a44';        // grid-line gray
const FONT      = "'Inter','Segoe UI',Arial,sans-serif";
const TEXT      = '#c4c8d0';                  // cool off-white
const ACCENT    = '#5580cc';                  // desaturated player-team blue
const ENEMY_COL = '#cc4444';                  // enemy-team, slightly muted
const MUTED     = '#52555c';                  // grid-line gray
const DIVIDER   = '1px solid #1e2228';        // very subtle cool separator

export class PostBattleScreen {
    constructor() {
        this._el = null;
        this._selectedItemId = null; // tracks which inventory item is selected to equip
    }

    // ── Public API ──────────────────────────────────────────────────────

    showVictory() {
        // Quick Battle mode: skip all roguelike progression mutations
        if (window._quickBattleMode) {
            this._buildQuickBattleResult(true);
            return;
        }
        const rs = window.runState;
        const isBoss  = !!(rs?.isRunActive && rs.isBossRound?.());
        const isElite = !!(rs?.isRunActive && rs.isEliteRound?.());
        const pts = rs.pointsForRound();
        const bonusPts = rs?.milestoneBonus?.() ?? 0;
        // Award XP and check for level-up BEFORE advancing round
        const xpGained  = rs.xpForRound();
        const levelsUp  = rs.addXP(xpGained);
        const newLevel  = rs.level;
        rs.addPoints(pts);
        if (bonusPts) rs.addPoints(bonusPts);
        rs.advanceRound();
        // Sync global budget immediately
        window.ENEMY_BUDGET = rs.spendablePoints;
        if (window.gameState) window.gameState.availablePoints = rs.spendablePoints;
        window.updateLeftPtsDisplay?.();

        // Accumulate this battle's per-fighter stats into run-total on each Fighter object
        const _bs = window.battleStats;
        if (_bs?.playerFighters) {
            for (const fighter of (rs.permanentRoster ?? [])) {
                const bfd = _bs.playerFighters[fighter.name];
                if (!bfd) continue;
                if (!fighter.runStats) {
                    fighter.runStats = { attacksAttempted:0, attacksHit:0, attacksMissed:0, damageDone:0, damageReceived:0, kills:0, terrainDamage:0, battlesPlayed:0, battlesSurvived:0 };
                }
                fighter.runStats.attacksAttempted += (bfd.attacksAttempted ?? 0);
                fighter.runStats.attacksHit       += (bfd.attacksHit       ?? 0);
                fighter.runStats.attacksMissed    += (bfd.attacksMissed    ?? 0);
                fighter.runStats.damageDone       += (bfd.damageDone       ?? 0);
                fighter.runStats.damageReceived   += (bfd.damageReceived   ?? 0);
                fighter.runStats.kills            += (bfd.kills            ?? 0);
                fighter.runStats.terrainDamage    += (bfd.terrainDamage    ?? 0);
                fighter.runStats.battlesPlayed    += 1;
                if (bfd.survived) fighter.runStats.battlesSurvived += 1;
            }
        }

        // ── Performance bonus ──────────────────────────────────────────
        const perfBreakdown = (() => {
            const bs = window.battleStats;
            if (!bs || bs.totalTurns <= 0) return { hp:0, eff:0, survival:0, flawless:0, total:0 };
            const roster = rs.permanentRoster ?? [];

            // HP Retention (0–2): average hp% of survivors
            const survivors = roster.filter(f => bs.playerFighters?.[f.name]?.survived);
            const avgHpPct = survivors.length > 0
                ? survivors.reduce((sum, f) => sum + Math.min(1, f.stats.hp / Math.max(1, f.stats.maxHp)), 0) / survivors.length
                : 0;
            const hpBonus = Math.round(avgHpPct * 2);

            // Efficiency (0–2): team damage per turn per starting fighter
            const dpt = bs.teamDamageDealt / bs.totalTurns / Math.max(1, bs.startingPlayerCount);
            const effBonus = Math.min(2, Math.floor(dpt));

            // Survival (0–1): % of team that survived
            const survivePct = 1 - (bs.alliesLost / Math.max(1, bs.startingPlayerCount));
            const survivalBonus = Math.round(Math.max(0, survivePct));

            // Flawless (0 or +1): zero deaths
            const flawlessBonus = bs.alliesLost === 0 ? 1 : 0;

            const total = hpBonus + effBonus + survivalBonus + flawlessBonus;
            return { hp: hpBonus, eff: effBonus, survival: survivalBonus, flawless: flawlessBonus, total };
        })();
        if (perfBreakdown.total > 0) rs.addPoints(perfBreakdown.total);

        this._build('victory', pts, { isBoss, isElite, bonusPts, xpGained, levelsUp, newLevel, perfBreakdown });
        this._el.style.display = 'flex';
    }

    showDefeat() {
        // Quick Battle mode: show simplified result without roguelike prompts
        if (window._quickBattleMode) {
            this._buildQuickBattleResult(false);
            return;
        }
        this._build('defeat', 0);
        this._el.style.display = 'flex';
    }

    hide() {
        if (this._el) this._el.style.display = 'none';
    }

    // ── Quick Battle result screen ──────────────────────────────────────

    _buildQuickBattleResult(won) {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        const bs = window.battleStats;
        const playerFighters = window._quickBattlePlayerFighters ?? window.gameState?.playerTeam ?? [];

        const topPad = Math.round(Math.max(5, 18 - (playerFighters.length - 1) * 2.2)) + 'vh';

        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:fixed', 'inset:0', 'z-index:20000',
            'background:rgba(0,0,0,0.6)',
            'display:flex', 'align-items:flex-start', 'justify-content:center',
            `padding-top:${topPad}`, 'box-sizing:border-box',
        ].join(';');
        document.body.appendChild(backdrop);

        const overlay = document.createElement('div');
        overlay.style.cssText = [
            `background:${PANEL_BG}`,
            `border:${BORDER}`,
            'padding:16px 18px',
            'display:flex', 'flex-direction:column', 'gap:12px',
            'max-width:1120px', 'width:98%',
            'max-height:92vh', 'overflow-y:auto',
            `font-family:${FONT}`,
            'border-radius:2px',
        ].join(';');
        backdrop.appendChild(overlay);
        this._el = backdrop;

        const titleColor = won ? ACCENT : ENEMY_COL;
        const titleText  = won ? 'Victory' : 'Defeat';

        overlay.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
                <span style="color:${titleColor};font-size:14px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">${titleText}</span>
                <span style="color:${MUTED};font-size:10px;">Quick Battle &nbsp;·&nbsp; ${bs?.totalTurns ?? 0} turns</span>
            </div>
            <div style="border-bottom:${DIVIDER};"></div>
        `);

        // Two-column body
        const columns = document.createElement('div');
        columns.style.cssText = 'display:flex;flex-direction:row;gap:18px;align-items:flex-start;';
        overlay.appendChild(columns);

        // Left: per-fighter stats (read-only roster cards)
        const leftCol = document.createElement('div');
        leftCol.style.cssText = 'flex:2;min-width:0;display:flex;flex-direction:column;gap:6px;';
        columns.appendChild(leftCol);
        leftCol.insertAdjacentHTML('beforeend',
            `<div style="font-size:9px;color:${MUTED};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;padding-bottom:4px;border-bottom:${DIVIDER};">Player Team</div>`);

        playerFighters.forEach(f => {
            const wrapper = document.createElement('div');
            wrapper.style.cssText = 'display:flex;flex-direction:row;align-items:stretch;border:1px solid #2a3a5a;border-radius:2px;overflow:hidden;';

            const card = this._buildFighterCard(f);
            card.style.border = 'none';
            card.style.flex = '0 0 auto';
            wrapper.appendChild(card);

            const vDiv = document.createElement('div');
            vDiv.style.cssText = 'width:1px;background:#1e2228;flex-shrink:0;';
            wrapper.appendChild(vDiv);

            const battlePanel = this._buildFighterStatsPanel(f.name);
            if (battlePanel) {
                battlePanel.style.flex = '1';
                battlePanel.style.minWidth = '0';
                battlePanel.style.border = 'none';
                battlePanel.style.borderRadius = '0';
                wrapper.appendChild(battlePanel);
            }

            leftCol.appendChild(wrapper);
        });

        // Right: animated battle stats
        const rightCol = document.createElement('div');
        rightCol.style.cssText = 'flex:1;min-width:220px;max-width:340px;display:flex;flex-direction:column;gap:10px;';
        columns.appendChild(rightCol);
        this._buildBattleStats(rightCol);

        // Action buttons
        const shuffleBtn = document.createElement('button');
        shuffleBtn.textContent = '🔀  Shuffle Again';
        shuffleBtn.style.cssText = this._btnStyle('rgba(10,18,36,0.9)', ACCENT, ACCENT, '12px', "'VT323',monospace", '2px');
        shuffleBtn.addEventListener('mouseenter', () => { shuffleBtn.style.background = 'rgba(26,44,90,0.99)'; });
        shuffleBtn.addEventListener('mouseleave', () => { shuffleBtn.style.background = 'rgba(10,18,36,0.9)'; });
        shuffleBtn.onclick = () => {
            this.hide();
            window.quickBattleScreen?.show();
        };
        overlay.appendChild(shuffleBtn);

        const menuBtn = document.createElement('button');
        menuBtn.textContent = '← Mode Select';
        menuBtn.style.cssText = this._btnStyle('transparent', '#353a44', MUTED, '10px', FONT, 'normal');
        menuBtn.addEventListener('mouseenter', () => { menuBtn.style.borderColor = '#555'; menuBtn.style.color = TEXT; });
        menuBtn.addEventListener('mouseleave', () => { menuBtn.style.borderColor = '#353a44'; menuBtn.style.color = MUTED; });
        menuBtn.onclick = () => {
            window._quickBattleMode = false;
            this.hide();
            window.modeSelectScreen?.show();
        };
        overlay.appendChild(menuBtn);
    }

    // ── Build DOM ───────────────────────────────────────────────────────

    _build(mode, ptsEarned, extras = {}) {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        // Scale top padding down as roster grows so the window stays on-screen.
        // 1 fighter → 18vh (relaxed), 7 fighters → 5vh (near top)
        const rosterSize = window.runState?.permanentRoster?.length ?? 1;
        const topPad = Math.round(Math.max(5, 18 - (rosterSize - 1) * 2.2)) + 'vh';

        // Semi-transparent backdrop — game stays visible behind it
        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:fixed', 'inset:0', 'z-index:20000',
            'background:rgba(0,0,0,0.6)',
            'display:flex', 'align-items:flex-start', 'justify-content:center',
            `padding-top:${topPad}`, 'box-sizing:border-box',
        ].join(';');
        document.body.appendChild(backdrop);

        // Floating scrollable panel
        const overlay = document.createElement('div');
        overlay.style.cssText = [
            `background:${PANEL_BG}`,
            `border:${BORDER}`,
            'padding:16px 18px',
            'display:flex', 'flex-direction:column', 'gap:12px',
            'max-width:1120px', 'width:98%',
            'max-height:92vh', 'overflow-y:auto',
            `font-family:${FONT}`,
            'border-radius:2px',
        ].join(';');
        backdrop.appendChild(overlay);
        this._el = backdrop;

        if (mode === 'victory') {
            this._buildVictory(overlay, ptsEarned, extras);
        } else {
            this._buildDefeat(overlay);
        }
    }

    // ── Victory layout ──────────────────────────────────────────────────

    _buildVictory(overlay, ptsEarned, { isBoss = false, isElite = false, bonusPts = 0, xpGained = 0, levelsUp = 0, newLevel = 1, perfBreakdown = {} } = {}) {
        const rs = window.runState;
        const titleText  = isBoss  ? 'Boss Defeated!' : isElite ? 'Elite Cleared!' : 'Victory';
        const titleColor = isBoss  ? '#ff8c44'        : isElite ? '#cc88ff'        : ACCENT;

        // XP bar progress
        const xp         = rs.xp;
        const level      = rs.level;
        const thresholds = window.RunState?.XP_THRESHOLDS ?? [25,55,95,145,Infinity];
        const nextThresh = (level < 5) ? (thresholds[level - 1] ?? Infinity) : Infinity;
        const prevThresh = (level > 1) ? (thresholds[level - 2] ?? 0) : 0;
        const xpRange    = Math.max(1, nextThresh === Infinity ? 1 : nextThresh - prevThresh);
        const xpProgress = level >= 5 ? 100 : Math.round(Math.min(100, ((xp - prevThresh) / xpRange) * 100));
        const levelUpBadge = levelsUp > 0
            ? `<span style="background:${ACCENT};color:#fff;font-size:10px;font-weight:700;padding:1px 7px;border-radius:2px;margin-left:6px;">⬆ LEVEL UP! Lv ${newLevel}</span>` : '';
        const nextSlots = levelsUp > 0
            ? `<span style="font-size:10px;color:${ACCENT};">→ Roster now ${rs.maxRosterSize} slots</span>` : '';

        // ── Performance chips (pre-computed for banner) ─────────────────
        const pb = perfBreakdown;
        const perfChipsHtml = (pb?.total > 0) ? [
            `<span style="color:#a8ff78;font-size:11px;font-weight:700;">+${pb.total} 🪙 performance</span>`,
            pb.hp       ? `<span style="color:#ff6b6b;font-size:10px;">+${pb.hp} ❤️ HP</span>` : '',
            pb.eff      ? `<span style="color:#ffb04d;font-size:10px;">+${pb.eff} ⚡ efficiency</span>` : '',
            pb.survival ? `<span style="color:#00ccff;font-size:10px;">+${pb.survival} 🛡️ survival</span>` : '',
            pb.flawless ? `<span style="color:#ffe066;font-size:10px;font-weight:700;">+${pb.flawless} ✨ FLAWLESS</span>` : '',
        ].filter(Boolean).join('') : '';

        // ── Shared top header (full width) ──────────────────────────────
        overlay.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
                <span style="color:${titleColor};font-size:14px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">${titleText}</span>
                <span style="color:${MUTED};font-size:10px;">Round ${rs.round - 1} complete</span>
            </div>
            <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding-bottom:6px;border-bottom:${DIVIDER};">
                <span style="color:${ACCENT};font-size:12px;font-weight:700;">+${ptsEarned} 🪙 base</span>
                ${bonusPts ? `<span style="color:${titleColor};font-size:12px;font-weight:700;">+${bonusPts} 🪙 milestone!</span>` : ''}
                ${perfChipsHtml}
                <span style="color:#ffe066;font-size:12px;">🪙 ${rs.spendablePoints} total</span>
            </div>
        `);

        // ── Two-column body — equal width ────────────────────────────────
        const columns = document.createElement('div');
        columns.style.cssText = 'display:flex;flex-direction:row;gap:18px;align-items:flex-start;';
        overlay.appendChild(columns);

        // ── LEFT COLUMN — roster cards + per-fighter battle stats ────────
        const leftCol = document.createElement('div');
        leftCol.style.cssText = 'flex:2;min-width:0;display:flex;flex-direction:column;gap:6px;';
        columns.appendChild(leftCol);

        leftCol.insertAdjacentHTML('beforeend',
            `<div style="font-size:9px;color:${MUTED};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;padding-bottom:4px;border-bottom:${DIVIDER};">Roster — click a fighter to upgrade</div>`);

        // Continue button (declared early so enableContinue closure can reference it)
        const continueBtn = document.createElement('button');
        continueBtn.textContent = 'Continue ▶';
        continueBtn.disabled = true;
        continueBtn.style.cssText = this._btnStyle('rgba(20,20,20,0.6)', '#555', '#888', '12px', "'VT323',monospace", '2px');
        continueBtn.style.cursor = 'not-allowed';
        continueBtn.style.opacity = '0.45';
        continueBtn.addEventListener('mouseenter', () => {
            if (!continueBtn.disabled) continueBtn.style.background = 'rgba(0,40,20,0.95)';
        });
        continueBtn.addEventListener('mouseleave', () => {
            if (!continueBtn.disabled) continueBtn.style.background = 'rgba(0,28,14,0.9)';
        });
        continueBtn.onclick = () => this._dismissToRoster();

        const enableContinue = () => {
            continueBtn.disabled = false;
            continueBtn.style.cssText = this._btnStyle('rgba(0,28,14,0.9)', ACCENT, ACCENT, '12px', "'VT323',monospace", '2px');
            continueBtn.style.cursor = 'pointer';
            continueBtn.style.opacity = '1';
        };

        this._buildVeteranSection(leftCol, enableContinue);

        // ── RIGHT COLUMN — team progression + aggregate stats ────────────
        const rightCol = document.createElement('div');
        rightCol.style.cssText = 'flex:1;min-width:220px;max-width:340px;display:flex;flex-direction:column;gap:10px;';
        columns.appendChild(rightCol);

        // XP / progression block
        rightCol.insertAdjacentHTML('beforeend', `
            <div style="display:flex;flex-direction:column;gap:4px;padding-bottom:8px;border-bottom:${DIVIDER};">
                <div style="font-size:9px;color:${MUTED};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">Progression</div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span style="font-size:13px;color:${ACCENT};font-weight:700;">Lv ${level}</span>
                    <span style="font-size:11px;color:#aaa;">+${xpGained} XP</span>
                    ${levelUpBadge}
                    ${nextSlots}
                    ${level < 5 ? `<span style="font-size:10px;color:#888;">📊 ${xp} / ${nextThresh} XP to Lv ${level + 1}</span>` : `<span style="font-size:10px;color:${ACCENT};">MAX LEVEL</span>`}
                </div>
                <div style="width:100%;height:5px;background:#1a1e26;border-radius:2px;overflow:hidden;">
                    <div style="width:${xpProgress}%;height:100%;background:${ACCENT};border-radius:2px;transition:width 0.5s;"></div>
                </div>
            </div>
        `);

        // Boss item reward
        if (isBoss) this._buildBossItemReward(rightCol);

        // Team aggregate battle stats
        this._buildBattleStats(rightCol);

        // Continue button spans full width at bottom
        overlay.appendChild(continueBtn);
    }

    // ── Defeat layout ───────────────────────────────────────────────────

    _buildDefeat(overlay) {
        const rs = window.runState;
        overlay.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
                <span style="color:${ENEMY_COL};font-size:14px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">Defeat</span>
                <span style="color:${MUTED};font-size:10px;">Your team was wiped out</span>
            </div>
            <div style="border-bottom:${DIVIDER};"></div>
            <div style="font-size:12px;color:${TEXT};background:rgba(36,14,14,0.9);
                        padding:12px 16px;border:1px solid #3d1e1e;line-height:1.8;">
                <strong style="color:${ENEMY_COL};">Run Summary</strong><br>
                Rounds survived: <span style="color:#ffe066;">${rs.round - 1}</span><br>
                Fighters at end: <span style="color:#ffe066;">${rs.permanentRoster.length}</span>
            </div>
        `);
        this._buildBattleStats(overlay);

        const restartBtn = document.createElement('button');
        restartBtn.textContent = 'Start New Run';
        restartBtn.style.cssText = this._btnStyle('rgba(255,68,68,0.3)', '#ff4444', '#ffffff');
        restartBtn.addEventListener('mouseenter', () => { restartBtn.style.background = 'rgba(255,68,68,0.5)'; });
        restartBtn.addEventListener('mouseleave', () => { restartBtn.style.background = 'rgba(255,68,68,0.3)'; });
        restartBtn.onclick = () => {
            this.hide();
            const scene = window.game?.scene?.getScene('BattleScene');
            if (scene) scene.resetGame?.();
            const rs2 = window.runState;
            rs2.initRun();
            // Clear stale roster cards from the previous run
            document.querySelectorAll('#roster-slots .roster-player-card').forEach(el => el.remove());
            window.updateLeftPtsDisplay?.();
            window.runStartScreen?.show();
        };
        overlay.appendChild(restartBtn);
    }

    // ── Boss item reward ───────────────────────────────────────────────

    /** Free item pick shown after clearing a boss round. */
    _buildBossItemReward(overlay) {
        const itemIds = this._pickRewardItems();
        const section = document.createElement('div');
        section.style.cssText = [
            'display:flex', 'flex-direction:column', 'gap:8px',
            'padding:8px 0', `border-top:${DIVIDER}`,
        ].join(';');
        section.insertAdjacentHTML('beforeend', `
            <div style="font-size:11px;color:#ff8c44;font-weight:700;letter-spacing:1px;
                        text-transform:uppercase;">
                🏆 Boss Reward — pick 1 free item
            </div>
        `);

        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';

        itemIds.forEach(id => {
            const def = ITEM_DEFS[id];
            if (!def) return;
            const btn = document.createElement('button');
            btn.style.cssText = [
                'background:rgba(14,18,28,0.9)', `color:${TEXT}`,
                `border:1px solid ${ACCENT}`, 'padding:6px 10px',
                'font-size:10px', `font-family:${FONT}`,
                'cursor:pointer', 'display:flex', 'flex-direction:column',
                'align-items:flex-start', 'gap:3px', 'max-width:160px', 'text-align:left',
            ].join(';');
            btn.innerHTML = `<span style="font-size:14px;">${def.icon} <strong>${def.name}</strong></span>`
                + `<span style="font-size:9px;color:#aaa;">${def.description}</span>`;
            btn.addEventListener('mouseenter', () => { btn.style.background = 'rgba(24,30,50,0.97)'; });
            btn.addEventListener('mouseleave', () => { btn.style.background = 'rgba(14,18,28,0.9)'; });
            btn.onclick = () => {
                window.runState?.addItem(id);
                section.innerHTML = `<div style="font-size:11px;color:${ACCENT};font-weight:700;
                    padding:4px 0;">🏆 ${def.name} added to inventory!</div>`;
                window.refreshItemsContainer?.();
            };
            row.appendChild(btn);
        });

        section.appendChild(row);
        overlay.appendChild(section);
    }

    // ── Veteran bonus ───────────────────────────────────────────────────

    _buildVeteranSection(container, onUpgradeDone) {
        const rs = window.runState;
        const survivors = rs?.permanentRoster ?? [];
        if (survivors.length === 0) { onUpgradeDone?.(); return; }

        // Inject keyframe animations once
        if (!document.getElementById('veteran-pulse-style')) {
            const styleEl = document.createElement('style');
            styleEl.id = 'veteran-pulse-style';
            styleEl.textContent = [
                `@keyframes veteranPulse { 0%,100%{box-shadow:0 0 0 0 rgba(85,128,204,0)} 50%{box-shadow:0 0 8px 2px rgba(85,128,204,0.25)} }`,
                `@keyframes segPop { 0%{transform:scale(2.2);background:#ffffff !important} 60%{transform:scale(1.3)} 100%{transform:scale(1)} }`,
                `@keyframes upgradeZoomIn { from{transform:scale(0.72) translateY(12px);opacity:0} to{transform:scale(1) translateY(0);opacity:1} }`,
            ].join('\n');
            document.head.appendChild(styleEl);
        }

        const section = document.createElement('div');
        section.style.cssText = 'display:flex;flex-direction:column;gap:5px;';

        // If no upgrades are possible (all stats maxed or player has no coins), unlock
        // Continue immediately so the player isn't stuck on this screen.
        const STAT_CAP = 10;
        const hasCoins = (rs?.spendablePoints ?? 0) > 0;
        const anyUpgradable = hasCoins && survivors.some(f =>
            (f.stats.maxHp         ?? 5) < STAT_CAP ||
            (f.stats.moveSpeed     ?? 5) < STAT_CAP ||
            (f.stats.attackSpeed   ?? 5) < STAT_CAP ||
            (f.stats.intelligence  ?? 5) < STAT_CAP ||
            (f.stats.accuracy      ?? 5) < STAT_CAP
        );
        if (!anyUpgradable) onUpgradeDone?.();

        survivors.forEach(f => {
            // One horizontal row per fighter: [card] | [this battle] | [run total]
            const wrapper = document.createElement('div');
            wrapper.style.cssText = [
                'display:flex', 'flex-direction:row', 'align-items:stretch',
                'border:1px solid #2a3a5a', 'border-radius:2px',
                'overflow:hidden',
            ].join(';');

            // Roster card (click to upgrade)
            const card = this._buildFighterCard(f);
            card.style.border = 'none';
            card.style.cursor = 'pointer';
            card.style.flex = '0 0 auto';
            card.style.transition = 'background 0.12s';
            card.addEventListener('mouseenter', () => { card.style.background = 'rgba(30,40,60,0.97)'; });
            card.addEventListener('mouseleave', () => { card.style.background = 'rgba(20,24,32,0.9)'; });
            card.onclick = () => this._showUpgradeZoom(f, section, onUpgradeDone, card);
            wrapper.appendChild(card);

            // Vertical divider
            const vDiv1 = document.createElement('div');
            vDiv1.style.cssText = 'width:1px;background:#1e2228;flex-shrink:0;';
            wrapper.appendChild(vDiv1);

            // This-battle stats panel
            const battlePanel = this._buildFighterStatsPanel(f.name);
            if (battlePanel) {
                battlePanel.style.flex = '1';
                battlePanel.style.minWidth = '0';
                battlePanel.style.border = 'none';
                battlePanel.style.borderRadius = '0';
                wrapper.appendChild(battlePanel);
            }

            // Vertical divider
            const vDiv2 = document.createElement('div');
            vDiv2.style.cssText = 'width:1px;background:#1e2228;flex-shrink:0;';
            wrapper.appendChild(vDiv2);

            // Run-total stats panel
            const runPanel = this._buildRunStatsPanel(f);
            runPanel.style.flex = '1';
            runPanel.style.minWidth = '0';
            wrapper.appendChild(runPanel);

            section.appendChild(wrapper);
        });

        container.appendChild(section);
    }

    // Zooms the selected fighter's card into the foreground as a large interactive panel.
    // Clicking a stat bar row upgrades that stat and dismisses the zoom.
    _showUpgradeZoom(fighter, section, onUpgradeDone, srcCard) {
        const rs = window.runState;

        // Dim layer rendered on top of the existing backdrop (position:absolute so it stays within the backdrop)
        const zoomBackdrop = document.createElement('div');
        zoomBackdrop.style.cssText = [
            'position:fixed', 'inset:0', 'z-index:25000',
            'background:rgba(0,0,0,0.78)',
            'display:flex', 'align-items:center', 'justify-content:center',
        ].join(';');
        document.body.appendChild(zoomBackdrop);

        // Close on outside-click
        zoomBackdrop.addEventListener('click', e => {
            if (e.target === zoomBackdrop) zoomBackdrop.remove();
        });

        // Large card
        const card = document.createElement('div');
        card.style.cssText = [
            `background:rgba(16,20,28,0.99)`,
            'border:1px solid #3a5a9a',    // player zone, brighter for focus
            'border-radius:2px',
            'padding:22px 26px',
            'display:flex', 'flex-direction:column', 'gap:14px',
            'min-width:280px', 'max-width:380px', 'width:92vw',
            'box-shadow:0 2px 24px rgba(0,0,0,0.9)',
            `font-family:${FONT}`,
            'animation:upgradeZoomIn 0.2s cubic-bezier(.2,1.4,.5,1) both',
        ].join(';');
        zoomBackdrop.appendChild(card);

        // ── Header: face + name ──────────────────────────────────────────
        const header = document.createElement('div');
        header.style.cssText = 'display:flex;align-items:center;gap:16px;';

        const cnv = document.createElement('canvas');
        cnv.width = 80; cnv.height = 80;
        cnv.style.cssText = 'background:#222;border-radius:4px;width:80px;height:80px;flex-shrink:0;image-rendering:pixelated;image-rendering:crisp-edges;';
        if (fighter.faceCanvas) cnv.getContext('2d').drawImage(fighter.faceCanvas, 0, 0, 80, 80);
        header.appendChild(cnv);

        const nameSide = document.createElement('div');
        nameSide.style.cssText = 'display:flex;flex-direction:column;gap:5px;';
        const nameEl = document.createElement('div');
        nameEl.style.cssText = 'font-size:20px;font-weight:700;color:#fff;line-height:1.1;';
        nameEl.textContent = fighter.name;
        const hint = document.createElement('div');
        hint.style.cssText = `font-size:10px;color:${MUTED};letter-spacing:0.5px;`;
        hint.textContent = 'Click a stat to upgrade (1 🪙 each)';
        nameSide.appendChild(nameEl);
        nameSide.appendChild(hint);
        header.appendChild(nameSide);
        card.appendChild(header);

        // Divider
        const div = document.createElement('div');
        div.style.cssText = 'height:1px;background:#1e2228;margin:0 -4px;';
        card.appendChild(div);

        // Available points indicator
        const coinsRow = document.createElement('div');
        coinsRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;font-size:11px;';
        const coinsLabel = document.createElement('span');
        coinsLabel.style.color = MUTED;
        coinsLabel.textContent = 'Upgrade points:';
        const coinsVal = document.createElement('span');
        coinsVal.style.cssText = `font-weight:700;color:${rs.spendablePoints > 0 ? '#ffe066' : '#ff5555'};`;
        coinsVal.textContent = `🪙 ${rs.spendablePoints}`;
        coinsRow.appendChild(coinsLabel);
        coinsRow.appendChild(coinsVal);
        card.appendChild(coinsRow);

        // Guard: only one upgrade allowed per zoom open
        let upgradeUsed = false;

        // ── Stat bar rows ────────────────────────────────────────────────
        const SEGS = 10;
        const upgradeDefs = [
            {
                label: 'HP', barIdx: 0,
                fillColor: 'rgba(255,50,50,0.9)', labelColor: '#ff6b6b',
                getVal: () => fighter.stats.hp,
                apply: () => { fighter.stats.maxHp += 1; fighter.stats.hp = Math.min(fighter.stats.hp + 1, fighter.stats.maxHp); return fighter.stats.hp; },
            },
            {
                label: 'Move Speed', barIdx: 1,
                fillColor: 'rgba(255,160,40,0.9)', labelColor: '#ffb04d',
                getVal: () => fighter.stats.moveSpeed,
                apply: () => { fighter.stats.moveSpeed += 1; return fighter.stats.moveSpeed; },
            },
            {
                label: 'Atk Speed', barIdx: 2,
                fillColor: 'rgba(0,200,255,0.9)', labelColor: '#00ccff',
                getVal: () => fighter.stats.attackSpeed,
                apply: () => { fighter.stats.attackSpeed += 1; return fighter.stats.attackSpeed; },
            },
            {
                label: 'Intelligence', barIdx: 3,
                fillColor: 'rgba(255,224,102,0.9)', labelColor: '#ffe066',
                getVal: () => fighter.stats.intelligence,
                apply: () => { fighter.stats.intelligence += 1; return fighter.stats.intelligence; },
            },
            {
                label: 'Accuracy', barIdx: 4,
                fillColor: 'rgba(168,255,120,0.9)', labelColor: '#a8ff78',
                getVal: () => fighter.stats.accuracy ?? 5,
                apply: () => { fighter.stats.accuracy = (fighter.stats.accuracy ?? 5) + 1; return fighter.stats.accuracy; },
            },
        ];

        upgradeDefs.forEach(({ label, barIdx, fillColor, labelColor, getVal, apply }) => {
            const rowWrap = document.createElement('div');
            rowWrap.style.cssText = [
                'display:flex', 'align-items:center', 'gap:12px',
                'padding:6px 10px', 'border-radius:7px',
                'cursor:pointer', 'transition:background 0.1s',
                'position:relative', 'user-select:none',
            ].join(';');

            const lblEl = document.createElement('div');
            lblEl.style.cssText = `font-size:11px;font-weight:700;color:${labelColor};width:82px;flex-shrink:0;text-transform:uppercase;letter-spacing:0.5px;`;
            lblEl.textContent = label;
            rowWrap.appendChild(lblEl);

            const barEl = document.createElement('div');
            barEl.style.cssText = 'display:flex;gap:2px;transition:transform 0.1s;';

            const renderSegs = (val) => {
                barEl.innerHTML = '';
                for (let s = 0; s < SEGS; s++) {
                    const seg = document.createElement('div');
                    seg.style.cssText = `width:16px;height:16px;border-radius:2px;border:1px solid #1e2228;box-sizing:border-box;` +
                        `background:${s < val ? fillColor : 'rgba(20,24,32,0.9)'};transition:transform 0.08s;`;
                    barEl.appendChild(seg);
                }
            };
            renderSegs(getVal());
            rowWrap.appendChild(barEl);

            // "+1 Stat" badge — hidden until hover
            const badge = document.createElement('div');
            badge.style.cssText = [
                'position:absolute', 'right:10px', 'top:50%', 'transform:translateY(-50%)',
                `background:${ACCENT}`, 'color:#fff',
                'font-size:11px', 'font-weight:900',
                'padding:3px 10px', 'border-radius:20px',
                'pointer-events:none', 'opacity:0', 'transition:opacity 0.12s',
                'white-space:nowrap',
            ].join(';');
            badge.textContent = `+1 ${label}`;
            rowWrap.appendChild(badge);

            rowWrap.addEventListener('mouseenter', () => {
                rowWrap.style.background = 'rgba(85,128,204,0.12)';
                barEl.style.transform = 'scale(1.1)';
                badge.style.opacity = '1';
            });
            rowWrap.addEventListener('mouseleave', () => {
                rowWrap.style.background = '';
                barEl.style.transform = '';
                badge.style.opacity = '0';
            });

            rowWrap.onclick = (e) => {
                e.stopPropagation();
                // Guard: only one upgrade per zoom open, and must have points
                if (upgradeUsed) return;
                if (!rs.spendPoints(1)) {
                    coinsVal.textContent = '🪙 0 — no points!';
                    coinsVal.style.color = '#ff5555';
                    coinsVal.style.animation = 'segPop 0.3s ease-out';
                    setTimeout(() => { coinsVal.style.animation = ''; }, 350);
                    return;
                }
                upgradeUsed = true;
                // Update coin display
                coinsVal.textContent = `🪙 ${rs.spendablePoints}`;
                coinsVal.style.color = rs.spendablePoints > 0 ? '#ffe066' : '#ff5555';
                window.updateLeftPtsDisplay?.();
                const newVal = apply();
                renderSegs(newVal);

                // Pop animation on the newly lit segment
                const newSeg = barEl.children[newVal - 1];
                if (newSeg) {
                    newSeg.style.animation = 'segPop 0.4s ease-out forwards';
                    setTimeout(() => { newSeg.style.animation = ''; renderSegs(newVal); }, 420);
                }

                // Sync the small roster card stat bars in the list behind the zoom
                if (srcCard?._statBars?.[barIdx]) {
                    const b = srcCard._statBars[barIdx];
                    b.dataset.value = newVal;
                    b.dataset.base  = newVal;
                    this._paintStatBar(b, barIdx, newVal);
                }

                // Sync permanent #roster-slots card
                const fIdx = (rs.permanentRoster ?? []).indexOf(fighter);
                const rosterCard = document.querySelectorAll('#roster-slots .roster-player-card')[fIdx];
                if (rosterCard) {
                    rosterCard.querySelectorAll('.stat-bar').forEach(rBar => {
                        if (rBar.dataset.label === 'HP'   && barIdx === 0) { rBar.dataset.value = newVal; rBar.dataset.base = newVal; }
                        if (rBar.dataset.label === 'MSPD' && barIdx === 1) { rBar.dataset.value = newVal; rBar.dataset.base = newVal; }
                        if (rBar.dataset.label === 'ASPD' && barIdx === 2) { rBar.dataset.value = newVal; rBar.dataset.base = newVal; }
                        if (rBar.dataset.label === 'ACC'  && barIdx === 4) { rBar.dataset.value = newVal; rBar.dataset.base = newVal; }
                    });
                }

                // Confirm then dismiss
                setTimeout(() => {
                    zoomBackdrop.remove();
                    // Flash the wrapper (card + stats block) in the roster list
                    if (srcCard) {
                        const wrapper = srcCard.parentElement;
                        const flashEl = wrapper ?? srcCard;
                        flashEl.style.borderColor = ACCENT;
                        setTimeout(() => { flashEl.style.borderColor = '#2a3a5a'; }, 800);
                    }
                    onUpgradeDone?.();
                }, 460);
            };

            card.appendChild(rowWrap);
        });
    }

    // Builds a compact short/wide roster card for a Fighter (two-column stat bar layout)
    _buildFighterCard(fighter) {
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(20,24,32,0.9)', 'border:1px solid #2a3a5a',
            'border-radius:2px', 'padding:4px 6px',
            'display:flex', 'flex-direction:row', 'align-items:center',
            'gap:7px', 'box-sizing:border-box',
        ].join(';');

        // Face + name column (narrow)
        const photoFrame = document.createElement('div');
        photoFrame.style.cssText = 'flex:0 0 34px;display:flex;flex-direction:column;align-items:center;gap:2px;';
        const cnv = document.createElement('canvas');
        cnv.width = 30; cnv.height = 30;
        cnv.style.cssText = 'background:#1a1e26;border-radius:2px;width:30px;height:30px;display:block;image-rendering:pixelated;image-rendering:crisp-edges;border:1px solid #2a3a5a;';
        if (fighter.faceCanvas) cnv.getContext('2d').drawImage(fighter.faceCanvas, 0, 0, 30, 30);
        photoFrame.appendChild(cnv);
        const nameEl = document.createElement('div');
        nameEl.style.cssText = 'font-size:7px;font-weight:700;color:#c4c8d0;text-align:center;width:34px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        nameEl.textContent = fighter.name;
        photoFrame.appendChild(nameEl);
        card.appendChild(photoFrame);

        // Two-column stat area
        // Col A: HP, SPD  |  Col B: ASPD, INT, ACC
        const statDefs = [
            { label: 'HP',   value: fighter.stats.hp,            fillColor: 'rgba(220,60,60,0.85)'   },
            { label: 'SPD',  value: fighter.stats.moveSpeed,     fillColor: 'rgba(255,140,50,0.85)'  },
            { label: 'ASPD', value: fighter.stats.attackSpeed,   fillColor: 'rgba(0,180,255,0.85)'   },
            { label: 'INT',  value: fighter.stats.intelligence,  fillColor: 'rgba(255,220,80,0.85)'  },
            { label: 'ACC',  value: fighter.stats.accuracy ?? 5, fillColor: 'rgba(160,245,110,0.85)' },
        ];
        card._statBars = [];

        const statsArea = document.createElement('div');
        statsArea.style.cssText = 'display:flex;gap:6px;align-items:flex-start;';

        [[0, 1], [2, 3, 4]].forEach(indices => {
            const col = document.createElement('div');
            col.style.cssText = 'display:flex;flex-direction:column;gap:2px;';
            indices.forEach(i => {
                const { label, value, fillColor } = statDefs[i];
                const rowDiv = document.createElement('div');
                rowDiv.style.cssText = 'display:flex;align-items:center;gap:3px;';
                const lbl = document.createElement('div');
                lbl.style.cssText = 'font-size:7px;color:#888;text-transform:uppercase;width:22px;flex-shrink:0;letter-spacing:0.2px;';
                lbl.textContent = label;
                rowDiv.appendChild(lbl);
                const bar = document.createElement('div');
                bar.style.cssText = 'display:flex;gap:1px;';
                bar.dataset.value = value;
                for (let s = 0; s < 10; s++) {
                    const seg = document.createElement('div');
                    seg.style.cssText = `width:5px;height:5px;border-radius:1px;box-sizing:border-box;` +
                        `background:${s < value ? fillColor : 'rgba(20,24,32,0.9)'};border:1px solid #1a1e26;`;
                    bar.appendChild(seg);
                }
                rowDiv.appendChild(bar);
                col.appendChild(rowDiv);
                card._statBars[i] = bar;
            });
            statsArea.appendChild(col);
        });
        card.appendChild(statsArea);

        // Inventory slots (3 slots, right-aligned)
        const invRow = document.createElement('div');
        invRow.style.cssText = 'display:flex;flex-direction:row;gap:2px;margin-left:auto;flex-shrink:0;';
        const padded = [...fighter.items, null, null, null].slice(0, 3);
        padded.forEach(itemId => {
            const slot = document.createElement('div');
            slot.style.cssText = 'width:18px;height:18px;background:rgba(20,24,32,0.9);border:1px solid #2a3040;border-radius:2px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;';
            if (itemId) {
                const def = ITEM_DEFS[itemId];
                if (def) {
                    const ic = document.createElement('span');
                    ic.style.cssText = 'font-size:11px;line-height:1;';
                    ic.textContent = def.icon;
                    slot.appendChild(ic);
                }
            }
            invRow.appendChild(slot);
        });
        card.appendChild(invRow);

        return card;
    }

    // Repaints all segments of a stat bar based on its current dataset.value
    _paintStatBar(bar, barIdx, value) {
        const fillColors = [
            'rgba(220,60,60,0.85)',     // 0 HP
            'rgba(255,140,50,0.85)',    // 1 MSPD
            'rgba(0,180,255,0.85)',     // 2 ASPD
            'rgba(255,220,80,0.85)',    // 3 INT
            'rgba(160,245,110,0.85)',   // 4 ACC
        ];
        const fill = fillColors[barIdx] ?? fillColors[0];
        Array.from(bar.children).forEach((seg, j) => {
            seg.style.background = j < value ? fill : 'rgba(20,24,32,0.9)';
        });
    }

    // ── Item reward pool ────────────────────────────────────────────────

    // Dismiss the post-battle overlay and return the player to the roster
    // assembly screen.  A 'Find Battle' button appears so they can open
    // the BattleSelectScreen when they're ready for the next fight.
    _dismissToRoster() {
        this.hide();
        window.updateLeftPtsDisplay?.();
        window.refreshItemsContainer?.();
        // Sync upgraded stats back onto the existing interactive DOM roster cards.
        // We update stat bar dataset values in-place rather than rebuilding the cards,
        // which preserves all the drag-and-drop item equip handlers set up by modalTemplates.
        const _rs = window.runState;
        if (_rs?.permanentRoster?.length) {
            const domCards = [...document.querySelectorAll('#roster-slots .roster-player-card')];
            _rs.permanentRoster.forEach((fighter, i) => {
                const card = domCards[i];
                if (!card) return;
                const bars = card.querySelectorAll('.stat-bar');
                // Bar order must match convertPlacedPlayersToFighters: HP, MSPD, ASPD, INT, ACC
                const vals = [
                    fighter.stats.maxHp,
                    fighter.stats.moveSpeed,
                    fighter.stats.attackSpeed,
                    fighter.stats.intelligence,
                    fighter.stats.accuracy ?? 5,
                ];
                bars.forEach((bar, bi) => {
                    if (bi < vals.length) {
                        bar.dataset.value = vals[bi];
                        bar.dataset.base  = vals[bi]; // baseline without items
                    }
                });
                if (typeof card.updateStats === 'function') card.updateStats();
            });
        }
        window.battleSelectScreen?.show();
    }

    _pickRewardItems() {
        const rs = window.runState;
        const owned = rs?.unequippedItems ?? [];
        const available = (rs?.isRunActive && rs.unlockedItems)
            ? rs.unlockedItems()
            : Object.keys(ITEM_DEFS);
        // Prefer items the player doesn't already have (duplicates allowed as fallback)
        const preferred = available.filter(id => !owned.includes(id));
        const pool = preferred.length >= 3 ? preferred : available;
        const shuffled = pool.slice().sort(() => Math.random() - 0.5);
        return shuffled.slice(0, 3);
    }

    // ── Battle Statistics ─────────────────────────────────────────────

    /** Compact single-row team summary inserted at the top of the veteran upgrade section. */
    _buildTeamSummaryInline(container) {
        const bs = window.battleStats;
        if (!bs) return;
        const fighters = Object.values(bs.playerFighters);
        if (fighters.length === 0) return;
        const totalAttempted = fighters.reduce((s, f) => s + f.attacksAttempted, 0);
        const totalHit       = fighters.reduce((s, f) => s + f.attacksHit, 0);
        const teamAccPct     = totalAttempted > 0 ? Math.round(totalHit / totalAttempted * 100) : 0;
        const enemyTotal     = bs.startingEnemyCount ?? '?';
        const playerTotal    = bs.startingPlayerCount ?? fighters.length;
        const killClr  = bs.enemiesKilled >= enemyTotal ? ACCENT : '#ffe066';
        const lossClr  = bs.alliesLost === 0 ? ACCENT : bs.alliesLost >= playerTotal ? ENEMY_COL : '#ff8844';
        const accClr   = teamAccPct >= 75 ? ACCENT : teamAccPct >= 50 ? '#ffe066' : ENEMY_COL;
        const pill = (label, val, col) =>
            `<span style="display:inline-flex;align-items:baseline;gap:3px;padding:1px 5px;background:rgba(255,255,255,0.04);border:1px solid rgba(102,102,102,0.22);border-radius:3px;">` +
            `<span style="font-size:7px;color:#555;text-transform:uppercase;letter-spacing:0.4px;">${label}</span>` +
            `<span style="font-size:10px;font-weight:700;color:${col};">${val}</span></span>`;
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:3px;padding:3px 0 5px;border-bottom:1px solid rgba(102,102,102,0.2);margin-bottom:3px;';
        wrap.insertAdjacentHTML('beforeend',
            `<span style="font-size:8px;color:#555;font-weight:700;letter-spacing:0.5px;margin-right:2px;">📊 ${bs.totalTurns}t</span>` +
            pill('Kills', `${bs.enemiesKilled}/${enemyTotal}`, killClr) +
            pill('Lost',  `${bs.alliesLost}/${playerTotal}`,   lossClr) +
            pill('Acc',   `${teamAccPct}%`,                    accClr)  +
            pill('Out',   bs.teamDamageDealt,                  '#7cf3ff') +
            pill('In',    bs.teamDamageReceived,               '#ff6b6b') +
            pill('Atk',   totalAttempted,                      '#aaa')
        );
        container.appendChild(wrap);
    }

    /** Compact label→value stats panel shown to the right of a fighter's upgrade card. */
    _buildFighterStatsPanel(fighterId) {
        const bs = window.battleStats;
        if (!bs) return null;
        const f = bs.playerFighters[fighterId];
        if (!f) return null;
        const pct      = f.attacksAttempted > 0 ? Math.round(f.attacksHit / f.attacksAttempted * 100) : 0;
        const accColor = pct >= 80 ? ACCENT : pct >= 55 ? '#ffe066' : ENEMY_COL;
        const survived  = f.survived;
        const statusClr = (survived == null) ? '#888' : survived ? ACCENT : ENEMY_COL;
        const statusTxt = (survived == null) ? '' : survived ? '✓ Survived' : '✗ Eliminated';
        const panel = document.createElement('div');
        panel.style.cssText = [
            'display:flex', 'flex-direction:column', 'gap:4px',
            'padding:6px 10px',
            'background:rgba(0,0,0,0.22)',
            `font-family:${FONT}`,
        ].join(';');

        // Section header
        const header = document.createElement('div');
        header.style.cssText = `font-size:7px;color:${MUTED};font-weight:700;letter-spacing:1px;text-transform:uppercase;padding-bottom:3px;border-bottom:${DIVIDER};margin-bottom:1px;`;
        header.textContent = 'This Battle';
        panel.appendChild(header);

        if (statusTxt) {
            const s = document.createElement('div');
            s.style.cssText = `font-size:8px;font-weight:700;color:${statusClr};padding-bottom:2px;border-bottom:1px solid rgba(102,102,102,0.2);margin-bottom:1px;`;
            s.textContent = statusTxt;
            panel.appendChild(s);
        }
        // Three-column grid: attack | damage | result
        const cells = [
            ['ATK',     f.attacksAttempted,  '#aaa'   ],
            ['HIT',     f.attacksHit,        '#ccc'   ],
            ['MISS',    f.attacksMissed,     f.attacksMissed > 0 ? '#ff8c44' : '#555'],
            ['DMG OUT', f.damageDone,        '#5580cc'],
            ['DMG IN',  f.damageReceived,    '#cc4444'],
            ['KILLS',   f.kills,             f.kills > 0 ? ACCENT : '#555'],
            ['ACC',     `${pct}%`,           accColor ],
            ...(f.terrainDamage > 0 ? [['TERRAIN', f.terrainDamage, '#66ff44']] : []),
        ];
        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:3px 8px;';
        cells.forEach(([label, value, color]) => {
            const cell = document.createElement('div');
            cell.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:3px;';
            cell.innerHTML =
                `<span style="font-size:7px;color:#555;text-transform:uppercase;letter-spacing:0.3px;white-space:nowrap;">${label}</span>`
                + `<span style="font-size:9px;font-weight:700;color:${color};">${value}</span>`;
            grid.appendChild(cell);
        });
        panel.appendChild(grid);
        return panel;
    }

    /** Cumulative run-wide per-fighter stats panel (persisted across battles in fighter.runStats). */
    _buildRunStatsPanel(fighter) {
        const rs = fighter.runStats;
        const panel = document.createElement('div');
        panel.style.cssText = [
            'display:flex', 'flex-direction:column', 'gap:4px',
            'padding:6px 10px',
            'background:rgba(0,0,0,0.22)',
            `font-family:${FONT}`,
        ].join(';');

        // Section header
        const header = document.createElement('div');
        header.style.cssText = `font-size:7px;color:${MUTED};font-weight:700;letter-spacing:1px;text-transform:uppercase;padding-bottom:3px;border-bottom:${DIVIDER};margin-bottom:1px;`;
        header.textContent = 'Run Total';
        panel.appendChild(header);

        if (!rs || rs.battlesPlayed === 0) {
            const empty = document.createElement('div');
            empty.style.cssText = 'font-size:9px;color:#444;font-style:italic;padding-top:2px;';
            empty.textContent = 'No data yet';
            panel.appendChild(empty);
            return panel;
        }

        const acc      = rs.attacksAttempted > 0 ? Math.round(rs.attacksHit / rs.attacksAttempted * 100) : 0;
        const accColor = acc >= 80 ? ACCENT : acc >= 55 ? '#ffe066' : ENEMY_COL;
        const winColor = rs.battlesSurvived === rs.battlesPlayed ? ACCENT
            : rs.battlesSurvived === 0 ? ENEMY_COL : '#ffe066';

        const cells = [
            ['BATTLES', `${rs.battlesSurvived}/${rs.battlesPlayed}`, winColor],
            ['KILLS',   rs.kills,              rs.kills > 0 ? ACCENT : '#555'],
            ['DMG OUT', rs.damageDone,         '#5580cc'],
            ['DMG IN',  rs.damageReceived,     '#cc4444'],
            ['ATK',     rs.attacksAttempted,   '#aaa'],
            ['ACC',     `${acc}%`,             accColor],
        ];

        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:3px 8px;';
        cells.forEach(([label, value, color]) => {
            const cell = document.createElement('div');
            cell.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:3px;';
            cell.innerHTML =
                `<span style="font-size:7px;color:#555;text-transform:uppercase;letter-spacing:0.3px;white-space:nowrap;">${label}</span>` +
                `<span style="font-size:9px;font-weight:700;color:${color};">${value}</span>`;
            grid.appendChild(cell);
        });
        panel.appendChild(grid);
        return panel;
    }

    /** Renders battle stats as animated growing bar rows (no per-fighter breakdown). */
    _buildBattleStats(overlay) {
        const bs = window.battleStats;
        if (!bs) return;
        const fighters = Object.values(bs.playerFighters);
        if (fighters.length === 0) return;

        const totalAttempted = fighters.reduce((s, f) => s + f.attacksAttempted, 0);
        const totalHit       = fighters.reduce((s, f) => s + f.attacksHit, 0);
        const teamAccPct     = totalAttempted > 0 ? Math.round(totalHit / totalAttempted * 100) : 0;
        const enemyTotal     = Math.max(1, bs.startingEnemyCount ?? 1);
        const playerTotal    = Math.max(1, bs.startingPlayerCount ?? fighters.length);
        const dmgMax         = Math.max(1, bs.teamDamageDealt, bs.teamDamageReceived);

        const section = document.createElement('div');
        section.style.cssText = [
            'display:flex', 'flex-direction:column', 'gap:9px',
            'padding:10px 0', `border-top:${DIVIDER}`,
            `font-family:${FONT}`,
        ].join(';');

        section.insertAdjacentHTML('beforeend', `
            <div style="font-size:9px;color:${MUTED};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">
                Battle Statistics <span style="color:#333;font-weight:400;margin-left:4px;">${bs.totalTurns} turns</span>
            </div>
        `);

        const barDefs = [
            {
                label: 'Enemies Killed',
                value: `${bs.enemiesKilled} / ${bs.startingEnemyCount ?? '?'}`,
                pct:   Math.round(bs.enemiesKilled / enemyTotal * 100),
                color: bs.enemiesKilled >= enemyTotal ? ACCENT : '#ffe066',
            },
            {
                label: 'Allies Lost',
                value: `${bs.alliesLost} / ${bs.startingPlayerCount ?? fighters.length}`,
                pct:   Math.round(bs.alliesLost / playerTotal * 100),
                color: bs.alliesLost === 0 ? ACCENT : bs.alliesLost >= playerTotal ? ENEMY_COL : '#ff8844',
            },
            {
                label: 'Team Accuracy',
                value: `${teamAccPct}%`,
                pct:   teamAccPct,
                color: teamAccPct >= 75 ? ACCENT : teamAccPct >= 50 ? '#ffe066' : ENEMY_COL,
            },
            {
                label: 'Dmg Dealt',
                value: bs.teamDamageDealt,
                pct:   Math.round(bs.teamDamageDealt / dmgMax * 100),
                color: '#5580cc',
            },
            {
                label: 'Dmg Taken',
                value: bs.teamDamageReceived,
                pct:   Math.round(bs.teamDamageReceived / dmgMax * 100),
                color: '#cc4444',
            },
            {
                label: 'Total Attacks',
                value: totalAttempted,
                pct:   Math.min(100, Math.round(totalAttempted / Math.max(40, totalAttempted) * 100)),
                color: '#888',
            },
        ];

        const fillEls = [];
        barDefs.forEach(({ label, value, pct, color }) => {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;flex-direction:column;gap:3px;';

            const labelRow = document.createElement('div');
            labelRow.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;';
            labelRow.innerHTML =
                `<span style="font-size:8px;color:${MUTED};text-transform:uppercase;letter-spacing:0.5px;">${label}</span>` +
                `<span style="font-size:10px;font-weight:700;color:${color};">${value}</span>`;

            const track = document.createElement('div');
            track.style.cssText = 'height:5px;background:#12151c;border-radius:2px;overflow:hidden;border:1px solid #1a1e26;';
            const fill = document.createElement('div');
            fill.style.cssText = `height:100%;width:0%;background:${color};border-radius:2px;transition:width 0.7s cubic-bezier(0.22,1,0.36,1);`;
            track.appendChild(fill);

            row.appendChild(labelRow);
            row.appendChild(track);
            section.appendChild(row);
            fillEls.push({ fill, pct });
        });

        overlay.appendChild(section);

        // Two rAF frames ensure the browser has painted at width:0 before animating
        requestAnimationFrame(() => requestAnimationFrame(() => {
            fillEls.forEach(({ fill, pct }) => { fill.style.width = `${pct}%`; });
        }));
    }

    /** Small tile used in the team overview grid. */
    _statTile(label, value, valueColor) {
        return `<div style="background:rgba(255,255,255,0.03);border:1px solid rgba(102,102,102,0.28);
                    border-radius:4px;padding:6px 8px;display:flex;flex-direction:column;gap:2px;">
                    <span style="font-size:9px;color:#555;text-transform:uppercase;letter-spacing:0.5px;">${label}</span>
                    <span style="font-size:13px;font-weight:700;color:${valueColor};">${value}</span>
                </div>`;
    }

    /** Micro stat cell used in the fighter breakdown grid. */
    _miniStat(label, value, valueColor) {
        return `<div style="display:flex;flex-direction:column;gap:1px;
                    background:rgba(0,0,0,0.2);border-radius:3px;padding:4px 6px;">
                    <span style="font-size:8px;color:#555;text-transform:uppercase;letter-spacing:0.5px;">${label}</span>
                    <span style="font-size:11px;font-weight:700;color:${valueColor};">${value}</span>
                </div>`;
    }

    // ── Util ────────────────────────────────────────────────────────────

    _btnStyle(bg, borderColor, color, fontSize = '10px', fontFamily = "'Inter','Segoe UI',Arial,sans-serif", letterSpacing = 'normal') {
        return [
            `background:${bg}`, `color:${color}`, `border:1px solid ${borderColor}`,
            'padding:3px 10px',
            `font-size:${fontSize}`, `font-family:${fontFamily}`,
            'font-weight:700', 'cursor:pointer',
            `letter-spacing:${letterSpacing}`
        ].join(';');
    }

    _toast(msg, color = '#ff6666') {
        const t = document.createElement('div');
        t.style.cssText = [
            'position:fixed', 'bottom:60px', 'left:50%', 'transform:translateX(-50%)',
            `color:${color}`, 'background:#111', 'border:1px solid #444',
            'padding:8px 20px', 'border-radius:6px', 'font-family:Inter,sans-serif',
            'font-size:13px', 'z-index:99999', 'pointer-events:none'
        ].join(';');
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 2200);
    }
}

export const postBattleScreen = new PostBattleScreen();
window.postBattleScreen = postBattleScreen;
