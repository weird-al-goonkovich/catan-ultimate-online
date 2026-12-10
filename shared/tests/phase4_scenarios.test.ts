import { describe, it, expect } from 'vitest';
import {
  createGame,
  applyAction,
  getLegalActions,
  MAP_REGISTRY,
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

describe('Phase 4: Explorers & Pirates, Historical Scenarios & New Energies', () => {
  it('registers all 9 built-in maps in MAP_REGISTRY', () => {
    expect(Object.keys(MAP_REGISTRY)).toHaveLength(9);
  });

  it('plays Explorers & Pirates: Harbor Settlement, Movable Ship, Cargo, Gold Economy & Missions', () => {
    let state = completeSetup(
      createGame({
        mode: 'explorers_and_pirates',
        addons: [],
        mapId: 'uncharted_sea',
        layout: 'balanced_random',
        vpTarget: 15,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 5150,
        seats: makeSeats(3),
      })
    );
    state.phase = 'main';
    state.players[0].resources = { wood: 5, brick: 5, wool: 5, grain: 5, ore: 5 };
    state.players[0].gold = 4;

    // Gold economy buy
    const beforeOre = state.players[0].resources.ore;
    state = applyAction(state, { type: 'BUY_RESOURCE_WITH_GOLD', playerId: 'p1', resource: 'ore' });
    expect(state.players[0].gold).toBe(2);
    expect(state.players[0].resources.ore).toBe(beforeOre + 1);

    // Ensure p1 has a coastal settlement to upgrade to Harbor Settlement and spawn Explorer Ship
    const coastalV = Object.values(state.board.vertices).find(
      (v) => v.isCoastal && v.building?.ownerId === 'p1'
    ) ?? Object.values(state.board.vertices).find((v) => v.isCoastal && !v.building)!;
    coastalV.building = { ownerId: 'p1', kind: 'settlement' };

    state = applyAction(state, { type: 'BUILD_HARBOR_SETTLEMENT', playerId: 'p1', vertexId: coastalV.id });
    expect(state.board.vertices[coastalV.id].building?.kind).toBe('harbor_settlement');

    const seaEdge = coastalV.edgeIds.find((eId) => state.board.edges[eId]?.isSea)!;
    state = applyAction(state, { type: 'SPAWN_EXPLORER_SHIP', playerId: 'p1', edgeId: seaEdge });
    const ships = Object.values(state.expansions.explorerShips);
    expect(ships).toHaveLength(1);
    const shipId = ships[0].id;

    // Load Crew & Settler onto 2 cargo slots
    state = applyAction(state, { type: 'LOAD_SHIP_UNIT', playerId: 'p1', shipId, unitKind: 'crew' });
    state = applyAction(state, { type: 'LOAD_SHIP_UNIT', playerId: 'p1', shipId, unitKind: 'settler' });
    expect(state.expansions.explorerShips[shipId].cargo).toHaveLength(2);

    // Move Explorer Ship across sea
    const moveAction = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE_EXPLORER_SHIP');
    expect(moveAction).toBeTruthy();
    if (moveAction) {
      state = applyAction(state, moveAction);
      expect(state.expansions.explorerShips[shipId].movesRemaining).toBe(3);
    }
  });

  it('plays Historical: Great Pyramid of Cheops (Blessing +3 VP, Curse -2 VP)', () => {
    let state = completeSetup(
      createGame({
        mode: 'historical_cheops',
        addons: [],
        mapId: 'historical_frontier',
        layout: 'balanced_random',
        vpTarget: 12,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 2024,
        seats: makeSeats(3),
      })
    );
    state.phase = 'main';
    state.players[0].resources.brick = 5;
    state.players[1].pyramidContributions = 1; // p2 has 1, p3 has 0

    state = applyAction(state, { type: 'CONTRIBUTE_PYRAMID', playerId: 'p1', resource: 'brick' });
    state = applyAction(state, { type: 'CONTRIBUTE_PYRAMID', playerId: 'p1', resource: 'brick' });
    expect(state.expansions.pyramidBlocksBuilt).toBe(2);
    expect(state.expansions.pharaohBlessingOwnerId).toBe('p1');
    expect(state.expansions.pharaohCurseOwnerId).toBe('p3');
    // p1 gets +3 VP (2 base + 3 = 5), p3 gets -2 VP (2 base - 2 = 0)
    expect(state.players[0].visibleVp).toBe(5);
    expect(state.players[2].visibleVp).toBe(0);
  });

  it('plays Historical: The Great Wall (4 northern wall sections & Top Wall Builder)', () => {
    let state = completeSetup(
      createGame({
        mode: 'historical_great_wall',
        addons: [],
        mapId: 'historical_frontier',
        layout: 'balanced_random',
        vpTarget: 12,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 2025,
        seats: makeSeats(3),
      })
    );
    const wallEdges = Object.values(state.board.edges).filter((e) => e.wallSectionIndex != null);
    expect(wallEdges.length).toBeGreaterThanOrEqual(4);

    state.phase = 'main';
    state.players[0].resources.brick = 5;
    state = applyAction(state, { type: 'REINFORCE_GREAT_WALL', playerId: 'p1', sectionIndex: 0, resource: 'brick' });
    state = applyAction(state, { type: 'REINFORCE_GREAT_WALL', playerId: 'p1', sectionIndex: 1, resource: 'brick' });
    expect(state.expansions.wallSections[0]).toBe(2);
    expect(state.expansions.topWallBuilderId).toBe('p1');
  });

  it('plays Catan: New Energies (Fossil vs Renewable Power Plants & Climate Collapse win condition)', () => {
    let state = completeSetup(
      createGame({
        mode: 'new_energies',
        addons: [],
        mapId: 'new_energies_peninsula',
        layout: 'balanced_random',
        vpTarget: 10,
        turnTimerSeconds: 0,
        botSpeed: 'instant',
        seed: 3030,
        seats: makeSeats(3),
      })
    );
    state.phase = 'main';
    state.players[0].resources = { wood: 10, brick: 10, wool: 10, grain: 10, ore: 10 };

    const p1Verts = Object.values(state.board.vertices).filter((v) => v.building?.ownerId === 'p1');
    expect(p1Verts.length).toBe(2);

    // Build 1 Renewable Plant -> lowers pollution & grants +1 VP
    const beforePoll = state.expansions.globalPollution;
    state = applyAction(state, {
      type: 'BUILD_POWER_PLANT',
      playerId: 'p1',
      vertexId: p1Verts[0].id,
      kind: 'renewable',
    });
    expect(state.expansions.globalPollution).toBe(beforePoll - 4);
    expect(state.players[0].renewablePlantsBuilt).toBe(1);

    // Push pollution to 90 and build a Fossil Plant -> triggers 100% Climate Collapse where lowest fossil player wins!
    state.expansions.globalPollution = 90;
    state = applyAction(state, {
      type: 'BUILD_POWER_PLANT',
      playerId: 'p1',
      vertexId: p1Verts[1].id,
      kind: 'fossil',
    });
    expect(state.phase).toBe('game_over');
    // p2 and p3 have 0 fossil plants while p1 has 1, so p2 (or p3) wins climate collapse!
    expect(state.winnerId).not.toBe('p1');
    expect(state.winReason).toContain('100%');
  });
});
