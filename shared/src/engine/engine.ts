import {
  ALL_COMMODITIES,
  ALL_RESOURCES,
  emptyCommodities,
  emptyResources,
  type CommodityType,
  type ResourceType,
  type TradeableGood,
} from '../types/resources.js';
import type { GameAction } from '../types/actions.js';
import type {
  DevCardInstance,
  DevCardType,
  DiceRollResult,
  EventDieFace,
  ExpansionStates,
  GameState,
  PlayerState,
} from '../types/game.js';
import type { GameConfig } from '../types/lobby.js';
import { getMapDefinition } from '../maps/index.js';
import { getActiveExpansionModules } from '../expansions/registry.js';
import { hasAddon, isCitiesAndKnights, isSeafarers } from '../expansions/compatibility.js';
import { createRng, type StatefulRng } from './rng.js';
import { buildBoardFromMap, isLandTerrain } from './board.js';
import { updateLongestRoadAward } from './longestRoad.js';
import { checkVictory, recomputeAllVictoryPoints } from './scoring.js';
import { revealAdjacentFogHexes } from '../expansions/seafarers.js';
import {
  appendLog,
  emitNotification,
  getActivePlayer,
  getPlayer,
  getPlayerHandLimit,
  getPlayerMaritimeRatio,
  giveCommodityFromBank,
  giveResourceFromBank,
  hasGoods,
  isCommodity,
  isEdgeConnectedToPlayerNetwork,
  isVertexConnectedToPlayerRoad,
  payGoodsToBank,
  pickRandomCardFromPlayer,
  satisfiesDistanceRule,
  terrainToCommodity,
  terrainToResource,
  totalHandCards,
} from './helpers.js';

