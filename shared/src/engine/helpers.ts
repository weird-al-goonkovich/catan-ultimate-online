import {
  ALL_COMMODITIES,
  ALL_RESOURCES,
  type CommodityType,
  type GoodBundle,
  type ResourceBundle,
  type ResourceType,
  type TradeableGood,
} from '../types/resources.js';
import type { GameLogEntry, GameNotificationEvent, GameState, PlayerState } from '../types/game.js';
import type { TerrainType } from '../types/hex.js';
import { isCitiesAndKnights } from '../expansions/compatibility.js';

export function terrainToResource(terrain: TerrainType): ResourceType | null {
  switch (terrain) {
    case 'forest':
      return 'wood';
    case 'hills':
      return 'brick';
    case 'pasture':
      return 'wool';
    case 'fields':
      return 'grain';
    case 'mountains':
      return 'ore';
    default:
      return null;
  }
}

export function terrainToCommodity(terrain: TerrainType): CommodityType | null {
  switch (terrain) {
    case 'forest':
      return 'paper';
    case 'pasture':
      return 'cloth';
    case 'mountains':
      return 'coin';
    default:
      return null;
  }
}

export function isCommodity(good: TradeableGood): good is CommodityType {
  return good === 'cloth' || good === 'coin' || good === 'paper';
}

export function totalResources(bundle: ResourceBundle): number {
  return bundle.wood + bundle.brick + bundle.wool + bundle.grain + bundle.ore;
}

export function totalCommodities(player: PlayerState): number {
  return player.commodities.cloth + player.commodities.coin + player.commodities.paper;
}

export function totalHandCards(player: PlayerState): number {
  return totalResources(player.resources) + totalCommodities(player);
}

export function getPlayerHandLimit(state: GameState, player: PlayerState): number {
  let walls = 0;
  for (const v of Object.values(state.board.vertices)) {
    if (v.building?.ownerId === player.id && v.building.hasCityWall) {
      walls++;
    }
  }
  return 7 + walls * 2;
}

export function hasGoods(player: PlayerState, cost: GoodBundle): boolean {
  for (const [good, amt] of Object.entries(cost)) {
    if (!amt || amt <= 0) continue;
    if (isCommodity(good as TradeableGood)) {
      if (player.commodities[good as CommodityType] < amt) return false;
    } else {
      if (player.resources[good as ResourceType] < amt) return false;
    }
  }
  return true;
}

export function payGoodsToBank(state: GameState, player: PlayerState, cost: GoodBundle): void {
  for (const [good, amt] of Object.entries(cost)) {
    if (!amt || amt <= 0) continue;
    if (isCommodity(good as TradeableGood)) {
      const c = good as CommodityType;
      player.commodities[c] -= amt;
      state.commodityBank[c] += amt;
    } else {
      const r = good as ResourceType;
      player.resources[r] -= amt;
      state.bank[r] += amt;
    }
  }
}

export function giveResourceFromBank(
  state: GameState,
  player: PlayerState,
  resource: ResourceType,
  amount = 1
): number {
  const actual = Math.min(amount, state.bank[resource]);
  if (actual > 0) {
    state.bank[resource] -= actual;
    player.resources[resource] += actual;
  }
  return actual;
}

export function giveCommodityFromBank(
  state: GameState,
  player: PlayerState,
  commodity: CommodityType,
  amount = 1
): number {
  const actual = Math.min(amount, state.commodityBank[commodity]);
  if (actual > 0) {
    state.commodityBank[commodity] -= actual;
    player.commodities[commodity] += actual;
  }
  return actual;
}

export function getPlayerMaritimeRatio(
  state: GameState,
  player: PlayerState,
  give: TradeableGood
): number {
  // Merchant bonus (C&K): 2:1 for the resource of the Merchant's hex
  if (
    state.board.merchantOwnerId === player.id &&
    state.board.merchantHexId &&
    !isCommodity(give)
  ) {
    const mHex = state.board.hexes[state.board.merchantHexId];
    if (mHex && terrainToResource(mHex.terrain) === give) {
      return 2;
    }
  }

  // C&K Trade Improvement Level 3: 2:1 for all Commodities
  if (isCommodity(give) && isCitiesAndKnights(state.config) && player.improvements.trade >= 3) {
    return 2;
  }

  let ratio = 4;
  for (const v of Object.values(state.board.vertices)) {
    if (v.building?.ownerId !== player.id || !v.harbor) continue;
    if (v.harbor === 'generic') {
      ratio = Math.min(ratio, 3);
    } else if (!isCommodity(give) && v.harbor === give) {
      ratio = Math.min(ratio, 2);
    }
  }
  return ratio;
}

