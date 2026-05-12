/**
 * OverworldEventResolver
 * Hand-authored random encounter events for the Overworld Campaign.
 * Each event has two choices; resolve() mutates the run state and returns
 * a result descriptor that OverworldScreen uses to show feedback.
 *
 * Result types:
 *   { type: 'message',      text }
 *   { type: 'itemPick',     count, message }
 *   { type: 'halfPriceBuy', message }
 *   { type: 'miniFight',    budget, soloFighter?, reward: { coins, items } }
 */

export const OVERWORLD_EVENTS = {

    ambush: {
        id: 'ambush',
        icon: '⚔️',
        title: 'Ambush!',
        description: 'A desperate crew leaps from the shadows, weapons drawn. They look hungry — and your squad looks like an easy score.',
        choiceA: { label: 'Stand and fight', description: 'Win and loot their stash — 8 coins and a free item.' },
        choiceB: { label: 'Pay them off',    description: 'Hand over 5 coins and they let you pass.' },
        resolve(choice, rs) {
            if (choice === 'A') {
                return { type: 'miniFight', budget: 12, soloFighter: false, reward: { coins: 8, items: 1 } };
            }
            const paid = rs.spendCoins(5);
            return {
                type: 'message',
                text: paid
                    ? 'You pay 5 coins. The crew pockets the cash and disappears into the dark.'
                    : "You're flat broke. They rough you up before leaving.\nEach fighter takes 2 damage.",
                damage: paid ? 0 : 2,
            };
        },
    },

    mysteriousCache: {
        id: 'mysteriousCache',
        icon: '📦',
        title: 'Mysterious Cache',
        description: 'A battered crate, half-buried in rubble. The lock has been forced before — could be valuable, could be booby-trapped.',
        choiceA: { label: 'Open it', description: '3-in-4 chance: score 2 free items. 1-in-4: each fighter takes 2 damage.' },
        choiceB: { label: 'Leave it', description: "Someone else's problem. Move on safely." },
        resolve(choice, rs) {
            if (choice === 'A') {
                if (Math.random() < 0.75) {
                    return { type: 'itemPick', count: 2, message: 'Jackpot — the crate was packed with gear.' };
                }
                const dmg = 2;
                for (const f of rs.permanentRoster) {
                    f.stats.hp    = Math.max(1, f.stats.hp    - dmg);
                    f.stats.maxHp = Math.max(1, f.stats.maxHp - dmg);
                }
                return { type: 'message', text: `A trap! Every fighter took ${dmg} damage.` };
            }
            return { type: 'message', text: "You leave the crate alone. No reward, no risk." };
        },
    },

    wanderingMerchant: {
        id: 'wanderingMerchant',
        icon: '🧳',
        title: 'Wandering Merchant',
        description: 'A grizzled trader leans against a wall, smoking. "Half price, no questions asked — I need to move fast."',
        choiceA: { label: 'Browse wares', description: 'Pick one item from his stock at half the normal cost.' },
        choiceB: { label: 'Keep moving',  description: 'You nod and walk past.' },
        resolve(choice, rs) {
            if (choice === 'A') {
                return { type: 'halfPriceBuy', message: 'The merchant grins and opens his pack.' };
            }
            return { type: 'message', text: 'You keep moving. The merchant shrugs and lights another cigarette.' };
        },
    },

    brawlInABar: {
        id: 'brawlInABar',
        icon: '🍺',
        title: 'Brawl in a Bar',
        description: 'A rowdy crowd surrounds a makeshift arena. Some thug is challenging anyone to a 1v1. The pot is 12 coins.',
        choiceA: { label: 'Enter the fight', description: 'Send your strongest fighter for 12 coins if they win.' },
        choiceB: { label: 'Watch and leave', description: "Not worth the risk. Slip out the back." },
        resolve(choice, rs) {
            if (choice === 'A') {
                return { type: 'miniFight', budget: 14, soloFighter: true, reward: { coins: 12, items: 0 } };
            }
            return { type: 'message', text: 'You watch for a moment, then slip out the back unnoticed.' };
        },
    },

    abandonedClinic: {
        id: 'abandonedClinic',
        icon: '🏥',
        title: 'Abandoned Clinic',
        description: 'A ransacked medical outpost. Most supplies are gone, but the shelves aren\'t entirely bare.',
        choiceA: { label: 'Scavenge it',  description: 'Fully heal your most wounded fighter.' },
        choiceB: { label: 'Press on',     description: 'No time to stop.' },
        resolve(choice, rs) {
            if (choice === 'A') {
                const target = rs.permanentRoster
                    .slice()
                    .sort((a, b) => (a.stats.hp / Math.max(1, a.stats.maxHp)) - (b.stats.hp / Math.max(1, b.stats.maxHp)))[0];
                if (target) {
                    target.stats.hp = target.stats.maxHp;
                    return { type: 'message', text: `You patch up ${target.name}. They're back to full health.` };
                }
                return { type: 'message', text: 'Nothing useful left. Someone got here first.' };
            }
            return { type: 'message', text: 'You keep moving. Time is short.' };
        },
    },
};

export const EVENT_IDS = Object.keys(OVERWORLD_EVENTS);

/**
 * Pick a random event, optionally excluding recently-used ones to avoid repeats.
 * @param {string[]} exclude  List of event IDs to skip.
 * @returns {object} An event definition from OVERWORLD_EVENTS.
 */
export function getRandomEvent(exclude = []) {
    const pool = EVENT_IDS.filter(id => !exclude.includes(id));
    const set  = pool.length > 0 ? pool : EVENT_IDS;
    return OVERWORLD_EVENTS[set[Math.floor(Math.random() * set.length)]];
}
