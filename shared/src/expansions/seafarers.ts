import type { ExpansionModule } from '../types/expansion.js';
import type { GameAction } from '../types/actions.js';
import type { GameState } from '../types/game.js';
import { BUILD_COSTS, checkFrenemiesConnection } from '../engine/engine.js';
import { reclassifyBoardTopology } from '../engine/board.js';
import {
  appendLog,
  getActivePlayer,
  getPlayer,
  giveResourceFromBank,
  hasGoods,
  isEdgeConnectedToPlayerNetwork,
  payGoodsToBank,
  terrainToResource,
} from '../engine/helpers.js';

/**
 * Flip any unrevealed Fog Hex touching `edgeId` immediately and award 1 free resource if land.
 */
export function revealAdjacentFogHexes(state: GameState, edgeId: string, playerId: string): void {
  const edge = state.board.edges[edgeId];
  if (!edge) return;
  const player = getPlayer(state, playerId);
  let revealedAny = false;

  for (const vId of [edge.v1, edge.v2]) {
    const v = state.board.vertices[vId];
    if (!v) continue;
    for (const hId of v.hexIds) {
      const hex = state.board.hexes[hId];
      if (!hex || hex.terrain !== 'fog' || hex.fogRevealed) continue;

      const drawn = state.board.fogPool.pop() ?? { terrain: 'sea' as const, numberToken: null };
      hex.terrain = drawn.terrain;
      hex.numberToken = drawn.numberToken;
      hex.fogRevealed = true;
      revealedAny = true;

      const res = terrainToResource(hex.terrain);
      if (res) {
        giveResourceFromBank(state, player, res, 1);
        appendLog(
          state,
          `${player.name} explored a Fog Hex revealing ${hex.terrain} (${hex.numberToken}) and gained 1 ${res}!`,
          'expansion',
          player.id
        );
      } else if (hex.terrain === 'gold_field') {
        state.pendingGoldPicks[player.id] = (state.pendingGoldPicks[player.id] ?? 0) + 1;
        state.phase = 'gold_pick';
        appendLog(
          state,
          `${player.name} explored a Fog Hex revealing a Gold Field (${hex.numberToken})!`,
          'expansion',
          player.id
        );
      } else {
        appendLog(state, `${player.name} explored a Fog Hex revealing open sea.`, 'expansion', player.id);
      }
    }
  }

  if (revealedAny) {
    reclassifyBoardTopology(state.board.hexes, state.board.vertices, state.board.edges);
  }
}

export function isOpenShip(state: GameState, edgeId: string, playerId: string): boolean {
  const e = state.board.edges[edgeId];
  if (!e || e.route?.ownerId !== playerId || e.route.kind !== 'ship') return false;
  if (e.route.placedOnTurn === state.turnNumber) return false;
  if (state.board.pirateHexId && e.hexIds.includes(state.board.pirateHexId)) return false;

  // An open ship has at least one endpoint with NO friendly building and NO other friendly ship
  const isEndOpen = (vId: string): boolean => {
    const v = state.board.vertices[vId];
    if (!v) return false;
    if (v.building?.ownerId === playerId) return false;
    const otherShips = v.edgeIds.filter(
      (id) => id !== edgeId && state.board.edges[id]?.route?.ownerId === playerId && state.board.edges[id]?.route?.kind === 'ship'
    );
    return otherShips.length === 0;
  };

  return isEndOpen(e.v1) || isEndOpen(e.v2);
}

