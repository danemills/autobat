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

        const topPad = Math.round(Math.max(38, (18 - (playerFighters.length - 1) * 2.2) * 7.68)) + 'px';

        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:absolute', 'inset:0', 'z-index:20000',
            'background:rgba(0,0,0,0.6)',
            'display:flex', 'align-items:flex-start', 'justify-content:center',
            `padding-top:${topPad}`, 'padding-bottom:48px', 'box-sizing:border-box',
        ].join(';');
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        const overlay = document.createElement('div');
        overlay.style.cssText = [
            `background:${PANEL_BG}`,
            `border:${BORDER}`,
            'padding:10px 14px',
            'display:flex', 'flex-direction:column', 'gap:8px',
            'max-width:1200px', 'width:98%',
            'max-height:94vh', 'overflow-y:auto',
            `font-family:${FONT}`,
            'border-radius:2px',
        ].join(';');
        backdrop.appendChild(overlay);
        this._el = backdrop;

        const titleColor = won ? ACCENT : ENEMY_COL;
        const titleText  = won ? 'Victory' : 'Defeat';

        overlay.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">
                <span style="color:${titleColor};font-size:18px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">${titleText}</span>
                <span style="color:${MUTED};font-size:11px;">Quick Battle · ${bs?.totalTurns ?? 0} turns</span>
            </div>
            <div style="border-bottom:${DIVIDER};margin:0;"></div>
        `);

        // Two-column body
        const columns = document.createElement('div');
        columns.style.cssText = 'display:flex;flex-direction:row;gap:12px;align-items:flex-start;';
        overlay.appendChild(columns);

        // Left: per-fighter stats (compact read-only roster cards)
        const leftCol = document.createElement('div');
        leftCol.style.cssText = 'flex:2;min-width:0;display:flex;flex-direction:column;gap:3px;';
        columns.appendChild(leftCol);
        leftCol.insertAdjacentHTML('beforeend',
            `<div style="font-size:10px;color:${MUTED};font-weight:700;letter-spacing:1.2px;text-transform:uppercase;padding-bottom:4px;border-bottom:${DIVIDER};">Player Team</div>`);

        playerFighters.forEach(f => {
            const wrapper = document.createElement('div');
            wrapper.style.cssText = 'display:flex;flex-direction:row;align-items:stretch;border:1px solid #2a3a5a;border-radius:2px;overflow:hidden;';

            const card = this._buildFighterCard(f, null, { compact: true });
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
        shuffleBtn.style.cssText = this._btnStyle('rgba(10,18,36,0.9)', ACCENT, ACCENT, '16px', "'VT323',monospace", '2px');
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
        const topPad = Math.round(Math.max(38, (18 - (rosterSize - 1) * 2.2) * 7.68)) + 'px';

        // Semi-transparent backdrop — game stays visible behind it
        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:absolute', 'inset:0', 'z-index:20000',
            'background:rgba(0,0,0,0.6)',
            'display:flex', 'align-items:flex-start', 'justify-content:center',
            `padding-top:${topPad}`, 'padding-bottom:48px', 'box-sizing:border-box',
        ].join(';');
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        // Floating scrollable panel
        const overlay = document.createElement('div');
        overlay.style.cssText = [
            `background:${PANEL_BG}`,
            `border:${BORDER}`,
            'padding:16px 18px',
            'display:flex', 'flex-direction:column', 'gap:12px',
            'max-width:1120px', 'width:98%',
            'max-height:660px', 'overflow-y:auto',
            `font-family:${FONT}`,
            'border-radius:2px',
        ].join(';');
        overlay.style.cssText = [
            `background:${PANEL_BG}`,
            `border:${BORDER}`,
            'padding:22px 28px',
            'display:flex', 'flex-direction:column', 'gap:16px',
            'max-width:1200px', 'width:98%',
            'max-height:88vh', 'overflow-y:auto',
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
            `<span style="color:#a8ff78;font-size:14px;font-weight:700;">+${pb.total} 🪙 performance</span>`,
            pb.hp       ? `<span style="color:#ff6b6b;font-size:13px;">+${pb.hp} ❤️ HP</span>` : '',
            pb.eff      ? `<span style="color:#ffb04d;font-size:13px;">+${pb.eff} ⚡ efficiency</span>` : '',
            pb.survival ? `<span style="color:#00ccff;font-size:13px;">+${pb.survival} 🛡️ survival</span>` : '',
            pb.flawless ? `<span style="color:#ffe066;font-size:13px;font-weight:700;">+${pb.flawless} ✨ FLAWLESS</span>` : '',
        ].filter(Boolean).join('') : '';

        // ── Shared top header (full width) ──────────────────────────────
        overlay.insertAdjacentHTML('beforeend', `
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
                <span style="color:${titleColor};font-size:22px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">${titleText}</span>
                <span style="color:${MUTED};font-size:13px;">Round ${rs.round - 1} complete</span>
            </div>
            <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding-bottom:8px;border-bottom:${DIVIDER};">
                <span style="color:${ACCENT};font-size:15px;font-weight:700;">+${ptsEarned} 🪙 base</span>
                ${bonusPts ? `<span style="color:${titleColor};font-size:15px;font-weight:700;">+${bonusPts} 🪙 milestone!</span>` : ''}
                ${perfChipsHtml}
                <span style="color:#ffe066;font-size:15px;">🪙 ${rs.spendablePoints} total</span>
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

        leftCol.insertAdjacentHTML('beforeend', '');

        // Continue button (declared early so enableContinue closure can reference it)
        const continueBtn = document.createElement('button');
        continueBtn.textContent = 'Continue ▶';
        continueBtn.disabled = true;
        continueBtn.style.cssText = this._btnStyle('rgba(20,20,20,0.6)', '#555', '#888', '16px', "'VT323',monospace", '2px');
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
            continueBtn.style.cssText = this._btnStyle('rgba(0,28,14,0.9)', ACCENT, ACCENT, '16px', "'VT323',monospace", '2px');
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
            <div style="display:flex;flex-direction:column;gap:6px;padding-bottom:10px;border-bottom:${DIVIDER};">
                <div style="font-size:12px;color:${MUTED};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">Progression</div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span style="font-size:17px;color:${ACCENT};font-weight:700;">Lv ${level}</span>
                    <span style="font-size:14px;color:#aaa;">+${xpGained} XP</span>
                    ${levelUpBadge}
                    ${nextSlots}
                    ${level < 5 ? `<span style="font-size:13px;color:#888;">📊 ${xp} / ${nextThresh} XP to Lv ${level + 1}</span>` : `<span style="font-size:13px;color:${ACCENT};">MAX LEVEL</span>`}
                </div>
                <div style="width:100%;height:8px;background:#1a1e26;border-radius:2px;overflow:hidden;">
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
                <span style="color:${ENEMY_COL};font-size:22px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">Defeat</span>
                <span style="color:${MUTED};font-size:13px;">Your team was wiped out</span>
            </div>
            <div style="border-bottom:${DIVIDER};"></div>
            <div style="font-size:15px;color:${TEXT};background:rgba(36,14,14,0.9);
                        padding:14px 18px;border:1px solid #3d1e1e;line-height:1.9;">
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
            btn.innerHTML = `<span style="font-size:16px;">${def.icon} <strong>${def.name}</strong></span>`
                + `<span style="font-size:11px;color:#aaa;">${def.description}</span>`;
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

        // Inject segPop keyframe once
        if (!document.getElementById('veteran-pulse-style')) {
            const styleEl = document.createElement('style');
            styleEl.id = 'veteran-pulse-style';
            styleEl.textContent = `@keyframes segPop { 0%{transform:scale(2.2);background:#ffffff !important} 60%{transform:scale(1.3)} 100%{transform:scale(1)} }`;
            document.head.appendChild(styleEl);
        }

        // Always enable Continue — upgrades are optional
        onUpgradeDone?.();

        // ── Header row with live coin counter ────────────────────────────
        const headerRow = document.createElement('div');
        headerRow.style.cssText = `display:flex;align-items:center;justify-content:space-between;padding-bottom:6px;border-bottom:${DIVIDER};margin-bottom:2px;`;
        const headerLabel = document.createElement('span');
        headerLabel.style.cssText = `font-size:12px;color:${MUTED};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;`;
        headerLabel.textContent = 'Roster';
        const coinsEl = document.createElement('span');
        const updateCoinsEl = () => {
            const pts = rs.spendablePoints;
            coinsEl.textContent = pts > 0 ? `🪙 ${pts}  ·  click a stat to upgrade` : `🪙 0  ·  no points`;
            coinsEl.style.color = pts > 0 ? '#ffe066' : MUTED;
        };
        coinsEl.style.cssText = 'font-size:11px;font-weight:700;';
        updateCoinsEl();
        headerRow.appendChild(headerLabel);
        headerRow.appendChild(coinsEl);
        container.appendChild(headerRow);

        // ── Per-fighter rows ─────────────────────────────────────────────
        const section = document.createElement('div');
        section.style.cssText = 'display:flex;flex-direction:column;gap:5px;';

        // Upgrade context passed into each fighter card
        const upgradeCtx = {
            rs,
            onUpgrade: (fighter, wrapper, barIdx, newVal) => {
                updateCoinsEl();
                window.updateLeftPtsDisplay?.();
                // Flash the wrapper border briefly
                wrapper.style.borderColor = ACCENT;
                setTimeout(() => { wrapper.style.borderColor = '#2a3a5a'; }, 700);
                // Sync the permanent #roster-slots DOM card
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
            },
        };

        survivors.forEach(f => {
            const wrapper = document.createElement('div');
            wrapper.style.cssText = [
                'display:flex', 'flex-direction:row', 'align-items:stretch',
                'border:1px solid #2a3a5a', 'border-radius:2px', 'overflow:hidden',
            ].join(';');

            const card = this._buildFighterCard(f, { ...upgradeCtx, wrapper });
            card.style.border = 'none';
            card.style.flex = '0 0 auto';
            wrapper.appendChild(card);

            const vDiv1 = document.createElement('div');
            vDiv1.style.cssText = 'width:1px;background:#1e2228;flex-shrink:0;';
            wrapper.appendChild(vDiv1);

            const battlePanel = this._buildFighterStatsPanel(f.name);
            if (battlePanel) {
                battlePanel.style.flex = '1';
                battlePanel.style.minWidth = '0';
                battlePanel.style.border = 'none';
                battlePanel.style.borderRadius = '0';
                wrapper.appendChild(battlePanel);
            }

            const vDiv2 = document.createElement('div');
            vDiv2.style.cssText = 'width:1px;background:#1e2228;flex-shrink:0;';
            wrapper.appendChild(vDiv2);

            const runPanel = this._buildRunStatsPanel(f);
            runPanel.style.flex = '1';
            runPanel.style.minWidth = '0';
            wrapper.appendChild(runPanel);

            section.appendChild(wrapper);
        });

        container.appendChild(section);
    }

    // Builds a compact fighter card.
    // upgradeCtx = { rs, wrapper, onUpgrade(fighter, wrapper, barIdx, newVal) } or null.
    // When upgradeCtx is provided each stat row becomes a clickable upgrade button.
    _buildFighterCard(fighter, upgradeCtx = null, { compact = false } = {}) {
        const STAT_CAP = 10;
        const faceSize = compact ? 32 : 48;
        const frameW   = compact ? 36 : 52;
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(20,24,32,0.9)', 'border:1px solid #2a3a5a',
            `border-radius:2px`, compact ? 'padding:3px 7px' : 'padding:8px 12px',
            'display:flex', 'flex-direction:row', 'align-items:center',
            compact ? 'gap:8px' : 'gap:12px', 'box-sizing:border-box',
        ].join(';');

        // ── Face + name ──────────────────────────────────────────────────
        const photoFrame = document.createElement('div');
        photoFrame.style.cssText = `flex:0 0 ${frameW}px;display:flex;flex-direction:column;align-items:center;gap:${compact ? 2 : 3}px;`;
        const cnv = document.createElement('canvas');
        cnv.width = faceSize; cnv.height = faceSize;
        cnv.style.cssText = `background:#1a1e26;border-radius:2px;width:${faceSize}px;height:${faceSize}px;display:block;image-rendering:pixelated;image-rendering:crisp-edges;border:1px solid #2a3a5a;`;
        if (fighter.faceCanvas) cnv.getContext('2d').drawImage(fighter.faceCanvas, 0, 0, faceSize, faceSize);
        photoFrame.appendChild(cnv);
        const nameEl = document.createElement('div');
        nameEl.style.cssText = `font-size:${compact ? 9 : 11}px;font-weight:700;color:#c4c8d0;text-align:center;width:${frameW}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;
        nameEl.textContent = fighter.name;
        photoFrame.appendChild(nameEl);
        card.appendChild(photoFrame);

        // ── Stat rows ────────────────────────────────────────────────────
        const statDefs = [
            { label: 'HP',   getVal: () => fighter.stats.hp,            fillColor: 'rgba(220,60,60,0.85)',   apply: () => { fighter.stats.maxHp++; fighter.stats.hp = Math.min(fighter.stats.hp + 1, fighter.stats.maxHp); return fighter.stats.hp; } },
            { label: 'SPD',  getVal: () => fighter.stats.moveSpeed,     fillColor: 'rgba(255,140,50,0.85)',  apply: () => { fighter.stats.moveSpeed++;   return fighter.stats.moveSpeed; } },
            { label: 'ASPD', getVal: () => fighter.stats.attackSpeed,   fillColor: 'rgba(0,180,255,0.85)',   apply: () => { fighter.stats.attackSpeed++; return fighter.stats.attackSpeed; } },
            { label: 'INT',  getVal: () => fighter.stats.intelligence,  fillColor: 'rgba(255,220,80,0.85)',  apply: () => { fighter.stats.intelligence++; return fighter.stats.intelligence; } },
            { label: 'ACC',  getVal: () => fighter.stats.accuracy ?? 5, fillColor: 'rgba(160,245,110,0.85)', apply: () => { fighter.stats.accuracy = (fighter.stats.accuracy ?? 5) + 1; return fighter.stats.accuracy; } },
        ];
        card._statBars = [];

        const statsArea = document.createElement('div');
        statsArea.style.cssText = `display:flex;flex-direction:column;gap:${compact ? 2 : 5}px;`;

        statDefs.forEach(({ label, getVal, fillColor, apply }, i) => {
            const rowDiv = document.createElement('div');
            if (upgradeCtx) {
                rowDiv.style.cssText = 'display:flex;align-items:center;gap:6px;padding:3px 6px;border-radius:3px;cursor:pointer;transition:background 0.1s;user-select:none;';
            } else {
                rowDiv.style.cssText = `display:flex;align-items:center;gap:${compact ? 4 : 5}px;`;
            }

            const lbl = document.createElement('div');
            lbl.style.cssText = `font-size:${compact ? 9 : 11}px;color:#666;text-transform:uppercase;width:${compact ? 26 : 32}px;flex-shrink:0;letter-spacing:0.2px;`;
            lbl.textContent = label;
            rowDiv.appendChild(lbl);

            const bar = document.createElement('div');
            bar.style.cssText = 'display:flex;gap:2px;flex-shrink:0;';
            bar.dataset.value = getVal();
            const _segSz = compact ? '7px' : '10px';
            const renderBar = (val) => {
                bar.innerHTML = '';
                for (let s = 0; s < 10; s++) {
                    const seg = document.createElement('div');
                    seg.style.cssText = `width:${_segSz};height:${_segSz};border-radius:1px;box-sizing:border-box;background:${s < val ? fillColor : 'rgba(20,24,32,0.9)'};border:1px solid #1a1e26;`;
                    bar.appendChild(seg);
                }
            };
            renderBar(getVal());
            rowDiv.appendChild(bar);
            card._statBars[i] = bar;

            if (upgradeCtx) {
                // Numeric value label
                const valEl = document.createElement('div');
                valEl.style.cssText = 'font-size:13px;font-weight:700;color:#c4c8d0;width:18px;text-align:right;flex-shrink:0;';
                valEl.textContent = getVal();
                rowDiv.appendChild(valEl);

                rowDiv.addEventListener('mouseenter', () => {
                    if (getVal() < STAT_CAP && (upgradeCtx.rs.spendablePoints ?? 0) > 0) {
                        rowDiv.style.background = 'rgba(85,128,204,0.18)';
                        lbl.style.color = '#9ab8e8';
                    }
                });
                rowDiv.addEventListener('mouseleave', () => {
                    rowDiv.style.background = '';
                    lbl.style.color = '#666';
                });

                rowDiv.onclick = () => {
                    if (getVal() >= STAT_CAP) return;
                    if (!upgradeCtx.rs.spendPoints(1)) return;
                    const newVal = apply();
                    renderBar(newVal);
                    valEl.textContent = newVal;
                    bar.dataset.value = newVal;
                    // Pop animation on newly lit segment
                    const newSeg = bar.children[newVal - 1];
                    if (newSeg) {
                        newSeg.style.animation = 'segPop 0.35s ease-out forwards';
                        setTimeout(() => { newSeg.style.animation = ''; renderBar(newVal); }, 380);
                    }
                    upgradeCtx.onUpgrade?.(fighter, upgradeCtx.wrapper, i, newVal);
                };
            }

            statsArea.appendChild(rowDiv);
        });

        card.appendChild(statsArea);

        // ── Inventory slots ──────────────────────────────────────────────
        const invSlotSz = compact ? '20px' : '26px';
        const invRow = document.createElement('div');
        invRow.style.cssText = `display:flex;flex-direction:${compact ? 'row' : 'column'};gap:${compact ? 2 : 3}px;margin-left:auto;flex-shrink:0;align-items:center;`;
        const padded = [...fighter.items, null, null, null].slice(0, 3);
        padded.forEach(itemId => {
            const slot = document.createElement('div');
            slot.style.cssText = `width:${invSlotSz};height:${invSlotSz};background:rgba(20,24,32,0.9);border:1px solid #2a3040;border-radius:2px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;`;
            if (itemId) {
                const def = ITEM_DEFS[itemId];
                if (def) {
                    const ic = document.createElement('span');
                    ic.style.cssText = `font-size:${compact ? 12 : 15}px;line-height:1;`;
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

        // Overworld: complete current node and clear any mini-fight reward.
        if (window._overworldMode) {
            const ors    = window.overworldRunState;
            const nodeId = window._currentOverworldNodeId;
            if (nodeId) ors.completeNode(nodeId);
            const reward = window._miniFightReward;
            if (reward) {
                if (reward.coins) ors.addCoins(reward.coins);
                window._miniFightReward = null;
            }
        }

        // If exit portals are pending, show them now (AFTER the stats screen is dismissed).
        const bScene = window.game?.scene?.getScene('BattleScene');
        if (bScene?._pendingPortalNodes) {
            const nodes = bScene._pendingPortalNodes;
            bScene._pendingPortalNodes = null;
            bScene.exitPortalManager.show(nodes, (chosenNode) => {
                this._routeChosenNode(chosenNode);
            });
            return;
        }

        // Route via chosen portal exit (legacy path — overworld or direct set).
        const chosenNode = window._chosenExitNode;
        if (chosenNode) {
            window._chosenExitNode = null;
            this._routeChosenNode(chosenNode);
            return;
        }

        // No portal chosen (e.g. end-of-map boss cleared) — go to next battle.
        window.battleSelectScreen?.show();
    }

    _routeChosenNode(chosenNode) {
        if (window._overworldMode) {
            window.overworldScreen?.enterNode(chosenNode);
        } else {
            // Standard roguelike: route by node type without the overworld map.
            const type = chosenNode.type;
            if (type === 'shop') {
                window.shopScreen?.show();
            } else if (type === 'rest') {
                const rs = window.runState;
                for (const f of (rs?.permanentRoster ?? [])) {
                    f.stats.hp = Math.min(f.stats.maxHp, f.stats.hp + 2);
                    f.resetShield?.(3);
                }
                window.battleSelectScreen?.show();
            } else {
                // battle, elite, boss
                // If next-room preview pre-chose a team, go straight to battle.
                const pre = window.runState?.chosenBattle;
                if (pre) {
                    window.runState.chosenBattle = null;
                    const scene = window.game?.scene?.getScene('BattleScene');
                    if (scene) {
                        scene.prepareBattleRound(pre.fighters);
                    } else if (window.gameState) {
                        window.gameState.enemyTeam = pre.fighters;
                    }
                } else {
                    window.battleSelectScreen?.show();
                }
            }
        }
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
            `<span style="display:inline-flex;align-items:baseline;gap:3px;padding:2px 7px;background:rgba(255,255,255,0.04);border:1px solid rgba(102,102,102,0.22);border-radius:3px;">` +
            `<span style="font-size:10px;color:#555;text-transform:uppercase;letter-spacing:0.4px;">${label}</span>` +
            `<span style="font-size:13px;font-weight:700;color:${col};">${val}</span></span>`;
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:3px;padding:3px 0 5px;border-bottom:1px solid rgba(102,102,102,0.2);margin-bottom:3px;';
        wrap.insertAdjacentHTML('beforeend',
            `<span style="font-size:11px;color:#555;font-weight:700;letter-spacing:0.5px;margin-right:2px;">📊 ${bs.totalTurns}t</span>` +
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
            'display:flex', 'flex-direction:column', 'gap:3px',
            'padding:4px 7px',
            'background:rgba(0,0,0,0.22)',
            `font-family:${FONT}`,
        ].join(';');

        // Section header
        const header = document.createElement('div');
        header.style.cssText = `font-size:9px;color:${MUTED};font-weight:700;letter-spacing:1px;text-transform:uppercase;padding-bottom:3px;border-bottom:${DIVIDER};margin-bottom:2px;`;
        header.textContent = 'This Battle';
        panel.appendChild(header);

        if (statusTxt) {
            const s = document.createElement('div');
            s.style.cssText = `font-size:9px;font-weight:700;color:${statusClr};padding-bottom:2px;border-bottom:1px solid rgba(102,102,102,0.2);margin-bottom:2px;`;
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
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:3px 7px;';
        cells.forEach(([label, value, color]) => {
            const cell = document.createElement('div');
            cell.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:2px;';
            cell.innerHTML =
                `<span style="font-size:8px;color:#555;text-transform:uppercase;letter-spacing:0.3px;white-space:nowrap;">${label}</span>`
                + `<span style="font-size:11px;font-weight:700;color:${color};">${value}</span>`;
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
            'display:flex', 'flex-direction:column', 'gap:3px',
            'padding:4px 7px',
            'background:rgba(0,0,0,0.22)',
            `font-family:${FONT}`,
        ].join(';');

        // Section header
        const header = document.createElement('div');
        header.style.cssText = `font-size:9px;color:${MUTED};font-weight:700;letter-spacing:1px;text-transform:uppercase;padding-bottom:3px;border-bottom:${DIVIDER};margin-bottom:2px;`;
        header.textContent = 'Run Total';
        panel.appendChild(header);

        if (!rs || rs.battlesPlayed === 0) {
            const empty = document.createElement('div');
            empty.style.cssText = 'font-size:11px;color:#444;font-style:italic;padding-top:3px;';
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
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:3px 7px;';
        cells.forEach(([label, value, color]) => {
            const cell = document.createElement('div');
            cell.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:2px;';
            cell.innerHTML =
                `<span style="font-size:8px;color:#555;text-transform:uppercase;letter-spacing:0.3px;white-space:nowrap;">${label}</span>` +
                `<span style="font-size:11px;font-weight:700;color:${color};">${value}</span>`;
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
            'display:flex', 'flex-direction:column', 'gap:6px',
            'padding:7px 0', `border-top:${DIVIDER}`,
            `font-family:${FONT}`,
        ].join(';');

        section.insertAdjacentHTML('beforeend', `
            <div style="font-size:10px;color:${MUTED};font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">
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
            row.style.cssText = 'display:flex;flex-direction:column;gap:2px;';

            const labelRow = document.createElement('div');
            labelRow.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;';
            labelRow.innerHTML =
                `<span style="font-size:9px;color:${MUTED};text-transform:uppercase;letter-spacing:0.5px;">${label}</span>` +
                `<span style="font-size:11px;font-weight:700;color:${color};">${value}</span>`;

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

    _btnStyle(bg, borderColor, color, fontSize = '13px', fontFamily = "'Inter','Segoe UI',Arial,sans-serif", letterSpacing = 'normal') {
        return [
            `background:${bg}`, `color:${color}`, `border:1px solid ${borderColor}`,
            'padding:7px 16px',
            `font-size:${fontSize}`, `font-family:${fontFamily}`,
            'font-weight:700', 'cursor:pointer',
            `letter-spacing:${letterSpacing}`
        ].join(';');
    }

    _toast(msg, color = '#ff6666') {
        const t = document.createElement('div');
        t.style.cssText = [
            'position:absolute', 'bottom:60px', 'left:50%', 'transform:translateX(-50%)',
            `color:${color}`, 'background:#111', 'border:1px solid #444',
            'padding:8px 20px', 'border-radius:6px', 'font-family:Inter,sans-serif',
            'font-size:13px', 'z-index:99999', 'pointer-events:none'
        ].join(';');
        t.textContent = msg;
        (document.getElementById('game-viewport') || document.body).appendChild(t);
        setTimeout(() => t.remove(), 2200);
    }
}

export const postBattleScreen = new PostBattleScreen();
window.postBattleScreen = postBattleScreen;
