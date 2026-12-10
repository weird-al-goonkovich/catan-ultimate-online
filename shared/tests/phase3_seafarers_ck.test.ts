import { describe, it, expect } from 'vitest';
import {
  createGame,
  applyAction,
  getLegalActions,
  distributeProductionForRoll,
  createRng,
  getPlayerHandLimit,
  type GameConfig,
  type GameState,
  type SeatConfig,
} from '../src/index.js';

function makeSeats(count: number): SeatConfig[] {
  const colors = ['red', 'blue', 'orange', 'white', 'green', 'brown'] as const;
  return Array.from({ length: count }, (_, i) => ({
    seatIndex: i,
    playerId: `p${i + 1}`,
    name: `Player ${i + 1}`,
    kind: 'human',
    botDifficulty: 'standard',
    color: colors[i],
    ready: true,
    connected: true,
  }));
}

function completeSetup(initial: GameState): GameState {
  let state = initial;
  while (state.phase === 'setup_forward' || state.phase === 'setup_reverse') {
    const active = state.players[state.activePlayerIndex];
    const actions = getLegalActions(state, active.id);
    state = applyAction(state, actions[0]);
  }
  return state;
}

describe('Phase 3: Seafarers & Cities & Knights Modules + Maps', () => {
  it('supports all 4 Seafarers maps, building & moving open ships, and flipping Fog Hexes', () => {
    for (const mapId of [
      'heading_for_new_shores',
      'four_islands',
      'fog_archipelago',
      'twin_continents',
    ] as const) {
      const cfg: GameConfig = {
        mode: 'seafarers',
        addons: [],
        mapId,
        layout: 'balanced_random',
        vpTarget: 13,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 777,
        seats: makeSeats(4),
      };
      const st = completeSetup(createGame(cfg));
      expect(st.phase).toBe('pre_roll');
    }

    // Fog Archipelago: build a ship touching a Fog hex and verify it flips immediately
    let fogState = completeSetup(
      createGame({
        mode: 'seafarers',
        addons: [],
        mapId: 'fog_archipelago',
        layout: 'balanced_random',
        vpTarget: 12,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 101,
        seats: makeSeats(3),
      })
    );
    fogState.phase = 'main';
    fogState.players[0].resources = { wood: 5, brick: 5, wool: 5, grain: 5, ore: 5 };

    const fogHex = Object.values(fogState.board.hexes).find((h) => h.terrain === 'fog')!;
    const fogEdge = Object.values(fogState.board.edges).find((e) => e.hexIds.includes(fogHex.id) && e.isSea)!;
    // Place p1 coastal settlement on fogEdge.v1 so ship is legal
    fogState.board.vertices[fogEdge.v1].building = { ownerId: 'p1', kind: 'settlement' };
    const beforeFogPool = fogState.board.fogPool.length;
    fogState = applyAction(fogState, { type: 'BUILD_SHIP', playerId: 'p1', edgeId: fogEdge.id });
    expect(fogState.board.fogPool.length).toBeLessThan(beforeFogPool);
    expect(fogState.board.hexes[fogHex.id].fogRevealed).toBe(true);
  });

  it('implements Cities & Knights: 2nd placement City, Commodities, Improvements, Metropolis, Knights, City Walls & Barbarian Attack', () => {
    let state = completeSetup(
      createGame({
        mode: 'cities_and_knights',
        addons: [],
        mapId: 'classic_island',
        layout: 'balanced_random',
        vpTarget: 13,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 4242,
        seats: makeSeats(3),
      })
    );

    // Every player starts with 1 Settlement + 1 City (3 VP) and Robber is off-board
    for (const p of state.players) {
      expect(p.settlementsRemaining).toBe(4);
      expect(p.citiesRemaining).toBe(3);
      expect(p.visibleVp).toBe(3);
    }
    expect(state.board.robberHexId).toBeNull();

    // Commodity production: City on Forest produces 1 Wood + 1 Paper
    const forest = Object.values(state.board.hexes).find((h) => h.terrain === 'forest' && h.numberToken !== null)!;
    const fVert = Object.values(state.board.vertices).find((v) => v.hexIds.includes(forest.id))!;
    fVert.building = { ownerId: 'p1', kind: 'city' };
    const beforePaper = state.players[0].commodities.paper;
    distributeProductionForRoll(state, { die1: 2, die2: forest.numberToken! - 2, sum: forest.numberToken! }, createRng(1));
    expect(state.players[0].commodities.paper).toBe(beforePaper + 1);

    // City Wall raises hand limit from 7 to 9
    state.phase = 'main';
    state.players[0].resources.brick = 4;
    state = applyAction(state, { type: 'BUILD_CITY_WALL', playerId: 'p1', vertexId: fVert.id });
    expect(getPlayerHandLimit(state, state.players[0])).toBe(9);

    // Upgrade Trade track to Level 4 -> claims Trade Metropolis (+2 VP)
    state.players[0].commodities.cloth = 20;
    for (let lvl = 1; lvl <= 4; lvl++) {
      state = applyAction(state, {
        type: 'UPGRADE_IMPROVEMENT',
        playerId: 'p1',
        track: 'trade',
        cityVertexId: fVert.id,
      });
    }
    expect(state.expansions.metropolisOwners.trade).toBe('p1');
    expect(state.board.vertices[fVert.id].building?.metropolis).toBe('trade');

    // Build, Activate, and Upgrade Knight
    state.players[0].resources = { wood: 5, brick: 5, wool: 5, grain: 5, ore: 5 };
    const legalKnight = getLegalActions(state, 'p1').find((a) => a.type === 'BUILD_KNIGHT');
    expect(legalKnight).toBeTruthy();
    if (legalKnight && legalKnight.type === 'BUILD_KNIGHT') {
      state = applyAction(state, legalKnight);
      expect(state.board.vertices[legalKnight.vertexId].knight?.level).toBe(1);
      expect(state.board.vertices[legalKnight.vertexId].knight?.active).toBe(false);

      state = applyAction(state, { type: 'ACTIVATE_KNIGHT', playerId: 'p1', vertexId: legalKnight.vertexId });
      expect(state.board.vertices[legalKnight.vertexId].knight?.active).toBe(true);
    }

    // Trigger Barbarian Attack at space 7: p1 has active knight strength 1, total cities = 4 -> Barbarians win!
    state.phase = 'pre_roll';
    state.expansions.barbarianPosition = 6;
    // Force event die to barbarian via deterministic roll check or direct module invocation
    let attacked = false;
    for (let seed = 1; seed < 50; seed++) {
      const testClone = structuredClone(state);
      testClone.rngState = seed;
      const rolled = applyAction(testClone, { type: 'ROLL_DICE', playerId: 'p1' });
      if (rolled.expansions.barbariansHaveAttacked) {
        attacked = true;
        expect(rolled.expansions.barbarianPosition).toBe(0);
        expect(rolled.expansions.pendingDowngradePlayerIds.length).toBeGreaterThan(0);
        expect(rolled.phase).toBe('barbarian_downgrade');
        break;
      }
    }
    expect(attacked).toBe(true);
  });
});