export function getPlayer(state: GameState, playerId: string): PlayerState {
  const p = state.players.find((pl) => pl.id === playerId);
  if (!p) throw new Error(`Unknown player "${playerId}"`);
  return p;
}

export function getActivePlayer(state: GameState): PlayerState {
  if (state.phase === 'special_building' && state.specialBuildingPlayerIndex !== null) {
    return state.players[state.specialBuildingPlayerIndex];
  }
  return state.players[state.activePlayerIndex];
}

export function satisfiesDistanceRule(state: GameState, vertexId: string): boolean {
  const v = state.board.vertices[vertexId];
  if (!v || !v.isLand || v.building || v.knight) return false;
  for (const adjId of v.adjacentVertexIds) {
    if (state.board.vertices[adjId]?.building) return false;
  }
  return true;
}

export function isVertexConnectedToPlayerRoad(state: GameState, playerId: string, vertexId: string): boolean {
  const v = state.board.vertices[vertexId];
  if (!v) return false;
  return v.edgeIds.some((eId) => state.board.edges[eId]?.route?.ownerId === playerId);
}

export function isEdgeConnectedToPlayerNetwork(
  state: GameState,
  playerId: string,
  edgeId: string,
  kind: 'road' | 'ship'
): boolean {
  const e = state.board.edges[edgeId];
  if (!e || e.route) return false;
  if (kind === 'road' && !e.isLand) return false;
  if (kind === 'ship' && !e.isSea) return false;

  // Pirate blocks building ships adjacent to Pirate hex
  if (kind === 'ship' && state.board.pirateHexId && e.hexIds.includes(state.board.pirateHexId)) {
    return false;
  }

  for (const vId of [e.v1, e.v2]) {
    const v = state.board.vertices[vId];
    if (!v) continue;
    // Own building always connects both roads and ships
    if (v.building?.ownerId === playerId) return true;
    // Opponent building or knight blocks extending through this vertex
    if (v.building && v.building.ownerId !== playerId) continue;
    if (v.knight && v.knight.ownerId !== playerId) continue;
    // Own route of same kind connects
    for (const adjEdgeId of v.edgeIds) {
      if (adjEdgeId === edgeId) continue;
      const adj = state.board.edges[adjEdgeId];
      if (adj?.route?.ownerId === playerId && adj.route.kind === kind) {
        return true;
      }
    }
  }
  return false;
}

export function appendLog(
  state: GameState,
  text: string,
  category: GameLogEntry['category'],
  actorId?: string
): void {
  state.log.push({
    id: `log_${state.turnNumber}_${state.log.length}`,
    turn: state.turnNumber,
    timestampMs: Date.now(),
    actorId,
    text,
    category,
  });
  if (state.log.length > 250) {
    state.log.splice(0, state.log.length - 250);
  }
}

export function emitNotification(
  state: GameState,
  event: Omit<GameNotificationEvent, 'id' | 'turn' | 'timestampMs' | 'actorName' | 'actorColor'>
): void {
  const actor = event.actorId ? state.players.find((p) => p.id === event.actorId) : undefined;
  state.notifications.push({
    ...event,
    id: `notif_${state.turnNumber}_${state.notifications.length}_${Date.now() % 10000}`,
    turn: state.turnNumber,
    timestampMs: Date.now(),
    actorName: actor?.name,
    actorColor: actor?.color,
  });
  if (state.notifications.length > 40) {
    state.notifications.splice(0, state.notifications.length - 40);
  }
}

export function pickRandomCardFromPlayer(
  player: PlayerState,
  nextFloat: () => number
): TradeableGood | null {
  const pool: TradeableGood[] = [];
  for (const r of ALL_RESOURCES) {
    for (let i = 0; i < player.resources[r]; i++) pool.push(r);
  }
  for (const c of ALL_COMMODITIES) {
    for (let i = 0; i < player.commodities[c]; i++) pool.push(c);
  }
  if (pool.length === 0) return null;
  const idx = Math.floor(nextFloat() * pool.length);
  return pool[idx];
}
