import { describe, it, expect } from 'vitest';
import {
  createGame,
  applyAction,
  pickBotAction,
  type GameConfig,
  type SeatConfig,
} from '../src/index.js';

function makeBotSeats(count: number): SeatConfig[] {
  const colors = ['red', 'blue', 'orange', 'white', 'green', 'brown'] as const;
  const diffs = ['ruthless', 'standard', 'casual', 'standard', 'ruthless', 'casual'] as const;
  return Array.from({ length: count }, (_, i) => ({
    seatIndex: i,
    playerId: `bot_${i + 1}`,
    name: `Bot ${i + 1}`,
    kind: 'bot',
    botDifficulty: diffs[i],
    color: colors[i],
    ready: true,
    connected: true,
  }));
}

function runHeadlessBotMatch(config: GameConfig, maxSteps = 4500) {
  let state = createGame(config);
  let steps = 0;

  while (state.phase !== 'game_over' && steps < maxSteps) {
    let actorId: string;
    if (state.phase === 'discard') {
      actorId = state.pendingDiscardPlayerIds[0];
    } else if (state.phase === 'gold_pick') {
      actorId = Object.keys(state.pendingGoldPicks)[0];
    } else if (state.phase === 'aqueduct_pick') {
      actorId = state.pendingAqueductPlayerIds[0];
    } else if (state.phase === 'barbarian_downgrade') {
      actorId = state.expansions.pendingDowngradePlayerIds[0];
    } else if (state.phase === 'special_building' && state.specialBuildingPlayerIndex !== null) {
      actorId = state.players[state.specialBuildingPlayerIndex].id;
    } else {
      actorId = state.players[state.activePlayerIndex].id;
    }

    const decision = pickBotAction(state, actorId);
    expect(decision, `Deadlock at phase=${state.phase} turn=${state.turnNumber} mode=${config.mode}`).not.toBeNull();
    state = applyAction(state, decision!.action);
    steps++;
  }

  return { state, steps };
}

describe('Phase 5: Universal Expansion-Aware Bot AI Cross-Expansion Stress Suite', () => {
  const scenarios: Array<{ name: string; config: GameConfig }> = [
    {
      name: 'Classic Base (4P)',
      config: {
        mode: 'classic',
        addons: [],
        mapId: 'classic_island',
        layout: 'balanced_random',
        vpTarget: 10,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1001,
        seats: makeBotSeats(4),
      },
    },
    {
      name: '5–6 Player Extension on Grand Island (6P)',
      config: {
        mode: 'classic',
        addons: ['five_six_player'],
        mapId: 'grand_island',
        layout: 'balanced_random',
        vpTarget: 10,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1002,
        seats: makeBotSeats(6),
      },
    },
    {
      name: 'Seafarers: Fog Archipelago (3P)',
      config: {
        mode: 'seafarers',
        addons: [],
        mapId: 'fog_archipelago',
        layout: 'balanced_random',
        vpTarget: 12,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1003,
        seats: makeBotSeats(3),
      },
    },
    {
      name: 'Cities & Knights (3P)',
      config: {
        mode: 'cities_and_knights',
        addons: [],
        mapId: 'classic_island',
        layout: 'balanced_random',
        vpTarget: 13,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1004,
        seats: makeBotSeats(3),
      },
    },
    {
      name: 'Seafarers + Cities & Knights: New Shores (3P)',
      config: {
        mode: 'seafarers_ck',
        addons: [],
        mapId: 'heading_for_new_shores',
        layout: 'balanced_random',
        vpTarget: 13,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1005,
        seats: makeBotSeats(3),
      },
    },
    {
      name: 'Explorers & Pirates: Uncharted Sea (3P)',
      config: {
        mode: 'explorers_and_pirates',
        addons: [],
        mapId: 'uncharted_sea',
        layout: 'balanced_random',
        vpTarget: 12,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1006,
        seats: makeBotSeats(3),
      },
    },
    {
      name: 'Oil Springs (3P)',
      config: {
        mode: 'classic',
        addons: ['oil_springs'],
        mapId: 'classic_island',
        layout: 'balanced_random',
        vpTarget: 11,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1007,
        seats: makeBotSeats(3),
      },
    },
    {
      name: 'Fishermen + Frenemies + Harbormaster + Event Deck + Friendly Robber (3P)',
      config: {
        mode: 'classic',
        addons: ['fishermen', 'frenemies', 'harbormaster', 'balanced_event_deck', 'friendly_robber'],
        mapId: 'classic_island',
        layout: 'balanced_random',
        vpTarget: 11,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1008,
        seats: makeBotSeats(3),
      },
    },
    {
      name: 'Historical: Great Pyramid of Cheops (3P)',
      config: {
        mode: 'historical_cheops',
        addons: [],
        mapId: 'historical_frontier',
        layout: 'balanced_random',
        vpTarget: 12,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1009,
        seats: makeBotSeats(3),
      },
    },
    {
      name: 'Historical: The Great Wall (3P)',
      config: {
        mode: 'historical_great_wall',
        addons: [],
        mapId: 'historical_frontier',
        layout: 'balanced_random',
        vpTarget: 12,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1010,
        seats: makeBotSeats(3),
      },
    },
    {
      name: 'Catan: New Energies (3P)',
      config: {
        mode: 'new_energies',
        addons: [],
        mapId: 'new_energies_peninsula',
        layout: 'balanced_random',
        vpTarget: 10,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 1011,
        seats: makeBotSeats(3),
      },
    },
  ];

  for (const sc of scenarios) {
    it(`completes a full headless bot match cleanly: ${sc.name}`, () => {
      const { state, steps } = runHeadlessBotMatch(sc.config, 5000);
      expect(state.phase, `${sc.name} did not terminate within 5000 steps (turn ${state.turnNumber})`).toBe('game_over');
      expect(state.winnerId).toBeTruthy();
      expect(steps).toBeGreaterThan(20);
    });
  }
});
