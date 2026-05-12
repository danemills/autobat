/**
 * ModeSelectScreen
 * First screen shown after Phaser is ready. Player picks Campaign or Quick Battle.
 */

const OVERLAY_ID = 'mode-select-screen';
const PANEL_BG   = '#090909';
const FONT       = "'Inter','Segoe UI',Arial,sans-serif";
const MUTED      = '#52555c';

export class ModeSelectScreen {
    constructor() {
        this._el = null;
    }

    show() {
        this._build();
    }

    hide() {
        if (this._el) {
            this._el.remove();
            this._el = null;
        }
    }

    _build() {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        const backdrop = document.createElement('div');
        backdrop.id = OVERLAY_ID;
        backdrop.style.cssText = [
            'position:absolute', 'inset:0', 'z-index:20000',
            `background:${PANEL_BG}`,
            'display:flex', 'flex-direction:column',
            'align-items:center', 'justify-content:center',
            'gap:36px',
            `font-family:${FONT}`,
        ].join(';');
        this._el = backdrop;
        (document.getElementById('game-viewport') || document.body).appendChild(backdrop);

        // Title
        backdrop.insertAdjacentHTML('beforeend', `
            <div style="text-align:center;">
                <div style="font-family:'VT323',monospace;font-size:58px;color:#c4c8d0;letter-spacing:8px;line-height:1;">AUTOBAT</div>
                <div style="font-size:9px;color:${MUTED};letter-spacing:3px;text-transform:uppercase;margin-top:6px;">select a game mode</div>
            </div>
        `);

        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:20px;align-items:stretch;flex-wrap:wrap;justify-content:center;';
        backdrop.appendChild(row);

        // Campaign card
        row.appendChild(this._makeCard({
            title: 'CAMPAIGN',
            subtitle: 'Roguelike Run',
            icon: '🏆',
            desc: 'Build a team over multiple rounds. Earn coins, buy upgrades, and face increasingly powerful enemies.',
            accentColor: '#5580cc',
            borderNormal: '#1e2a40',
            borderHover: '#5580cc',
            bgHover: 'rgba(16,22,36,0.99)',
            onPick: () => {
                window._quickBattleMode = false;
                window._overworldMode   = false;
                this.hide();
                window.runStartScreen?.show();
            },
        }));

        // Quick Battle card
        row.appendChild(this._makeCard({
            title: 'QUICK BATTLE',
            subtitle: 'Random Teams · Equal Points',
            icon: '⚡',
            desc: 'Two randomly equipped teams on a random map, built with equal budgets. Watch the fight, see the stats, shuffle and repeat.',
            accentColor: '#cc8844',
            borderNormal: '#3a2210',
            borderHover: '#cc8844',
            bgHover: 'rgba(28,18,8,0.99)',
            onPick: () => {
                window._quickBattleMode = true;
                window._overworldMode   = false;
                this.hide();
                window.quickBattleScreen?.show();
            },
        }));

        // Overworld Campaign card
        row.appendChild(this._makeCard({
            title: 'OVERWORLD',
            subtitle: 'Campaign Map · RPG Run',
            icon: '🗺️',
            desc: 'Navigate a procedural 2D map. Fight enemies, find loot, rest, and face a final boss — your path is yours to choose.',
            accentColor: '#55aa88',
            borderNormal: '#1a2e22',
            borderHover: '#55aa88',
            bgHover: 'rgba(10,22,16,0.99)',
            onPick: () => {
                window._quickBattleMode = false;
                window._overworldMode   = true;
                this.hide();
                window.runStartScreen?.show();
            },
        }));
    }

    _makeCard({ title, subtitle, icon, desc, accentColor, borderNormal, borderHover, bgHover, onPick }) {
        const card = document.createElement('div');
        card.style.cssText = [
            'background:rgba(10,12,16,0.98)',
            `border:2px solid ${borderNormal}`,
            'border-radius:2px',
            'padding:32px 34px 80px',
            'width:280px',
            'height:340px',
            'position:relative',
            'display:flex', 'flex-direction:column', 'align-items:center', 'gap:16px',
            'cursor:pointer',
            'transition:border-color 0.14s, background 0.14s',
            'user-select:none',
            'box-sizing:border-box',
        ].join(';');

        card.addEventListener('mouseenter', () => {
            card.style.borderColor = borderHover;
            card.style.background  = bgHover;
        });
        card.addEventListener('mouseleave', () => {
            card.style.borderColor = borderNormal;
            card.style.background  = 'rgba(10,12,16,0.98)';
        });
        card.addEventListener('click', onPick);

        card.insertAdjacentHTML('beforeend', `
            <div style="font-size:52px;line-height:1;">${icon}</div>
            <div style="text-align:center;">
                <div style="font-family:'VT323',monospace;font-size:30px;color:${accentColor};letter-spacing:2px;line-height:1.1;white-space:nowrap;">${title}</div>
                <div style="font-size:8px;color:${MUTED};text-transform:uppercase;letter-spacing:1.5px;margin-top:3px;">${subtitle}</div>
            </div>
            <div style="height:1px;width:100%;background:#2a3040;"></div>
            <div style="font-size:11px;color:#666;text-align:center;line-height:1.75;max-width:220px;">${desc}</div>
            <div style="position:absolute;bottom:32px;left:34px;right:34px;text-align:center;padding:8px 0;border:1px solid ${borderNormal};font-family:'VT323',monospace;font-size:20px;color:${accentColor};letter-spacing:2px;text-transform:uppercase;transition:border-color 0.14s;"
                 onmouseenter="this.style.borderColor='${borderHover}'" onmouseleave="this.style.borderColor='${borderNormal}'">
                SELECT
            </div>
        `);

        return card;
    }
}

export const modeSelectScreen = new ModeSelectScreen();
window.modeSelectScreen = modeSelectScreen;