export const seafarersModule: ExpansionModule = {
  id: 'seafarers',
  name: 'Seafarers of Catan',
  priority: 20,

  getLegalActions(state, playerId) {
    if ((state.phase !== 'main' && state.phase !== 'special_building') || getActivePlayer(state).id !== playerId) {
      return [];
    }
    const player = getPlayer(state, playerId);
    const actions: GameAction[] = [];

    // Build Ship (1 Wood + 1 Wool)
    if (player.shipsRemaining > 0 && hasGoods(player, BUILD_COSTS.ship)) {
      for (const e of Object.values(state.board.edges)) {
        if (isEdgeConnectedToPlayerNetwork(state, playerId, e.id, 'ship')) {
          actions.push({ type: 'BUILD_SHIP', playerId, edgeId: e.id });
        }
      }
    }

    // Move Open Ship (Main phase only, once per turn)
    if (state.phase === 'main' && !player.movedShipThisTurn) {
      const openShips = Object.values(state.board.edges).filter((e) => isOpenShip(state, e.id, playerId));
      if (openShips.length > 0) {
        for (const fromEdge of openShips) {
          // Temporarily check destination edges (excluding fromEdge)
          for (const toEdge of Object.values(state.board.edges)) {
            if (toEdge.id === fromEdge.id || toEdge.route || !toEdge.isSea) continue;
            if (isEdgeConnectedToPlayerNetwork(state, playerId, toEdge.id, 'ship')) {
              actions.push({ type: 'MOVE_SHIP', playerId, fromEdgeId: fromEdge.id, toEdgeId: toEdge.id });
              break; // Keep legal action list compact; applyAction validates any legal toEdgeId
            }
          }
        }
      }
    }

    return actions;
  },

  applyAction(state, action) {
    if (action.type === 'BUILD_ROAD') {
      // Let core engine build the road, then check fog flip? Better: we only intercept BUILD_SHIP and MOVE_SHIP here
      return false;
    }

    if (action.type === 'BUILD_SHIP') {
      if ((state.phase !== 'main' && state.phase !== 'special_building') || getActivePlayer(state).id !== action.playerId) {
        throw new Error('Cannot build a ship right now.');
      }
      const player = getPlayer(state, action.playerId);
      if (player.shipsRemaining <= 0) throw new Error('No ships remaining.');
      if (!hasGoods(player, BUILD_COSTS.ship)) throw new Error('Insufficient resources for Ship.');
      if (!isEdgeConnectedToPlayerNetwork(state, player.id, action.edgeId, 'ship')) {
        throw new Error('Sea edge is not legally connected to your coastal settlement or ship.');
      }
      payGoodsToBank(state, player, BUILD_COSTS.ship);
      state.board.edges[action.edgeId].route = {
        ownerId: player.id,
        kind: 'ship',
        placedOnTurn: state.turnNumber,
      };
      player.shipsRemaining -= 1;
      checkFrenemiesConnection(state, player, action.edgeId);
      appendLog(state, `${player.name} built a Ship.`, 'build', player.id);
      revealAdjacentFogHexes(state, action.edgeId, player.id);
      return true;
    }

    if (action.type === 'MOVE_SHIP') {
      if (state.phase !== 'main' || getActivePlayer(state).id !== action.playerId) {
        throw new Error('Can only move a ship during your Main Phase.');
      }
      const player = getPlayer(state, action.playerId);
      if (player.movedShipThisTurn) throw new Error('Already moved a ship this turn.');
      if (!isOpenShip(state, action.fromEdgeId, player.id)) {
        throw new Error('Selected ship is not an eligible open ship.');
      }
      const fromEdge = state.board.edges[action.fromEdgeId];
      const savedRoute = fromEdge.route!;
      fromEdge.route = null;

      if (!isEdgeConnectedToPlayerNetwork(state, player.id, action.toEdgeId, 'ship')) {
        fromEdge.route = savedRoute;
        throw new Error('Destination sea edge is not legally connected.');
      }

      state.board.edges[action.toEdgeId].route = {
        ownerId: player.id,
        kind: 'ship',
        placedOnTurn: state.turnNumber,
      };
      player.movedShipThisTurn = true;
      appendLog(state, `${player.name} relocated an open Ship.`, 'expansion', player.id);
      revealAdjacentFogHexes(state, action.toEdgeId, player.id);
      return true;
    }

    return false;
  },

  computeVictoryPoints(state, playerId) {
    const p = getPlayer(state, playerId);
    return { visible: p.foreignIslandBonusVp, hidden: 0 };
  },
};