export const BUILD_COSTS = {
  road: { wood: 1, brick: 1 },
  ship: { wood: 1, wool: 1 },
  settlement: { wood: 1, brick: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  dev_card: { wool: 1, grain: 1, ore: 1 },
  city_wall: { brick: 2 },
  knight: { wool: 1, ore: 1 },
  activate_knight: { grain: 1 },
  harbor_settlement: { grain: 2, ore: 2 },
  settler: { wood: 1, brick: 1, wool: 1, grain: 1 },
  crew: { wood: 1, wool: 1 },
  fossil_plant: { wood: 1, brick: 1, ore: 1 },
  renewable_plant: { ore: 2, grain: 2, wool: 1 },
} as const;

export function createBaseDevDeck(rng: StatefulRng, expanded56 = false): DevCardInstance[] {
  const counts: Record<DevCardType, number> = expanded56
    ? { knight: 20, victory_point: 5, road_building: 3, year_of_plenty: 3, monopoly: 3 }
    : { knight: 14, victory_point: 5, road_building: 2, year_of_plenty: 2, monopoly: 2 };

  const deck: DevCardInstance[] = [];
  let idx = 0;
  for (const [type, count] of Object.entries(counts)) {
    for (let i = 0; i < count; i++) {
      deck.push({
        id: `dev_${idx++}_${type}`,
        type: type as DevCardType,
        boughtOnTurn: -1,
        played: false,
      });
    }
  }
  return rng.shuffle(deck);
}

function createInitialExpansionStates(): ExpansionStates {
  return {
    barbarianPosition: 0,
    barbariansHaveAttacked: false,
    metropolisOwners: { trade: null, politics: null, science: null },
    progressDecks: { trade: [], politics: [], science: [] },
    pendingDowngradePlayerIds: [],
    eventDeck: [],
    eventDiscard: [],
    fishBag: [],
    oilDisasterTrack: 0,
    floodCount: 0,
    championOfEnvironmentId: null,
    favorSupply: [],
    explorerShips: {},
    missionLeaders: { landDiscovery: null, pirateLairs: null, spiceTrade: null },
    pyramidBlocksBuilt: 0,
    pyramidTotalBlocks: 12,
    pyramidComplete: false,
    pharaohBlessingOwnerId: null,
    pharaohCurseOwnerId: null,
    wallSections: [1, 1, 1, 1],
    steppeRaiderTrack: 0,
    topWallBuilderId: null,
    globalPollution: 0,
    cleanEnergyLeaderId: null,
  };
}

export function createGame(config: GameConfig): GameState {
  const seed = config.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = createRng(seed);
  const mapDef = getMapDefinition(config.mapId);
  const board = buildBoardFromMap(mapDef, config.layout, rng);
  const modules = getActiveExpansionModules(config);

  for (const mod of modules) {
    mod.setupBoard?.(board, config, rng);
  }

  const players: PlayerState[] = config.seats.map((seat) => ({
    id: seat.playerId,
    seatIndex: seat.seatIndex,
    name: seat.name,
    color: seat.color,
    kind: seat.kind,
    botDifficulty: seat.botDifficulty,
    connected: seat.connected,
    resources: emptyResources(),
    commodities: emptyCommodities(),
    devCards: [],
    progressCards: [],
    roadsRemaining: 15,
    shipsRemaining: 15,
    settlementsRemaining: 5,
    citiesRemaining: 4,
    cityWallsRemaining: 3,
    knightsRemaining: { 1: 2, 2: 2, 3: 2 },
    playedKnights: 0,
    playedDevCardThisTurn: false,
    movedShipThisTurn: false,
    visitedIslandIds: [],
    foreignIslandBonusVp: 0,
    improvements: { trade: 0, politics: 0, science: 0 },
    defenderOfCatanVp: 0,
    fishTokens: [],
    hasOldBoot: false,
    oilTokens: 0,
    sequesteredOil: 0,
    favorTokens: [],
    frenemiesVp: 0,
    connectedOpponentIds: [],
    gold: 0,
    goldBuysThisTurn: 0,
    missionProgress: { landDiscovery: 0, pirateLairs: 0, spiceTrade: 0 },
    pyramidContributions: 0,
    wallContributions: 0,
    fossilPlantsBuilt: 0,
    renewablePlantsBuilt: 0,
    cleanEnergyResearchVp: 0,
    visibleVp: 0,
    totalVp: 0,
  }));

  const state: GameState = {
    id: `game_${seed.toString(36)}`,
    config,
    turnNumber: 1,
    phase: 'setup_forward',
    activePlayerIndex: 0,
    specialBuildingPlayerIndex: null,
    setupStep: 'settlement',
    setupLastVertexId: null,
    board,
    players,
    bank: { wood: 19, brick: 19, wool: 19, grain: 19, ore: 19 },
    commodityBank: { cloth: 12, coin: 12, paper: 12 },
    devDeck: isCitiesAndKnights(config) ? [] : createBaseDevDeck(rng, false),
    longestRoadOwnerId: null,
    longestRoadLength: 0,
    largestArmyOwnerId: null,
    largestArmySize: 0,
    harbormasterOwnerId: null,
    harbormasterPoints: 0,
    lastRoll: null,
    diceHistogram: { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0, 11: 0, 12: 0 },
    pendingDiscardPlayerIds: [],
    pendingStealVictimIds: [],
    pendingStealIsPirate: false,
    pendingGoldPicks: {},
    pendingAqueductPlayerIds: [],
    freeRoadsRemaining: 0,
    activeTrades: [],
    expansions: createInitialExpansionStates(),
    rngState: rng.getState(),
    winnerId: null,
    winReason: null,
    log: [],
    notifications: [],
  };

  for (const mod of modules) {
    mod.setupState?.(state, config, rng);
  }

  recomputeAllVictoryPoints(state);
  appendLog(state, `Match started on ${mapDef.name} (Target: ${config.vpTarget} VP).`, 'system');
  state.rngState = rng.getState();
  return state;
}

export function isRobberTargetLegal(state: GameState, hexId: string, movePirate = false): boolean {
  const hex = state.board.hexes[hexId];
  if (!hex) return false;
  if (movePirate) {
    if (hex.terrain !== 'sea' && hex.terrain !== 'fog' && hex.terrain !== 'pirate_lair') return false;
    if (hexId === state.board.pirateHexId) return false;
  } else {
    if (!isLandTerrain(hex.terrain) || hex.flooded) return false;
    if (hexId === state.board.robberHexId) return false;
  }

  // Friendly Robber check: cannot block any player with <= 2 visible VP
  if (hasAddon(state.config, 'friendly_robber')) {
    const activeId = state.players[state.activePlayerIndex].id;
    const touchesLowVpOpponent = Object.values(state.board.vertices).some((v) => {
      if (!v.hexIds.includes(hexId) || !v.building) return false;
      if (v.building.ownerId === activeId) return false;
      const owner = state.players.find((p) => p.id === v.building!.ownerId);
      return owner ? owner.visibleVp <= 2 : false;
    });
    if (touchesLowVpOpponent) return false;
  }

  return true;
}

export function getStealVictimsForHex(
  state: GameState,
  hexId: string,
  activePlayerId: string,
  isPirate = false
): string[] {
  const victims = new Set<string>();
  if (isPirate) {
    for (const e of Object.values(state.board.edges)) {
      if (!e.hexIds.includes(hexId)) continue;
      if (e.route?.kind === 'ship' && e.route.ownerId !== activePlayerId) {
        const p = getPlayer(state, e.route.ownerId);
        if (totalHandCards(p) > 0) victims.add(p.id);
      }
    }
  } else {
    for (const v of Object.values(state.board.vertices)) {
      if (!v.hexIds.includes(hexId)) continue;
      if (v.building && v.building.ownerId !== activePlayerId) {
        const p = getPlayer(state, v.building.ownerId);
        if (totalHandCards(p) > 0) victims.add(p.id);
      }
    }
  }
  return Array.from(victims);
}

/**
 * Resolve pending sub-phases cleanly in priority order:
 * barbarian_downgrade -> discard -> move_robber -> steal -> gold_pick -> aqueduct_pick -> main
 */
export function advancePendingSubPhase(state: GameState): void {
  if (state.phase === 'game_over') return;
  if (state.expansions.pendingDowngradePlayerIds.length > 0) {
    state.phase = 'barbarian_downgrade';
    return;
  }
  if (state.pendingDiscardPlayerIds.length > 0) {
    state.phase = 'discard';
    return;
  }
  if (state.pendingStealVictimIds.length > 0) {
    state.phase = 'steal';
    return;
  }
  if (Object.keys(state.pendingGoldPicks).length > 0) {
    state.phase = 'gold_pick';
    return;
  }
  if (state.pendingAqueductPlayerIds.length > 0) {
    state.phase = 'aqueduct_pick';
    return;
  }
  state.phase = 'main';
}

export function distributeProductionForRoll(
  state: GameState,
  roll: DiceRollResult,
  rng: StatefulRng
): void {
  const sum = roll.sum;
  if (sum === 7) return;

  const isCK = isCitiesAndKnights(state.config);
  const owedResources: Record<ResourceType, Map<string, number>> = {
    wood: new Map(),
    brick: new Map(),
    wool: new Map(),
    grain: new Map(),
    ore: new Map(),
  };
  const owedCommodities: Record<CommodityType, Map<string, number>> = {
    cloth: new Map(),
    coin: new Map(),
    paper: new Map(),
  };
  const receivedAny = new Set<string>();
  const floatingCallouts: Array<{ hexId: string; text: string; color: string }> = [];
  const summaryParts: string[] = [];

  for (const hex of Object.values(state.board.hexes)) {
    if (hex.numberToken !== sum) continue;
    if (hex.id === state.board.robberHexId || hex.flooded) continue;

    for (const v of Object.values(state.board.vertices)) {
      if (!v.hexIds.includes(hex.id) || !v.building) continue;
      const ownerId = v.building.ownerId;
      const isCity = v.building.kind === 'city';
      // New Energies: Fossil Power Plant boosts adjacent hex output by +1
      const plantBoost = v.powerPlant?.kind === 'fossil' ? 1 : 0;

      if (hex.terrain === 'gold_field') {
        const picks = (isCity ? 2 : 1) + plantBoost;
        state.pendingGoldPicks[ownerId] = (state.pendingGoldPicks[ownerId] ?? 0) + picks;
        receivedAny.add(ownerId);
        continue;
      }

      if (hex.terrain === 'oil_field') {
        const owner = getPlayer(state, ownerId);
        const amount = (isCity ? 2 : 1) + plantBoost;
        owner.oilTokens += amount;
        receivedAny.add(ownerId);
        appendLog(state, `${owner.name} extracted ${amount} Oil from an Oil Field.`, 'expansion', ownerId);
        continue;
      }

      const res = terrainToResource(hex.terrain);
      if (!res) continue;

      if (isCK && isCity) {
        const comm = terrainToCommodity(hex.terrain);
        if (comm) {
          owedResources[res].set(ownerId, (owedResources[res].get(ownerId) ?? 0) + 1 + plantBoost);
          owedCommodities[comm].set(ownerId, (owedCommodities[comm].get(ownerId) ?? 0) + 1);
          continue;
        }
      }

      const qty = (isCity ? 2 : 1) + plantBoost;
      owedResources[res].set(ownerId, (owedResources[res].get(ownerId) ?? 0) + qty);
      floatingCallouts.push({ hexId: hex.id, text: `+${qty} ${res.toUpperCase()}`, color: '#fde047' });
    }
  }

  // Strict Bank Shortage Rule for resources
  for (const res of ALL_RESOURCES) {
    const map = owedResources[res];
    if (map.size === 0) continue;
    let totalOwed = 0;
    for (const qty of map.values()) totalOwed += qty;

    if (totalOwed <= state.bank[res]) {
      for (const [pId, qty] of map.entries()) {
        giveResourceFromBank(state, getPlayer(state, pId), res, qty);
        receivedAny.add(pId);
      }
      summaryParts.push(`+${totalOwed} ${res}`);
    } else if (map.size === 1) {
      // Only 1 player owed -> takes remaining bank
      const [[pId]] = Array.from(map.entries());
      const rem = giveResourceFromBank(state, getPlayer(state, pId), res, state.bank[res]);
      if (rem > 0) {
        receivedAny.add(pId);
        summaryParts.push(`+${rem} ${res}`);
      }
    } else {
      appendLog(state, `Bank shortage on ${res}: no player receives ${res} this roll.`, 'roll');
    }
  }

  // Strict Bank Shortage Rule for commodities
  for (const comm of ALL_COMMODITIES) {
    const map = owedCommodities[comm];
    if (map.size === 0) continue;
    let totalOwed = 0;
    for (const qty of map.values()) totalOwed += qty;

    if (totalOwed <= state.commodityBank[comm]) {
      for (const [pId, qty] of map.entries()) {
        giveCommodityFromBank(state, getPlayer(state, pId), comm, qty);
        receivedAny.add(pId);
      }
    } else if (map.size === 1) {
      const [[pId]] = Array.from(map.entries());
      const rem = giveCommodityFromBank(state, getPlayer(state, pId), comm, state.commodityBank[comm]);
      if (rem > 0) receivedAny.add(pId);
    }
  }

  // C&K Aqueduct (Science Level 3): any player receiving 0 resources/commodities picks 1 free resource
  if (isCK) {
    for (const p of state.players) {
      if (p.improvements.science >= 3 && !receivedAny.has(p.id)) {
        state.pendingAqueductPlayerIds.push(p.id);
      }
    }
  }

  // Explorers & Pirates: receive 1 Gold whenever a non-7 roll yields no resources
  if (state.config.mode === 'explorers_and_pirates') {
    for (const p of state.players) {
      if (!receivedAny.has(p.id)) {
        p.gold += 1;
      }
    }
  }

  // Expansion resource production hooks (e.g., Fishermen of Catan)
  for (const mod of getActiveExpansionModules(state.config)) {
    mod.onResourceProduction?.(state, roll, rng);
  }

  const roller = state.players[state.activePlayerIndex];
  emitNotification(state, {
    tier: 'spotlight',
    category: 'roll',
    actorId: roller.id,
    title: `${roller.name} rolled ${roll.sum}!`,
    detail:
      roll.eventCard?.kind && roll.eventCard.kind !== 'standard'
        ? `${roll.eventCard.title} • ${summaryParts.join(', ') || 'No resources'}`
        : summaryParts.length > 0
          ? `${summaryParts.join(', ')} produced`
          : 'No resources produced',
    dice: { die1: roll.die1, die2: roll.die2, sum: roll.sum, eventDie: roll.eventDie },
    floatingCallouts: floatingCallouts.slice(0, 12),
  });
}

export function getLegalActions(state: GameState, playerId: string): GameAction[] {
  if (state.phase === 'game_over') return [];
  const actions: GameAction[] = [];
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return [];

  const active = getActivePlayer(state);

  // Setup phases
  if (state.phase === 'setup_forward' || state.phase === 'setup_reverse') {
    if (active.id !== playerId) return [];
    if (state.setupStep === 'settlement') {
      for (const v of Object.values(state.board.vertices)) {
        // In E&P, initial settlements must be on home island (islandId === 1)
        if (state.config.mode === 'explorers_and_pirates') {
          const onHome = v.hexIds.some((hId) => state.board.hexes[hId]?.islandId === 1);
          if (!onHome) continue;
        }
        if (satisfiesDistanceRule(state, v.id)) {
          actions.push({ type: 'PLACE_INITIAL_SETTLEMENT', playerId, vertexId: v.id });
        }
      }
    } else if (state.setupStep === 'road' && state.setupLastVertexId) {
      const lastV = state.board.vertices[state.setupLastVertexId];
      for (const eId of lastV.edgeIds) {
        const e = state.board.edges[eId];
        if (!e || e.route) continue;
        if (e.isLand || (isSeafarers(state.config) && e.isSea)) {
          actions.push({ type: 'PLACE_INITIAL_ROAD', playerId, edgeId: eId });
        }
      }
    }
    return actions;
  }

  // Discard phase
  if (state.phase === 'discard') {
    if (!state.pendingDiscardPlayerIds.includes(playerId)) return [];
    const need = Math.floor(totalHandCards(player) / 2);
    // Provide a canonical valid discard suggestion (UI/Bots can pass any valid combination totaling `need`)
    const sample: Partial<Record<ResourceType, number>> = {};
    const sampleComm: Partial<Record<CommodityType, number>> = {};
    let rem = need;
    for (const r of ALL_RESOURCES) {
      const take = Math.min(rem, player.resources[r]);
      if (take > 0) {
        sample[r] = take;
        rem -= take;
      }
    }
    for (const c of ALL_COMMODITIES) {
      const take = Math.min(rem, player.commodities[c]);
      if (take > 0) {
        sampleComm[c] = take;
        rem -= take;
      }
    }
    actions.push({ type: 'DISCARD_CARDS', playerId, resources: sample, commodities: sampleComm });
    return actions;
  }

  // Move Robber / Pirate phase
  if (state.phase === 'move_robber') {
    if (active.id !== playerId) return [];
    for (const hex of Object.values(state.board.hexes)) {
      if (isRobberTargetLegal(state, hex.id, false)) {
        actions.push({ type: 'MOVE_ROBBER', playerId, hexId: hex.id, movePirate: false });
      }
      if (isSeafarers(state.config) && isRobberTargetLegal(state, hex.id, true)) {
        actions.push({ type: 'MOVE_ROBBER', playerId, hexId: hex.id, movePirate: true });
      }
    }
    return actions;
  }

  // Steal phase
  if (state.phase === 'steal') {
    if (active.id !== playerId) return [];
    for (const victimId of state.pendingStealVictimIds) {
      actions.push({ type: 'STEAL_CARD', playerId, victimId });
    }
    return actions;
  }

  // Gold Field pick
  if (state.phase === 'gold_pick') {
    const count = state.pendingGoldPicks[playerId] ?? 0;
    if (count <= 0) return [];
    for (const r of ALL_RESOURCES) {
      actions.push({ type: 'PICK_GOLD_RESOURCES', playerId, resources: Array(count).fill(r) });
    }
    return actions;
  }

  // Aqueduct pick
  if (state.phase === 'aqueduct_pick') {
    if (!state.pendingAqueductPlayerIds.includes(playerId)) return [];
    for (const r of ALL_RESOURCES) {
      if (state.bank[r] > 0) {
        actions.push({ type: 'PICK_AQUEDUCT_RESOURCE', playerId, resource: r });
      }
    }
    if (actions.length === 0) {
      actions.push({ type: 'PICK_AQUEDUCT_RESOURCE', playerId, resource: 'wood' });
    }
    return actions;
  }

  // Barbarian City Downgrade (C&K)
  if (state.phase === 'barbarian_downgrade') {
    if (!state.expansions.pendingDowngradePlayerIds.includes(playerId)) return [];
    for (const v of Object.values(state.board.vertices)) {
      if (v.building?.ownerId === playerId && v.building.kind === 'city' && !v.building.metropolis) {
        actions.push({ type: 'DOWNGRADE_CITY', playerId, vertexId: v.id });
      }
    }
    return actions;
  }

  // Pre-roll phase
  if (state.phase === 'pre_roll') {
    if (active.id !== playerId) return [];
    actions.push({ type: 'ROLL_DICE', playerId });
    // Pre-roll Base Knight
    if (
      !isCitiesAndKnights(state.config) &&
      !player.playedDevCardThisTurn &&
      player.devCards.some((c) => c.type === 'knight' && !c.played && c.boughtOnTurn < state.turnNumber)
    ) {
      actions.push({ type: 'PLAY_DEV_KNIGHT', playerId });
    }
    // Expansion pre-roll hooks (e.g., C&K Alchemist)
    for (const mod of getActiveExpansionModules(state.config)) {
      if (mod.getLegalActions) actions.push(...mod.getLegalActions(state, playerId));
    }
    return actions;
  }

  // Domestic trade responses (any non-active target player during main phase)
  if (state.phase === 'main' && active.id !== playerId) {
    for (const trade of state.activeTrades) {
      if (trade.fromPlayerId === playerId) continue;
      if (trade.toPlayerId !== null && trade.toPlayerId !== playerId) continue;
      if (trade.responses[playerId] === 'pending') {
        if (hasGoods(player, trade.requesting)) {
          actions.push({ type: 'RESPOND_TRADE', playerId, tradeId: trade.id, accept: true });
        }
        actions.push({ type: 'RESPOND_TRADE', playerId, tradeId: trade.id, accept: false });
      }
    }
    return actions;
  }

  // Special Building Phase (5-6P) or Main Phase (Active Player)
  const isSpecialBuilding = state.phase === 'special_building';
  if (active.id !== playerId) return [];

  // Free roads from Road Building Dev Card / Progress Card
  if (state.freeRoadsRemaining > 0) {
    let added = false;
    if (player.roadsRemaining > 0) {
      for (const e of Object.values(state.board.edges)) {
        if (isEdgeConnectedToPlayerNetwork(state, playerId, e.id, 'road')) {
          actions.push({ type: 'BUILD_ROAD', playerId, edgeId: e.id });
          added = true;
        }
      }
    }
    if (!added) {
      // No legal road spots left, allow ending turn
      actions.push({ type: 'END_TURN', playerId });
    }
    return actions;
  }

  // Build Road
  if (player.roadsRemaining > 0 && hasGoods(player, BUILD_COSTS.road)) {
    for (const e of Object.values(state.board.edges)) {
      if (isEdgeConnectedToPlayerNetwork(state, playerId, e.id, 'road')) {
        actions.push({ type: 'BUILD_ROAD', playerId, edgeId: e.id });
      }
    }
  }

  // Build Settlement
  if (player.settlementsRemaining > 0 && hasGoods(player, BUILD_COSTS.settlement)) {
    for (const v of Object.values(state.board.vertices)) {
      if (satisfiesDistanceRule(state, v.id) && isVertexConnectedToPlayerRoad(state, playerId, v.id)) {
        actions.push({ type: 'BUILD_SETTLEMENT', playerId, vertexId: v.id });
      }
    }
  }

  // Build City (not in E&P which uses Harbor Settlements instead)
  if (state.config.mode !== 'explorers_and_pirates' && player.citiesRemaining > 0) {
    const cityCost = player.medicineDiscountActive ? { grain: 1, ore: 2 } : BUILD_COSTS.city;
    if (hasGoods(player, cityCost)) {
      for (const v of Object.values(state.board.vertices)) {
        if (v.building?.ownerId === playerId && v.building.kind === 'settlement') {
          actions.push({ type: 'BUILD_CITY', playerId, vertexId: v.id });
        }
      }
    }
  }

  // Buy Base Dev Card (only when not C&K and not E&P)
  if (
    !isCitiesAndKnights(state.config) &&
    state.config.mode !== 'explorers_and_pirates' &&
    state.devDeck.length > 0 &&
    hasGoods(player, BUILD_COSTS.dev_card)
  ) {
    actions.push({ type: 'BUY_DEV_CARD', playerId });
  }

  if (isSpecialBuilding) {
    // Expansion build-only actions in special building phase
    for (const mod of getActiveExpansionModules(state.config)) {
      if (mod.getLegalActions) actions.push(...mod.getLegalActions(state, playerId));
    }
    actions.push({ type: 'PASS_SPECIAL_BUILDING', playerId });
    return actions;
  }

  // Main-phase-only actions (Trading, Playing Dev Cards, Expansion Actions, End Turn)
  if (!isCitiesAndKnights(state.config) && !player.playedDevCardThisTurn) {
    const playable = player.devCards.filter((c) => !c.played && c.boughtOnTurn < state.turnNumber);
    if (playable.some((c) => c.type === 'knight')) {
      actions.push({ type: 'PLAY_DEV_KNIGHT', playerId });
    }
    if (playable.some((c) => c.type === 'road_building') && player.roadsRemaining > 0) {
      actions.push({ type: 'PLAY_DEV_ROAD_BUILDING', playerId });
    }
    if (playable.some((c) => c.type === 'year_of_plenty')) {
      for (const r1 of ALL_RESOURCES) {
        if (state.bank[r1] > 0) {
          actions.push({ type: 'PLAY_DEV_YEAR_OF_PLENTY', playerId, resources: [r1, r1] });
        }
      }
    }
    if (playable.some((c) => c.type === 'monopoly')) {
      for (const r of ALL_RESOURCES) {
        actions.push({ type: 'PLAY_DEV_MONOPOLY', playerId, resource: r });
      }
    }
  }

  // Maritime Trade
  const tradeableGoods: TradeableGood[] = isCitiesAndKnights(state.config)
    ? [...ALL_RESOURCES, ...ALL_COMMODITIES]
    : [...ALL_RESOURCES];
  for (const give of tradeableGoods) {
    const ratio = getPlayerMaritimeRatio(state, player, give);
    const have = isCommodity(give) ? player.commodities[give] : player.resources[give];
    if (have >= ratio) {
      for (const receive of ALL_RESOURCES) {
        if (receive === give || state.bank[receive] <= 0) continue;
        actions.push({ type: 'MARITIME_TRADE', playerId, give, giveCount: ratio, receive });
      }
    }
  }

  // Execute accepted domestic trades
  for (const trade of state.activeTrades) {
    if (trade.fromPlayerId !== playerId) continue;
    for (const [partnerId, resp] of Object.entries(trade.responses)) {
      if (resp === 'accepted') {
        actions.push({ type: 'EXECUTE_TRADE', playerId, tradeId: trade.id, partnerId });
      }
    }
  }

  // Expansion hooks
  for (const mod of getActiveExpansionModules(state.config)) {
    if (mod.getLegalActions) {
      actions.push(...mod.getLegalActions(state, playerId));
    }
  }

  actions.push({ type: 'END_TURN', playerId });
  return actions;
}

export function applyAction(prevState: GameState, action: GameAction): GameState {
  if (prevState.phase === 'game_over') {
    throw new Error('Game is already over.');
  }
  const state: GameState = structuredClone(prevState);
  const rng = createRng(state.rngState);
  const modules = getActiveExpansionModules(state.config);

  const prevAwards = {
    lr: state.longestRoadOwnerId,
    la: state.largestArmyOwnerId,
    hm: state.harbormasterOwnerId,
    env: state.expansions.championOfEnvironmentId,
    pharaoh: state.expansions.pharaohBlessingOwnerId,
    clean: state.expansions.cleanEnergyLeaderId,
  };
  const prevLogLen = state.log.length;

  // Allow active expansion modules to handle expansion-specific actions
  for (const mod of modules) {
    if (mod.applyAction && mod.applyAction(state, action, rng)) {
      updateLongestRoadAward(state);
      checkVictory(state);
      emitExpansionAndAwardNotifs(state, action.playerId, prevLogLen, prevAwards);
      state.rngState = rng.getState();
      return state;
    }
  }

  const player = getPlayer(state, action.playerId);

  switch (action.type) {
    case 'PLACE_INITIAL_SETTLEMENT': {
      if (state.phase !== 'setup_forward' && state.phase !== 'setup_reverse') {
        throw new Error('Not in initial setup phase.');
      }
      if (getActivePlayer(state).id !== player.id || state.setupStep !== 'settlement') {
        throw new Error('Not your turn to place an initial settlement.');
      }
      if (!satisfiesDistanceRule(state, action.vertexId)) {
        throw new Error('Vertex violates distance rule or is not land.');
      }
      const v = state.board.vertices[action.vertexId];
      const isSecondPlacement = state.phase === 'setup_reverse';
      const placeCity = isSecondPlacement && isCitiesAndKnights(state.config);

      v.building = { ownerId: player.id, kind: placeCity ? 'city' : 'settlement' };
      if (placeCity) player.citiesRemaining -= 1;
      else player.settlementsRemaining -= 1;

      // Track starting island id
      for (const hId of v.hexIds) {
        const isl = state.board.hexes[hId]?.islandId;
        if (isl && !player.visitedIslandIds.includes(isl)) {
          player.visitedIslandIds.push(isl);
        }
      }

      // 2nd settlement/city yields 1 starting resource per adjacent producing land hex
      if (isSecondPlacement) {
        for (const hId of v.hexIds) {
          const h = state.board.hexes[hId];
          if (!h) continue;
          const res = terrainToResource(h.terrain);
          if (res) giveResourceFromBank(state, player, res, 1);
        }
      }

      state.setupLastVertexId = v.id;
      state.setupStep = 'road';
      appendLog(
        state,
        `${player.name} placed initial ${placeCity ? 'City' : 'Settlement'}.`,
        'build',
        player.id
      );
      break;
    }

    case 'PLACE_INITIAL_ROAD': {
      if (state.phase !== 'setup_forward' && state.phase !== 'setup_reverse') {
        throw new Error('Not in initial setup phase.');
      }
      if (getActivePlayer(state).id !== player.id || state.setupStep !== 'road' || !state.setupLastVertexId) {
        throw new Error('Not your turn to place an initial road.');
      }
      const edge = state.board.edges[action.edgeId];
      if (!edge || edge.route || (edge.v1 !== state.setupLastVertexId && edge.v2 !== state.setupLastVertexId)) {
        throw new Error('Initial road must connect to the settlement just placed.');
      }
      const kind: 'road' | 'ship' = !edge.isLand && isSeafarers(state.config) ? 'ship' : 'road';
      if (kind === 'road' && !edge.isLand) {
        throw new Error('Cannot place a road on open sea.');
      }
      edge.route = { ownerId: player.id, kind, placedOnTurn: 0 };
      if (kind === 'ship') player.shipsRemaining -= 1;
      else player.roadsRemaining -= 1;

      state.setupStep = 'settlement';
      state.setupLastVertexId = null;

      // Advance Snake Draft
      if (state.phase === 'setup_forward') {
        if (state.activePlayerIndex < state.players.length - 1) {
          state.activePlayerIndex += 1;
        } else {
          state.phase = 'setup_reverse';
        }
      } else {
        if (state.activePlayerIndex > 0) {
          state.activePlayerIndex -= 1;
        } else {
          state.phase = 'pre_roll';
          state.activePlayerIndex = 0;
        }
      }
      break;
    }

    case 'ROLL_DICE': {
      if (state.phase !== 'pre_roll' || getActivePlayer(state).id !== player.id) {
        throw new Error('Cannot roll dice right now.');
      }

      let die1 = rng.int(1, 6);
      let die2 = rng.int(1, 6);
      if (action.alchemistDice && player.alchemistUsedThisTurn) {
        die1 = Math.max(1, Math.min(6, action.alchemistDice[0]));
        die2 = Math.max(1, Math.min(6, action.alchemistDice[1]));
      }
      const roll: DiceRollResult = { die1, die2, sum: die1 + die2 };

      if (isCitiesAndKnights(state.config)) {
        roll.redDie = die2;
        const faces: EventDieFace[] = ['barbarian', 'barbarian', 'barbarian', 'trade', 'politics', 'science'];
        roll.eventDie = faces[rng.int(0, faces.length - 1)];
      }

      // Let modules (Balanced Event Deck, C&K Event Die, Great Wall Raiders) intercept/modify roll
      for (const mod of modules) {
        mod.onDiceOrEventRoll?.(state, roll, rng);
      }

      state.lastRoll = roll;
      state.diceHistogram[roll.sum] = (state.diceHistogram[roll.sum] ?? 0) + 1;
      appendLog(
        state,
        `${player.name} rolled ${roll.sum} (${roll.die1} + ${roll.die2})${roll.eventDie ? ` [Event: ${roll.eventDie}]` : ''}.`,
        'roll',
        player.id
      );

      if ((state.phase as string) === 'game_over') break;

      if (roll.sum === 7) {
        // Check discards
        state.pendingDiscardPlayerIds = state.players
          .filter((p) => totalHandCards(p) > getPlayerHandLimit(state, p))
          .map((p) => p.id);

        emitNotification(state, {
          tier: 'spotlight',
          category: 'robber',
          actorId: player.id,
          title: `${player.name} rolled 7 — ROBBER AWAKENS!`,
          detail:
            state.pendingDiscardPlayerIds.length > 0
              ? `${state.pendingDiscardPlayerIds.length} player(s) must discard half their hand`
              : 'Move the Robber to block a hex!',
          dice: { die1: roll.die1, die2: roll.die2, sum: 7, eventDie: roll.eventDie },
        });

        // In C&K, Barbarian Attack resolves BEFORE a 7's discard/robber!
        if (state.expansions.pendingDowngradePlayerIds.length > 0) {
          state.phase = 'barbarian_downgrade';
        } else {
          const robberActive = !isCitiesAndKnights(state.config) || state.expansions.barbariansHaveAttacked;
          if (state.pendingDiscardPlayerIds.length > 0) {
            state.phase = 'discard';
          } else if (robberActive) {
            state.phase = 'move_robber';
          } else {
            advancePendingSubPhase(state);
          }
        }
      } else {
        distributeProductionForRoll(state, roll, rng);
        advancePendingSubPhase(state);
      }
      break;
    }

    case 'DISCARD_CARDS': {
      if (state.phase !== 'discard' || !state.pendingDiscardPlayerIds.includes(player.id)) {
        throw new Error('Player does not need to discard.');
      }
      const required = Math.floor(totalHandCards(player) / 2);
      let count = 0;
      for (const r of ALL_RESOURCES) {
        const amt = action.resources[r] ?? 0;
        if (amt < 0 || amt > player.resources[r]) throw new Error(`Invalid discard amount for ${r}.`);
        count += amt;
      }
      for (const c of ALL_COMMODITIES) {
        const amt = action.commodities?.[c] ?? 0;
        if (amt < 0 || amt > player.commodities[c]) throw new Error(`Invalid discard amount for ${c}.`);
        count += amt;
      }
      if (count !== required) {
        throw new Error(`Must discard exactly ${required} cards (got ${count}).`);
      }
      payGoodsToBank(state, player, { ...action.resources, ...action.commodities });
      state.pendingDiscardPlayerIds = state.pendingDiscardPlayerIds.filter((id) => id !== player.id);
      appendLog(state, `${player.name} discarded ${required} cards.`, 'roll', player.id);
      emitNotification(state, {
        tier: 'toast',
        category: 'robber',
        actorId: player.id,
        title: `${player.name} discarded ${required} cards`,
      });

      if (state.pendingDiscardPlayerIds.length === 0) {
        const robberActive = !isCitiesAndKnights(state.config) || state.expansions.barbariansHaveAttacked;
        if (robberActive) {
          state.phase = 'move_robber';
        } else {
          advancePendingSubPhase(state);
        }
      }
      break;
    }

    case 'MOVE_ROBBER': {
      if (state.phase !== 'move_robber' || getActivePlayer(state).id !== player.id) {
        throw new Error('Cannot move robber/pirate right now.');
      }
      const isPirate = Boolean(action.movePirate && isSeafarers(state.config));
      if (!isRobberTargetLegal(state, action.hexId, isPirate)) {
        throw new Error('Illegal robber/pirate destination hex.');
      }

      if (isPirate) {
        if (state.board.pirateHexId && state.board.hexes[state.board.pirateHexId]) {
          state.board.hexes[state.board.pirateHexId].hasPirate = false;
        }
        state.board.pirateHexId = action.hexId;
        state.board.hexes[action.hexId].hasPirate = true;
      } else {
        if (state.board.robberHexId && state.board.hexes[state.board.robberHexId]) {
          state.board.hexes[state.board.robberHexId].hasRobber = false;
        }
        state.board.robberHexId = action.hexId;
        state.board.hexes[action.hexId].hasRobber = true;
      }

      const victims = getStealVictimsForHex(state, action.hexId, player.id, isPirate);

      // Frenemies hook: mercifully moving Robber to Desert or empty hex awards Favor Token
      if (
        !isPirate &&
        hasAddon(state.config, 'frenemies') &&
        victims.length === 0 &&
        state.expansions.favorSupply.length > 0
      ) {
        const token = state.expansions.favorSupply.pop()!;
        if (token === 'guild_vp') player.frenemiesVp += 1;
        else player.favorTokens.push(token);
        appendLog(state, `${player.name} earned a Frenemies Favor Token for a merciful Robber move!`, 'expansion', player.id);
      }

      if (victims.length === 1) {
        executeSteal(state, player, getPlayer(state, victims[0]), rng);
        state.pendingStealVictimIds = [];
        state.pendingStealIsPirate = false;
        advancePendingSubPhase(state);
      } else if (victims.length > 1) {
        state.pendingStealVictimIds = victims;
        state.pendingStealIsPirate = isPirate;
        state.phase = 'steal';
      } else {
        state.pendingStealVictimIds = [];
        state.pendingStealIsPirate = false;
        advancePendingSubPhase(state);
      }
      break;
    }

    case 'STEAL_CARD': {
      if (state.phase !== 'steal' || getActivePlayer(state).id !== player.id) {
        throw new Error('Not in steal phase.');
      }
      if (!state.pendingStealVictimIds.includes(action.victimId)) {
        throw new Error('Invalid steal target.');
      }
      executeSteal(state, player, getPlayer(state, action.victimId), rng);
      state.pendingStealVictimIds = [];
      state.pendingStealIsPirate = false;
      advancePendingSubPhase(state);
      break;
    }

    case 'PICK_GOLD_RESOURCES': {
      if (state.phase !== 'gold_pick') throw new Error('Not in gold pick phase.');
      const needed = state.pendingGoldPicks[player.id] ?? 0;
      if (needed <= 0 || action.resources.length !== needed) {
        throw new Error(`Must pick exactly ${needed} gold resources.`);
      }
      for (const r of action.resources) {
        giveResourceFromBank(state, player, r, 1);
      }
      delete state.pendingGoldPicks[player.id];
      appendLog(state, `${player.name} claimed ${action.resources.join(', ')} from Gold Field.`, 'expansion', player.id);
      advancePendingSubPhase(state);
      break;
    }

    case 'PICK_AQUEDUCT_RESOURCE': {
      if (state.phase !== 'aqueduct_pick' || !state.pendingAqueductPlayerIds.includes(player.id)) {
        throw new Error('Not eligible for Aqueduct pick.');
      }
      giveResourceFromBank(state, player, action.resource, 1);
      state.pendingAqueductPlayerIds = state.pendingAqueductPlayerIds.filter((id) => id !== player.id);
      appendLog(state, `${player.name} received 1 ${action.resource} via Aqueduct.`, 'expansion', player.id);
      advancePendingSubPhase(state);
      break;
    }

    case 'BUILD_ROAD': {
      assertMainOrSpecial(state, player.id);
      if (player.roadsRemaining <= 0) throw new Error('No roads remaining.');
      if (!isEdgeConnectedToPlayerNetwork(state, player.id, action.edgeId, 'road')) {
        throw new Error('Edge is not legally connected to your road network.');
      }
      if (state.freeRoadsRemaining > 0) {
        state.freeRoadsRemaining -= 1;
      } else {
        if (!hasGoods(player, BUILD_COSTS.road)) throw new Error('Insufficient resources for Road.');
        payGoodsToBank(state, player, BUILD_COSTS.road);
      }
      const edge = state.board.edges[action.edgeId];
      edge.route = { ownerId: player.id, kind: 'road', placedOnTurn: state.turnNumber };
      player.roadsRemaining -= 1;

      checkFrenemiesConnection(state, player, edge.id);
      if (isSeafarers(state.config)) {
        revealAdjacentFogHexes(state, edge.id, player.id);
      }
      appendLog(state, `${player.name} built a Road.`, 'build', player.id);
      emitNotification(state, {
        tier: 'toast',
        category: 'build',
        actorId: player.id,
        title: `${player.name} built a Road`,
        icon: '/assets/cards/wood.png',
      });
      break;
    }

    case 'BUILD_SETTLEMENT': {
      assertMainOrSpecial(state, player.id);
      if (player.settlementsRemaining <= 0) throw new Error('No settlements remaining.');
      if (!hasGoods(player, BUILD_COSTS.settlement)) throw new Error('Insufficient resources for Settlement.');
      if (!satisfiesDistanceRule(state, action.vertexId)) throw new Error('Vertex violates Distance Rule.');
      if (!isVertexConnectedToPlayerRoad(state, player.id, action.vertexId)) {
        throw new Error('Settlement must connect to your road or ship.');
      }
      payGoodsToBank(state, player, BUILD_COSTS.settlement);
      const v = state.board.vertices[action.vertexId];
      v.building = { ownerId: player.id, kind: 'settlement' };
      player.settlementsRemaining -= 1;

      // Foreign Island bonus (Seafarers)
      const mapDef = getMapDefinition(state.config.mapId);
      const bonus = mapDef.foreignIslandBonusVp ?? 0;
      if (bonus > 0) {
        for (const hId of v.hexIds) {
          const isl = state.board.hexes[hId]?.islandId;
          if (isl && !player.visitedIslandIds.includes(isl)) {
            player.visitedIslandIds.push(isl);
            if (player.visitedIslandIds.length > 1) {
              player.foreignIslandBonusVp += bonus;
              appendLog(state, `${player.name} discovered a Foreign Island (+${bonus} VP)!`, 'expansion', player.id);
            }
          }
        }
      }

      appendLog(state, `${player.name} built a Settlement.`, 'build', player.id);
      emitNotification(state, {
        tier: 'toast',
        category: 'build',
        actorId: player.id,
        title: `${player.name} built a Settlement!`,
        icon: '/assets/cards/brick.png',
      });
      break;
    }

    case 'BUILD_CITY': {
      assertMainOrSpecial(state, player.id);
      if (player.citiesRemaining <= 0) throw new Error('No cities remaining.');
      const cost = player.medicineDiscountActive ? { grain: 1, ore: 2 } : BUILD_COSTS.city;
      if (!hasGoods(player, cost)) throw new Error('Insufficient resources for City.');
      const v = state.board.vertices[action.vertexId];
      if (!v || v.building?.ownerId !== player.id || v.building.kind !== 'settlement') {
        throw new Error('Can only upgrade your own Settlement to a City.');
      }
      payGoodsToBank(state, player, cost);
      player.medicineDiscountActive = false;
      v.building.kind = 'city';
      player.citiesRemaining -= 1;
      player.settlementsRemaining += 1;
      appendLog(state, `${player.name} upgraded a Settlement to a City.`, 'build', player.id);
      emitNotification(state, {
        tier: 'spotlight',
        category: 'build',
        actorId: player.id,
        title: `${player.name} built a City!`,
        detail: '+2 VP & double production',
        icon: '/assets/cards/ore.png',
      });
      break;
    }

    case 'BUY_DEV_CARD': {
      assertMainOrSpecial(state, player.id);
      if (isCitiesAndKnights(state.config)) throw new Error('Use Progress Cards in Cities & Knights.');
      if (state.devDeck.length === 0) throw new Error('Development Card deck is empty.');
      if (!hasGoods(player, BUILD_COSTS.dev_card)) throw new Error('Insufficient resources for Dev Card.');
      payGoodsToBank(state, player, BUILD_COSTS.dev_card);
      const card = state.devDeck.pop()!;
      card.boughtOnTurn = state.turnNumber;
      player.devCards.push(card);
      appendLog(state, `${player.name} bought a Development Card.`, 'card', player.id);
      emitNotification(state, {
        tier: 'toast',
        category: 'card',
        actorId: player.id,
        title: `${player.name} bought a Dev Card`,
        icon: '/assets/cards/card_back_dev.png',
      });
      break;
    }

    case 'PLAY_DEV_KNIGHT': {
      if ((state.phase !== 'pre_roll' && state.phase !== 'main') || getActivePlayer(state).id !== player.id) {
        throw new Error('Cannot play Knight right now.');
      }
      if (player.playedDevCardThisTurn) throw new Error('Already played a Development Card this turn.');
      const card = player.devCards.find(
        (c) => c.type === 'knight' && !c.played && c.boughtOnTurn < state.turnNumber
      );
      if (!card) throw new Error('No playable Knight card available.');
      card.played = true;
      player.playedDevCardThisTurn = true;
      player.playedKnights += 1;
      updateLargestArmy(state);
      appendLog(state, `${player.name} played a Knight!`, 'card', player.id);
      emitNotification(state, {
        tier: 'spotlight',
        category: 'card',
        actorId: player.id,
        title: `${player.name} played KNIGHT!`,
        detail: `${player.playedKnights} Knight(s) played`,
        icon: '/assets/cards/dev_knight.png',
      });
      state.phase = 'move_robber';
      break;
    }

    case 'PLAY_DEV_ROAD_BUILDING': {
      assertMainOnly(state, player.id);
      if (player.playedDevCardThisTurn) throw new Error('Already played a Dev Card this turn.');
      const card = player.devCards.find(
        (c) => c.type === 'road_building' && !c.played && c.boughtOnTurn < state.turnNumber
      );
      if (!card) throw new Error('No playable Road Building card.');
      card.played = true;
      player.playedDevCardThisTurn = true;
      state.freeRoadsRemaining = Math.min(2, player.roadsRemaining);
      appendLog(state, `${player.name} played Road Building (2 free roads).`, 'card', player.id);
      emitNotification(state, {
        tier: 'spotlight',
        category: 'card',
        actorId: player.id,
        title: `${player.name} played ROAD BUILDING!`,
        detail: '2 free Roads',
        icon: '/assets/cards/dev_road_building.png',
      });
      break;
    }

    case 'PLAY_DEV_YEAR_OF_PLENTY': {
      assertMainOnly(state, player.id);
      if (player.playedDevCardThisTurn) throw new Error('Already played a Dev Card this turn.');
      const card = player.devCards.find(
        (c) => c.type === 'year_of_plenty' && !c.played && c.boughtOnTurn < state.turnNumber
      );
      if (!card) throw new Error('No playable Year of Plenty card.');
      card.played = true;
      player.playedDevCardThisTurn = true;
      giveResourceFromBank(state, player, action.resources[0], 1);
      giveResourceFromBank(state, player, action.resources[1], 1);
      appendLog(state, `${player.name} played Year of Plenty (${action.resources.join(' + ')}).`, 'card', player.id);
      emitNotification(state, {
        tier: 'spotlight',
        category: 'card',
        actorId: player.id,
        title: `${player.name} played YEAR OF PLENTY!`,
        detail: `Claimed ${action.resources.join(' + ')}`,
        icon: '/assets/cards/dev_year_of_plenty.png',
      });
      break;
    }

    case 'PLAY_DEV_MONOPOLY': {
      assertMainOnly(state, player.id);
      if (player.playedDevCardThisTurn) throw new Error('Already played a Dev Card this turn.');
      const card = player.devCards.find(
        (c) => c.type === 'monopoly' && !c.played && c.boughtOnTurn < state.turnNumber
      );
      if (!card) throw new Error('No playable Monopoly card.');
      card.played = true;
      player.playedDevCardThisTurn = true;
      let stolen = 0;
      for (const opp of state.players) {
        if (opp.id === player.id) continue;
        const amt = opp.resources[action.resource];
        if (amt > 0) {
          opp.resources[action.resource] = 0;
          player.resources[action.resource] += amt;
          stolen += amt;
        }
      }
      appendLog(state, `${player.name} played Monopoly on ${action.resource} (claimed ${stolen})!`, 'card', player.id);
      emitNotification(state, {
        tier: 'spotlight',
        category: 'card',
        actorId: player.id,
        title: `${player.name} played MONOPOLY on ${action.resource.toUpperCase()}!`,
        detail: `Seized ${stolen} ${action.resource} from opponents`,
        icon: '/assets/cards/dev_monopoly.png',
      });
      break;
    }

    case 'MARITIME_TRADE': {
      assertMainOnly(state, player.id);
      const ratio = getPlayerMaritimeRatio(state, player, action.give);
      if (action.giveCount !== ratio) {
        throw new Error(`Maritime trade ratio for ${action.give} is ${ratio}:1.`);
      }
      if (!hasGoods(player, { [action.give]: ratio })) {
        throw new Error('Insufficient goods for Maritime Trade.');
      }
      if (isCommodity(action.receive)) {
        throw new Error('Cannot receive commodities via standard Maritime Trade.');
      }
      if (state.bank[action.receive] <= 0) {
        throw new Error(`Bank has no ${action.receive} remaining.`);
      }
      payGoodsToBank(state, player, { [action.give]: ratio });
      giveResourceFromBank(state, player, action.receive, 1);
      appendLog(state, `${player.name} traded ${ratio} ${action.give} for 1 ${action.receive}.`, 'trade', player.id);
      emitNotification(state, {
        tier: 'toast',
        category: 'trade',
        actorId: player.id,
        title: `${player.name} Maritime Trade`,
        detail: `${ratio} ${action.give} ⇄ 1 ${action.receive}`,
        icon: `/assets/cards/${action.receive}.png`,
      });
      break;
    }

    case 'PROPOSE_TRADE': {
      assertMainOnly(state, player.id);
      if (!hasGoods(player, action.offering)) {
        throw new Error('You do not own the offered cards.');
      }
      const responses: Record<string, 'pending' | 'accepted' | 'declined'> = {};
      for (const opp of state.players) {
        if (opp.id === player.id) continue;
        if (action.toPlayerId === null || action.toPlayerId === opp.id) {
          responses[opp.id] = 'pending';
        }
      }
      state.activeTrades.push({
        id: `trade_${state.turnNumber}_${state.activeTrades.length}_${rng.int(100, 999)}`,
        fromPlayerId: player.id,
        toPlayerId: action.toPlayerId,
        offering: action.offering,
        requesting: action.requesting,
        responses,
        createdAtTurn: state.turnNumber,
      });
      appendLog(state, `${player.name} proposed a trade.`, 'trade', player.id);
      break;
    }

    case 'RESPOND_TRADE': {
      const trade = state.activeTrades.find((t) => t.id === action.tradeId);
      if (!trade || trade.responses[player.id] === undefined) {
        throw new Error('Trade offer not found for this player.');
      }
      if (action.accept && !hasGoods(player, trade.requesting)) {
        throw new Error('Insufficient cards to accept trade.');
      }
      trade.responses[player.id] = action.accept ? 'accepted' : 'declined';
      break;
    }

    case 'EXECUTE_TRADE': {
      assertMainOnly(state, player.id);
      const idx = state.activeTrades.findIndex((t) => t.id === action.tradeId);
      if (idx === -1) throw new Error('Trade offer not found.');
      const trade = state.activeTrades[idx];
      if (trade.fromPlayerId !== player.id || trade.responses[action.partnerId] !== 'accepted') {
        throw new Error('Partner has not accepted this trade.');
      }
      const partner = getPlayer(state, action.partnerId);
      if (!hasGoods(player, trade.offering) || !hasGoods(partner, trade.requesting)) {
        throw new Error('One side no longer holds the required cards.');
      }
      transferGoods(player, partner, trade.offering);
      transferGoods(partner, player, trade.requesting);
      state.activeTrades.splice(idx, 1);
      appendLog(state, `${player.name} completed a trade with ${partner.name}.`, 'trade', player.id);
      emitNotification(state, {
        tier: 'spotlight',
        category: 'trade',
        actorId: player.id,
        title: `${player.name} & ${partner.name} Traded!`,
        detail: `Deal sealed`,
      });
      break;
    }

    case 'CANCEL_TRADE': {
      const idx = state.activeTrades.findIndex((t) => t.id === action.tradeId && t.fromPlayerId === player.id);
      if (idx !== -1) state.activeTrades.splice(idx, 1);
      break;
    }

    case 'END_TURN': {
      assertMainOnly(state, player.id);
      state.activeTrades = [];
      state.freeRoadsRemaining = 0;
      player.playedDevCardThisTurn = false;
      player.movedShipThisTurn = false;
      player.alchemistUsedThisTurn = false;
      player.craneDiscountActive = false;
      player.medicineDiscountActive = false;
      player.goldBuysThisTurn = 0;

      // Clear per-turn knight flags
      for (const v of Object.values(state.board.vertices)) {
        if (v.knight?.ownerId === player.id) {
          v.knight.activatedThisTurn = false;
          v.knight.upgradedThisTurn = false;
        }
      }

      for (const mod of modules) {
        mod.onTurnEnd?.(state, rng);
      }

      if ((state.phase as string) === 'game_over') break;

      // 5-6 Player Extension: enter Special Building Phase before advancing to next active player
      if (hasAddon(state.config, 'five_six_player') && state.players.length >= 5) {
        state.phase = 'special_building';
        state.specialBuildingPlayerIndex = (state.activePlayerIndex + 1) % state.players.length;
        const sbPlayer = state.players[state.specialBuildingPlayerIndex];
        emitNotification(state, {
          tier: 'toast',
          category: 'turn',
          actorId: sbPlayer.id,
          title: `SPECIAL BUILDING: ${sbPlayer.name}`,
        });
      } else {
        state.activePlayerIndex = (state.activePlayerIndex + 1) % state.players.length;
        state.turnNumber += 1;
        state.phase = 'pre_roll';
        const nextP = state.players[state.activePlayerIndex];
        emitNotification(state, {
          tier: 'toast',
          category: 'turn',
          actorId: nextP.id,
          title: `${nextP.name}'s Turn`,
        });
      }
      break;
    }

    case 'PASS_SPECIAL_BUILDING': {
      if (state.phase !== 'special_building' || getActivePlayer(state).id !== player.id) {
        throw new Error('Not your Special Building Phase.');
      }
      const nextSb = ((state.specialBuildingPlayerIndex ?? 0) + 1) % state.players.length;
      if (nextSb === state.activePlayerIndex) {
        state.specialBuildingPlayerIndex = null;
        state.activePlayerIndex = (state.activePlayerIndex + 1) % state.players.length;
        state.turnNumber += 1;
        state.phase = 'pre_roll';
      } else {
        state.specialBuildingPlayerIndex = nextSb;
      }
      break;
    }

    default:
      throw new Error(`Unhandled action type "${(action as GameAction).type}".`);
  }

  updateLongestRoadAward(state);
  checkVictory(state);
  emitExpansionAndAwardNotifs(state, action.playerId, prevLogLen, prevAwards, false);
  state.rngState = rng.getState();
  return state;
}

export function tryApplyAction(
  state: GameState,
  action: GameAction
): { ok: true; state: GameState } | { ok: false; error: string } {
  try {
    const next = applyAction(state, action);
    return { ok: true, state: next };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function assertMainOnly(state: GameState, playerId: string): void {
  if (state.phase !== 'main' || getActivePlayer(state).id !== playerId) {
    throw new Error('Action only allowed during your Main Phase.');
  }
}

function assertMainOrSpecial(state: GameState, playerId: string): void {
  if ((state.phase !== 'main' && state.phase !== 'special_building') || getActivePlayer(state).id !== playerId) {
    throw new Error('Action only allowed during your Main or Special Building Phase.');
  }
}

function executeSteal(state: GameState, thief: PlayerState, victim: PlayerState, rng: StatefulRng): void {
  const stolen = pickRandomCardFromPlayer(victim, rng.next);
  if (!stolen) return;
  if (isCommodity(stolen)) {
    victim.commodities[stolen] -= 1;
    thief.commodities[stolen] += 1;
  } else {
    victim.resources[stolen] -= 1;
    thief.resources[stolen] += 1;
  }
  appendLog(state, `${thief.name} stole a card from ${victim.name}.`, 'roll', thief.id);
  emitNotification(state, {
    tier: 'spotlight',
    category: 'robber',
    actorId: thief.id,
    title: `${thief.name} robbed ${victim.name}!`,
    detail: 'Stole 1 mystery card',
    secretForPlayerIds: [thief.id, victim.id],
    secretDetail: `Stole 1 ${stolen.toUpperCase()}!`,
    icon: '/assets/cards/card_back_dev.png',
  });
}

function emitExpansionAndAwardNotifs(
  state: GameState,
  actorId: string,
  prevLogLen: number,
  prev: {
    lr: string | null;
    la: string | null;
    hm: string | null;
    env: string | null;
    pharaoh: string | null;
    clean: string | null;
  },
  fromModule = true
): void {
  if (fromModule && state.log.length > prevLogLen) {
    const latest = state.log[state.log.length - 1];
    emitNotification(state, {
      tier: latest.text.includes('BARBARIAN') || latest.text.includes('DISASTER') || latest.text.includes('Metropolis') ? 'spotlight' : 'toast',
      category: 'expansion',
      actorId,
      title: latest.text,
    });
  }
  if (state.longestRoadOwnerId && state.longestRoadOwnerId !== prev.lr) {
    const p = getPlayer(state, state.longestRoadOwnerId);
    emitNotification(state, {
      tier: 'spotlight',
      category: 'award',
      actorId: p.id,
      title: `${p.name} claimed LONGEST ROAD (+2 VP)!`,
      icon: '/assets/cards/award_longest_road.png',
    });
  }
  if (state.largestArmyOwnerId && state.largestArmyOwnerId !== prev.la) {
    const p = getPlayer(state, state.largestArmyOwnerId);
    emitNotification(state, {
      tier: 'spotlight',
      category: 'award',
      actorId: p.id,
      title: `${p.name} claimed LARGEST ARMY (+2 VP)!`,
      icon: '/assets/cards/award_largest_army.png',
    });
  }
  if (state.harbormasterOwnerId && state.harbormasterOwnerId !== prev.hm) {
    const p = getPlayer(state, state.harbormasterOwnerId);
    emitNotification(state, {
      tier: 'spotlight',
      category: 'award',
      actorId: p.id,
      title: `${p.name} claimed HARBORMASTER (+2 VP)!`,
      icon: '/assets/cards/award_harbormaster.png',
    });
  }
  if (state.expansions.championOfEnvironmentId && state.expansions.championOfEnvironmentId !== prev.env) {
    const p = getPlayer(state, state.expansions.championOfEnvironmentId);
    emitNotification(state, {
      tier: 'spotlight',
      category: 'award',
      actorId: p.id,
      title: `${p.name} is CHAMPION OF ENVIRONMENT (+1 VP)!`,
      icon: '/assets/cards/award_environment.png',
    });
  }
  if (state.expansions.pharaohBlessingOwnerId && state.expansions.pharaohBlessingOwnerId !== prev.pharaoh) {
    const p = getPlayer(state, state.expansions.pharaohBlessingOwnerId);
    emitNotification(state, {
      tier: 'spotlight',
      category: 'award',
      actorId: p.id,
      title: `${p.name} holds PHARAOH'S BLESSING (+3 VP)!`,
      icon: '/assets/cards/award_pharaoh.png',
    });
  }
  if (state.expansions.cleanEnergyLeaderId && state.expansions.cleanEnergyLeaderId !== prev.clean) {
    const p = getPlayer(state, state.expansions.cleanEnergyLeaderId);
    emitNotification(state, {
      tier: 'spotlight',
      category: 'award',
      actorId: p.id,
      title: `${p.name} is CLEAN ENERGY LEADER (+1 VP)!`,
      icon: '/assets/cards/award_clean_energy.png',
    });
  }
}

function transferGoods(
  from: PlayerState,
  to: PlayerState,
  goods: Partial<Record<TradeableGood, number>>
): void {
  for (const [g, amt] of Object.entries(goods)) {
    if (!amt || amt <= 0) continue;
    if (isCommodity(g as TradeableGood)) {
      const c = g as CommodityType;
      from.commodities[c] -= amt;
      to.commodities[c] += amt;
    } else {
      const r = g as ResourceType;
      from.resources[r] -= amt;
      to.resources[r] += amt;
    }
  }
}

function updateLargestArmy(state: GameState): void {
  let maxKnights = state.largestArmySize;
  let newOwner = state.largestArmyOwnerId;
  for (const p of state.players) {
    if (p.playedKnights >= 3 && p.playedKnights > maxKnights) {
      maxKnights = p.playedKnights;
      newOwner = p.id;
    }
  }
  state.largestArmyOwnerId = newOwner;
  state.largestArmySize = maxKnights;
}

export function checkFrenemiesConnection(state: GameState, player: PlayerState, edgeId: string): void {
  if (!hasAddon(state.config, 'frenemies')) return;
  const edge = state.board.edges[edgeId];
  if (!edge) return;
  for (const vId of [edge.v1, edge.v2]) {
    const v = state.board.vertices[vId];
    if (!v) continue;
    for (const adjEdgeId of v.edgeIds) {
      if (adjEdgeId === edgeId) continue;
      const otherOwner = state.board.edges[adjEdgeId]?.route?.ownerId;
      if (otherOwner && otherOwner !== player.id && !player.connectedOpponentIds.includes(otherOwner)) {
        player.connectedOpponentIds.push(otherOwner);
        if (state.expansions.favorSupply.length > 0) {
          const token = state.expansions.favorSupply.pop()!;
          if (token === 'guild_vp') player.frenemiesVp += 1;
          else player.favorTokens.push(token);
          appendLog(state, `${player.name} earned a Frenemies Favor Token for connecting networks!`, 'expansion', player.id);
        }
      }
    }
  }
}
