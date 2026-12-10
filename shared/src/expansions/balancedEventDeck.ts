import type { ExpansionModule } from '../types/expansion.js';
import type { EventDeckCard, EventDeckCardKind } from '../types/game.js';
import { ALL_RESOURCES } from '../types/resources.js';
import { appendLog, giveResourceFromBank } from '../engine/helpers.js';

function buildExact36EventDeck(): EventDeckCard[] {
  // Exact 2d6 probability distribution (36 pairs)
  const pairs: Array<[number, number]> = [];
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = 1; d2 <= 6; d2++) {
      pairs.push([d1, d2]);
    }
  }

  const eventSpecs: Record<number, { kind: EventDeckCardKind; title: string; description: string }> = {
    2: { kind: 'plentiful_year', title: 'Plentiful Year', description: 'Every player gains 1 Grain from the bank.' },
    3: { kind: 'calm_seas', title: 'Calm Seas', description: 'The player(s) with the most harbors gain 1 Wood.' },
    4: { kind: 'good_neighbors', title: 'Good Neighbors', description: 'Every player gains 1 random resource.' },
    11: { kind: 'trade_advantage', title: 'Trade Advantage', description: 'Active player gains 1 Wool from the bank.' },
    12: { kind: 'robber_flees', title: 'Robber Flees', description: 'The Robber retreats off-board.' },
  };

  return pairs.map(([d1, d2], idx) => {
    const sum = d1 + d2;
    const spec = eventSpecs[sum];
    // Apply mini-event on first occurrence of special sums so events feel crisp & balanced
    const isSpecial = spec && (idx % 3 === 0 || sum === 2 || sum === 12);
    return {
      id: `evt_${idx}_${d1}_${d2}`,
      die1: d1,
      die2: d2,
      sum,
      kind: isSpecial ? spec.kind : 'standard',
      title: isSpecial ? spec.title : `Event Roll ${sum}`,
      description: isSpecial ? spec.description : 'Standard production roll.',
    };
  });
}

export const balancedEventDeckModule: ExpansionModule = {
  id: 'balanced_event_deck',
  name: 'Balanced Event Deck',
  priority: 15,

  setupState(state, _config, rng) {
    state.expansions.eventDeck = rng.shuffle(buildExact36EventDeck());
    state.expansions.eventDiscard = [];
  },

  onDiceOrEventRoll(state, roll, rng) {
    // Reshuffle when 5 or fewer cards remain
    if (state.expansions.eventDeck.length <= 5) {
      state.expansions.eventDeck = rng.shuffle(buildExact36EventDeck());
      state.expansions.eventDiscard = [];
      appendLog(state, 'Balanced Event Deck reshuffled.', 'expansion');
    }

    const card = state.expansions.eventDeck.pop()!;
    state.expansions.eventDiscard.push(card);
    roll.die1 = card.die1;
    roll.die2 = card.die2;
    roll.sum = card.sum;
    roll.eventCard = card;

    if (card.kind === 'plentiful_year') {
      for (const p of state.players) giveResourceFromBank(state, p, 'grain', 1);
      appendLog(state, `Event: ${card.title} — ${card.description}`, 'expansion');
    } else if (card.kind === 'calm_seas') {
      const counts = state.players.map((p) => ({
        p,
        h: Object.values(state.board.vertices).filter((v) => v.building?.ownerId === p.id && v.harbor).length,
      }));
      const maxH = Math.max(...counts.map((c) => c.h));
      for (const c of counts) {
        if (c.h === maxH && maxH > 0) giveResourceFromBank(state, c.p, 'wood', 1);
      }
      appendLog(state, `Event: ${card.title} — ${card.description}`, 'expansion');
    } else if (card.kind === 'good_neighbors') {
      for (const p of state.players) {
        const r = ALL_RESOURCES[rng.int(0, ALL_RESOURCES.length - 1)];
        giveResourceFromBank(state, p, r, 1);
      }
      appendLog(state, `Event: ${card.title} — ${card.description}`, 'expansion');
    } else if (card.kind === 'trade_advantage') {
      const active = state.players[state.activePlayerIndex];
      giveResourceFromBank(state, active, 'wool', 1);
      appendLog(state, `Event: ${card.title} — ${card.description}`, 'expansion');
    } else if (card.kind === 'robber_flees') {
      if (state.board.robberHexId && state.board.hexes[state.board.robberHexId]) {
        state.board.hexes[state.board.robberHexId].hasRobber = false;
      }
      state.board.robberHexId = null;
      appendLog(state, `Event: ${card.title} — ${card.description}`, 'expansion');
    }
  },
};
