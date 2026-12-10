import { describe, it, expect } from 'vitest';
import {
  createGame,
  applyAction,
  getLegalActions,
  areHexesAdjacent,
  isLandTerrain,
  computePlayerLongestRoad,
  updateLongestRoadAward,
  distributeProductionForRoll,
  createRng,
  sanitizeGameState,
  isRobberTargetLegal,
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

function makeConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    mode: 'classic',
    addons: [],
    mapId: 'classic_island',
    layout: 'balanced_random',
    vpTarget: 10,
    turnTimerSeconds: 0,
    botSpeed: 'instant',
    seed: 12345,
    seats: makeSeats(4),
    ...overrides,
  };
}

function completeSetup(initial: GameState): GameState {
  let state = initial;
  while (state.phase === 'setup_forward' || state.phase === 'setup_reverse') {
    const active = state.players[state.activePlayerIndex];
    const actions = getLegalActions(state, active.id);
    expect(actions.length).toBeGreaterThan(0);
    state = applyAction(state, actions[0]);
  }
  return state;
}

describe('Phase 2: Core Base Engine, 5–6P Extension & Mini-Variants', () => {
  it('builds Classic Island with 19 land hexes, 9 harbors, and no adjacent 6/8 in balanced_random', () => {
    const state = createGame(makeConfig({ seed: 999 }));
    const landHexes = Object.values(state.board.hexes).filter((h) => isLandTerrain(h.terrain));
    expect(landHexes).toHaveLength(19);

    const redHexes = landHexes.filter((h) => h.numberToken === 6 || h.numberToken === 8);
    expect(redHexes).toHaveLength(4);
    for (let i = 0; i < redHexes.length; i++) {
      for (let j = i + 1; j < redHexes.length; j++) {
        expect(areHexesAdjacent(redHexes[i], redHexes[j])).toBe(false);
      }
    }

    const harborVertices = Object.values(state.board.vertices).filter((v) => v.harbor !== null);
    expect(harborVertices.length).toBe(18); // 9 harbors * 2 vertices each
  });

  it('completes Snake Draft initial placement and grants starting resources on 2nd settlement', () => {
    const state = completeSetup(createGame(makeConfig()));
    expect(state.phase).toBe('pre_roll');
    expect(state.activePlayerIndex).toBe(0);
    for (const p of state.players) {
      expect(p.settlementsRemaining).toBe(3);
      expect(p.roadsRemaining).toBe(13);
      expect(p.visibleVp).toBe(2);
    }
  });

  it('enforces the strict Bank Shortage Rule', () => {
    const state = completeSetup(createGame(makeConfig()));
    // Find a forest hex with a number token and place 2 players on it
    const forest = Object.values(state.board.hexes).find((h) => h.terrain === 'forest' && h.numberToken !== null)!;
    const verts = Object.values(state.board.vertices).filter((v) => v.hexIds.includes(forest.id));
    // Clear existing buildings on this hex and place p1 (city = 2) and p2 (settlement = 1)
    for (const v of verts) v.building = null;
    verts[0].building = { ownerId: 'p1', kind: 'city' };
    verts[2].building = { ownerId: 'p2', kind: 'settlement' };

    state.players[0].resources.wood = 0;
    state.players[1].resources.wood = 0;
    // Bank only has 2 wood, total owed is 3 across 2 players -> nobody gets wood!
    state.bank.wood = 2;
    distributeProductionForRoll(state, { die1: 3, die2: forest.numberToken! - 3, sum: forest.numberToken! }, createRng(1));
    expect(state.players[0].resources.wood).toBe(0);
    expect(state.players[1].resources.wood).toBe(0);

    // If only 1 player is owed 2 wood and bank has 1 -> they take the remainder (1)!
    verts[2].building = null;
    state.bank.wood = 1;
    distributeProductionForRoll(state, { die1: 3, die2: forest.numberToken! - 3, sum: forest.numberToken! }, createRng(2));
    expect(state.players[0].resources.wood).toBe(1);
    expect(state.bank.wood).toBe(0);
  });

  it('solves Longest Road DFS accurately and handles opponent split-road edge cases', () => {
    const state = createGame(makeConfig());
    // Clear board routes & buildings
    for (const e of Object.values(state.board.edges)) e.route = null;
    for (const v of Object.values(state.board.vertices)) v.building = null;

    // Build a simple chain of 6 edges for p1
    const landEdges = Object.values(state.board.edges).filter((e) => e.isLand);
    const chain: typeof landEdges = [landEdges[0]];
    const usedVerts = new Set<string>([landEdges[0].v1, landEdges[0].v2]);
    let tip = landEdges[0].v2;
    const midVertices: string[] = [];

    while (chain.length < 6) {
      const next = landEdges.find(
        (e) =>
          !chain.includes(e) &&
          ((e.v1 === tip && !usedVerts.has(e.v2)) || (e.v2 === tip && !usedVerts.has(e.v1)))
      );
      if (!next) break;
      midVertices.push(tip);
      tip = next.v1 === tip ? next.v2 : next.v1;
      usedVerts.add(tip);
      chain.push(next);
    }

    for (const e of chain) {
      e.route = { ownerId: 'p1', kind: 'road', placedOnTurn: 1 };
    }
    expect(computePlayerLongestRoad(state, 'p1')).toBe(chain.length);
    updateLongestRoadAward(state);
    expect(state.longestRoadOwnerId).toBe('p1');
    expect(state.longestRoadLength).toBe(chain.length);

    // Opponent builds a settlement right in the middle of p1's road -> splits road below 5!
    const splitVertex = midVertices[Math.floor(midVertices.length / 2)];
    state.board.vertices[splitVertex].building = { ownerId: 'p2', kind: 'settlement' };
    expect(computePlayerLongestRoad(state, 'p1')).toBeLessThan(chain.length);
    updateLongestRoadAward(state);
    expect(state.longestRoadOwnerId).toBeNull();
  });

  it('masks hidden opponent resources and VP cards in sanitizeGameState', () => {
    const state = completeSetup(createGame(makeConfig()));
    state.players[0].resources.ore = 5;
    state.players[1].resources.wood = 4;
    state.players[1].devCards.push({ id: 'vp_1', type: 'victory_point', boughtOnTurn: 1, played: false });

    const viewForP1 = sanitizeGameState(state, 'p1');
    expect(viewForP1.players[0].resources?.ore).toBe(5);
    expect(viewForP1.players[1].resources).toBeUndefined();
    expect(viewForP1.players[1].resourceCount).toBeGreaterThanOrEqual(4);
    expect(viewForP1.players[1].devCards).toBeUndefined();
    expect(viewForP1.players[1].devCardCount).toBe(1);
  });

  it('runs 5–6 Player Extension on Grand Island with Special Building Phase', () => {
    let state = createGame(
      makeConfig({
        addons: ['five_six_player'],
        mapId: 'grand_island',
        seats: makeSeats(6),
      })
    );
    const landHexes = Object.values(state.board.hexes).filter((h) => isLandTerrain(h.terrain));
    expect(landHexes).toHaveLength(30);
    expect(state.bank.wood).toBe(24);
    expect(state.devDeck).toHaveLength(34);

    state = completeSetup(state);
    // Roll & skip subphases to main
    state = applyAction(state, { type: 'ROLL_DICE', playerId: 'p1' });
    while (state.phase !== 'main') {
      const actor =
        state.phase === 'discard'
          ? state.pendingDiscardPlayerIds[0]
          : state.players[state.activePlayerIndex].id;
      const legal = getLegalActions(state, actor);
      state = applyAction(state, legal[0]);
    }
    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' });
    expect(state.phase).toBe('special_building');
    expect(state.specialBuildingPlayerIndex).toBe(1); // p2

    // Pass all 5 non-active players in clockwise order
    for (let i = 1; i < 6; i++) {
      state = applyAction(state, { type: 'PASS_SPECIAL_BUILDING', playerId: `p${i + 1}` });
    }
    expect(state.phase).toBe('pre_roll');
    expect(state.activePlayerIndex).toBe(1); // Now p2's turn
  });

  it('enforces Harbormaster, Fishermen, Balanced Event Deck, Oil Springs, Frenemies & Friendly Robber', () => {
    // 1. Friendly Robber
    const frState = completeSetup(createGame(makeConfig({ addons: ['friendly_robber'] })));
    const p2Hex = Object.values(frState.board.hexes).find((h) =>
      Object.values(frState.board.vertices).some((v) => v.hexIds.includes(h.id) && v.building?.ownerId === 'p2')
    )!;
    // p2 has 2 VP -> Friendly Robber forbids placing robber on p2's hex
    expect(isRobberTargetLegal(frState, p2Hex.id, false)).toBe(false);

    // 2. Harbormaster (+2 VP at 3+ harbor points)
    let hmState = completeSetup(createGame(makeConfig({ addons: ['harbormaster'] })));
    const portVerts = Object.values(hmState.board.vertices).filter((v) => v.harbor !== null);
    portVerts[0].building = { ownerId: 'p1', kind: 'city' }; // 2 pts
    portVerts[4].building = { ownerId: 'p1', kind: 'settlement' }; // +1 pt = 3 pts
    hmState = applyAction(hmState, { type: 'ROLL_DICE', playerId: 'p1' });
    expect(hmState.harbormasterOwnerId).toBe('p1');

    // 3. Balanced Event Deck
    let evState = completeSetup(createGame(makeConfig({ addons: ['balanced_event_deck'] })));
    expect(evState.expansions.eventDeck).toHaveLength(36);
    evState = applyAction(evState, { type: 'ROLL_DICE', playerId: 'p1' });
    expect(evState.expansions.eventDeck).toHaveLength(35);
    expect(evState.lastRoll?.eventCard).toBeTruthy();

    // 4. Fishermen of Catan
    let fishState = completeSetup(createGame(makeConfig({ addons: ['fishermen'] })));
    const lakes = Object.values(fishState.board.hexes).filter((h) => h.terrain === 'lake');
    expect(lakes.length).toBeGreaterThanOrEqual(1);
    fishState.phase = 'main';
    fishState.players[0].fishTokens = [
      { id: 'f1', value: 2 },
      { id: 'f2', value: 2 },
    ];
    const beforeOre = fishState.players[0].resources.ore;
    fishState = applyAction(fishState, { type: 'SPEND_FISH', playerId: 'p1', cost: 4, resource: 'ore' });
    expect(fishState.players[0].resources.ore).toBe(beforeOre + 1);

    // 5. Oil Springs
    let oilState = completeSetup(createGame(makeConfig({ addons: ['oil_springs'] })));
    const oilHexes = Object.values(oilState.board.hexes).filter((h) => h.terrain === 'oil_field');
    expect(oilHexes).toHaveLength(2);
    oilState.phase = 'main';
    oilState.players[0].oilTokens = 4;
    oilState = applyAction(oilState, { type: 'SEQUESTER_OIL', playerId: 'p1' });
    oilState = applyAction(oilState, { type: 'SEQUESTER_OIL', playerId: 'p1' });
    oilState = applyAction(oilState, { type: 'SEQUESTER_OIL', playerId: 'p1' });
    expect(oilState.expansions.championOfEnvironmentId).toBe('p1');
    oilState = applyAction(oilState, { type: 'BURN_OIL_FOR_RESOURCES', playerId: 'p1', resources: ['wood', 'brick'] });
    expect(oilState.expansions.oilDisasterTrack).toBe(1);

    // 6. Frenemies
    let frenState = completeSetup(createGame(makeConfig({ addons: ['frenemies'] })));
    frenState.phase = 'main';
    frenState.players[0].resources.wood = 2;
    const beforeSupply = frenState.expansions.favorSupply.length;
    frenState = applyAction(frenState, {
      type: 'GIFT_RESOURCE_FRENEMIES',
      playerId: 'p1',
      targetPlayerId: 'p2',
      resource: 'wood',
    });
    expect(frenState.expansions.favorSupply.length).toBe(beforeSupply - 1);
  });
});
