import type { ExpansionModule } from '../types/expansion.js';
import type { GameAction } from '../types/actions.js';
import type { GameState } from '../types/game.js';
import { ALL_RESOURCES } from '../types/resources.js';
import { BUILD_COSTS } from '../engine/engine.js';
import { reclassifyBoardTopology } from '../engine/board.js';
import {
  appendLog,
  getActivePlayer,
  getPlayer,
  giveResourceFromBank,
  hasGoods,
  payGoodsToBank,
  satisfiesDistanceRule,
} from '../engine/helpers.js';

function getAdjacentSeaEdges(state: GameState, edgeId: string): string[] {
  const e = state.board.edges[edgeId];
  if (!e) return [];
  const res = new Set<string>();
  for (const vId of [e.v1, e.v2]) {
    const v = state.board.vertices[vId];
    if (!v) continue;
    for (const adjId of v.edgeIds) {
      if (adjId === edgeId) continue;
      const adj = state.board.edges[adjId];
      if (adj?.isSea) res.add(adjId);
    }
  }
  return Array.from(res);
}

function isShipAdjacentToHomeHarbor(state: GameState, playerId: string, edgeId: string): boolean {
  const e = state.board.edges[edgeId];
  if (!e) return false;
  for (const vId of [e.v1, e.v2]) {
    const v = state.board.vertices[vId];
    if (v?.building?.ownerId === playerId && (v.building.kind === 'harbor_settlement' || v.building.kind === 'settlement')) {
      return true;
    }
  }
  return false;
}

function updateMissionLeaders(state: GameState): void {
  const tracks = ['landDiscovery', 'pirateLairs', 'spiceTrade'] as const;
  for (const track of tracks) {
    let best = 0;
    let leader: string | null = null;
    for (const p of state.players) {
      const val = p.missionProgress[track];
      if (val > best) {
        best = val;
        leader = p.id;
      } else if (val === best && best > 0) {
        // Retain current leader on ties
        if (state.expansions.missionLeaders[track] === p.id) leader = p.id;
      }
    }
    state.expansions.missionLeaders[track] = best > 0 ? leader : null;
  }
}

export const explorersAndPiratesModule: ExpansionModule = {
  id: 'explorers_and_pirates',
  name: 'Explorers & Pirates',
  priority: 19,

  setupState(state) {
    for (const p of state.players) {
      p.gold = 2; // Starting Council treasury
    }
  },

  onTurnEnd(state) {
    // Reset ship movement points to 4 for next turn
    for (const ship of Object.values(state.expansions.explorerShips)) {
      ship.movesRemaining = 4;
    }
  },

  getLegalActions(state, playerId) {
    if (state.phase !== 'main' || getActivePlayer(state).id !== playerId) return [];
    const player = getPlayer(state, playerId);
    const actions: GameAction[] = [];

    // 1. Gold Economy: spend 2 Gold (max 2x per turn) for any resource
    if (player.gold >= 2 && player.goldBuysThisTurn < 2) {
      for (const r of ALL_RESOURCES) {
        if (state.bank[r] > 0) {
          actions.push({ type: 'BUY_RESOURCE_WITH_GOLD', playerId, resource: r });
        }
      }
    }

    // 2. Upgrade coastal Settlement to Harbor Settlement (2 Grain + 2 Ore)
    if (hasGoods(player, BUILD_COSTS.harbor_settlement)) {
      for (const v of Object.values(state.board.vertices)) {
        if (v.building?.ownerId === playerId && v.building.kind === 'settlement' && v.isCoastal) {
          actions.push({ type: 'BUILD_HARBOR_SETTLEMENT', playerId, vertexId: v.id });
        }
      }
    }

    // 3. Spawn Explorer Ship (1 Wood + 1 Wool, max 3 per player)
    const ownShips = Object.values(state.expansions.explorerShips).filter((s) => s.ownerId === playerId);
    if (ownShips.length < 3 && hasGoods(player, BUILD_COSTS.ship)) {
      for (const v of Object.values(state.board.vertices)) {
        if (v.building?.ownerId !== playerId || !v.isCoastal) continue;
        for (const eId of v.edgeIds) {
          const e = state.board.edges[eId];
          if (e?.isSea) {
            actions.push({ type: 'SPAWN_EXPLORER_SHIP', playerId, edgeId: eId });
            break;
          }
        }
      }
    }

    // 4. Per-ship actions
    for (const ship of ownShips) {
      // Move ship
      if (ship.movesRemaining > 0 || player.resources.wool >= 1) {
        const adj = getAdjacentSeaEdges(state, ship.edgeId);
        for (const toEdgeId of adj) {
          actions.push({
            type: 'MOVE_EXPLORER_SHIP',
            playerId,
            shipId: ship.id,
            toEdgeId,
            spendWoolForBoost: ship.movesRemaining <= 0,
          });
        }
      }

      // Load Settler or Crew if adjacent to own settlement/harbor and cargo < 2
      if (ship.cargo.length < 2 && isShipAdjacentToHomeHarbor(state, playerId, ship.edgeId)) {
        if (hasGoods(player, BUILD_COSTS.settler)) {
          actions.push({ type: 'LOAD_SHIP_UNIT', playerId, shipId: ship.id, unitKind: 'settler' });
        }
        if (hasGoods(player, BUILD_COSTS.crew)) {
          actions.push({ type: 'LOAD_SHIP_UNIT', playerId, shipId: ship.id, unitKind: 'crew' });
        }
      }

      // Unload Settler onto adjacent coastal land vertex
      const shipEdge = state.board.edges[ship.edgeId];
      if (shipEdge && ship.cargo.some((c) => c.kind === 'settler') && player.settlementsRemaining > 0) {
        for (const vId of [shipEdge.v1, shipEdge.v2]) {
          if (satisfiesDistanceRule(state, vId)) {
            actions.push({ type: 'UNLOAD_SETTLER', playerId, shipId: ship.id, vertexId: vId });
          }
        }
      }

      // Capture adjacent Pirate Lair (requires crew)
      if (shipEdge && ship.cargo.some((c) => c.kind === 'crew')) {
        for (const hId of shipEdge.hexIds) {
          const h = state.board.hexes[hId];
          if (h?.terrain === 'pirate_lair' && !h.pirateLairCapturedBy) {
            actions.push({ type: 'CAPTURE_PIRATE_LAIR', playerId, shipId: ship.id, hexId: hId });
          }
        }
      }

      // Load Spice Sack or Fish Haul from adjacent Spice Hex / Fishing Shoal
      if (shipEdge && ship.cargo.length < 2) {
        for (const hId of shipEdge.hexIds) {
          const h = state.board.hexes[hId];
          if (
            (h?.terrain === 'spice_hex' && (h.spiceSacksRemaining ?? 0) > 0) ||
            (h?.fishingNumber != null && h.terrain === 'sea')
          ) {
            actions.push({ type: 'LOAD_SPICE_OR_FISH', playerId, shipId: ship.id, hexId: hId });
          }
        }
      }

      // Deliver Spice/Fish cargo back to Home Council (islandId === 1)
      if (
        shipEdge &&
        ship.cargo.some((c) => c.kind === 'spice' || c.kind === 'fish') &&
        isShipAdjacentToHomeHarbor(state, playerId, ship.edgeId)
      ) {
        actions.push({ type: 'DELIVER_CARGO', playerId, shipId: ship.id });
      }
    }

    return actions;
  },

  applyAction(state, action) {
    const player = getPlayer(state, action.playerId);

    switch (action.type) {
      case 'BUY_RESOURCE_WITH_GOLD': {
        if (player.gold < 2 || player.goldBuysThisTurn >= 2) {
          throw new Error('Requires 2 Gold (max 2 buys per turn).');
        }
        if (state.bank[action.resource] <= 0) throw new Error('Bank empty for resource.');
        player.gold -= 2;
        player.goldBuysThisTurn += 1;
        giveResourceFromBank(state, player, action.resource, 1);
        appendLog(state, `${player.name} spent 2 Gold to buy 1 ${action.resource}.`, 'expansion', player.id);
        return true;
      }

      case 'BUILD_HARBOR_SETTLEMENT': {
        if (!hasGoods(player, BUILD_COSTS.harbor_settlement)) throw new Error('Need 2 Grain + 2 Ore.');
        const v = state.board.vertices[action.vertexId];
        if (!v || v.building?.ownerId !== player.id || v.building.kind !== 'settlement' || !v.isCoastal) {
          throw new Error('Must upgrade your own coastal Settlement.');
        }
        payGoodsToBank(state, player, BUILD_COSTS.harbor_settlement);
        v.building.kind = 'harbor_settlement';
        appendLog(state, `${player.name} built a Harbor Settlement (2 VP)!`, 'build', player.id);
        return true;
      }

      case 'SPAWN_EXPLORER_SHIP': {
        const ownShips = Object.values(state.expansions.explorerShips).filter((s) => s.ownerId === player.id);
        if (ownShips.length >= 3) throw new Error('Max 3 Explorer Ships.');
        if (!hasGoods(player, BUILD_COSTS.ship)) throw new Error('Need 1 Wood + 1 Wool.');
        const e = state.board.edges[action.edgeId];
        if (!e?.isSea) throw new Error('Ship must spawn on a sea edge.');
        payGoodsToBank(state, player, BUILD_COSTS.ship);
        const id = `eship_${player.id}_${state.turnNumber}_${ownShips.length}`;
        state.expansions.explorerShips[id] = {
          id,
          ownerId: player.id,
          edgeId: action.edgeId,
          movesRemaining: 4,
          cargo: [],
        };
        appendLog(state, `${player.name} launched an Explorer Ship!`, 'build', player.id);
        return true;
      }

      case 'MOVE_EXPLORER_SHIP': {
        const ship = state.expansions.explorerShips[action.shipId];
        if (!ship || ship.ownerId !== player.id) throw new Error('Explorer Ship not found.');
        if (ship.movesRemaining <= 0) {
          if (!action.spendWoolForBoost || player.resources.wool < 1) {
            throw new Error('Ship out of moves (spend 1 Wool for +2 moves).');
          }
          payGoodsToBank(state, player, { wool: 1 });
          ship.movesRemaining += 2;
        }
        const adj = getAdjacentSeaEdges(state, ship.edgeId);
        if (!adj.includes(action.toEdgeId)) throw new Error('Destination sea edge is not adjacent.');
        ship.edgeId = action.toEdgeId;
        ship.movesRemaining -= 1;

        // Reveal adjacent Fog Hexes immediately (+1 Gold + Land Discovery progress)
        const destEdge = state.board.edges[action.toEdgeId];
        let revealed = false;
        for (const hId of destEdge.hexIds) {
          const h = state.board.hexes[hId];
          if (h?.terrain === 'fog' && !h.fogRevealed) {
            const drawn = state.board.fogPool.pop() ?? { terrain: 'sea' as const, numberToken: null };
            h.terrain = drawn.terrain;
            h.numberToken = drawn.numberToken;
            h.fogRevealed = true;
            if (h.terrain === 'spice_hex') h.spiceSacksRemaining = 4;
            if (h.terrain === 'pirate_lair') h.pirateLairCapturedBy = null;
            player.gold += 1;
            player.missionProgress.landDiscovery += 1;
            revealed = true;
            appendLog(
              state,
              `${player.name}'s Explorer Ship discovered ${h.terrain} (+1 Gold, +1 Land Discovery)!`,
              'expansion',
              player.id
            );
          }
        }
        if (revealed) {
          reclassifyBoardTopology(state.board.hexes, state.board.vertices, state.board.edges);
          updateMissionLeaders(state);
        }
        return true;
      }

      case 'LOAD_SHIP_UNIT': {
        const ship = state.expansions.explorerShips[action.shipId];
        if (!ship || ship.ownerId !== player.id || ship.cargo.length >= 2) {
          throw new Error('Ship cannot load more cargo.');
        }
        const cost = action.unitKind === 'settler' ? BUILD_COSTS.settler : BUILD_COSTS.crew;
        if (!hasGoods(player, cost)) throw new Error(`Insufficient resources for ${action.unitKind}.`);
        payGoodsToBank(state, player, cost);
        ship.cargo.push({ kind: action.unitKind });
        appendLog(state, `${player.name} loaded a ${action.unitKind} onto an Explorer Ship.`, 'expansion', player.id);
        return true;
      }

      case 'UNLOAD_SETTLER': {
        const ship = state.expansions.explorerShips[action.shipId];
        if (!ship || ship.ownerId !== player.id) throw new Error('Ship not found.');
        const cIdx = ship.cargo.findIndex((c) => c.kind === 'settler');
        if (cIdx === -1) throw new Error('Ship is not carrying a Settler.');
        if (!satisfiesDistanceRule(state, action.vertexId) || player.settlementsRemaining <= 0) {
          throw new Error('Cannot settle that coastal vertex.');
        }
        ship.cargo.splice(cIdx, 1);
        state.board.vertices[action.vertexId].building = { ownerId: player.id, kind: 'settlement' };
        player.settlementsRemaining -= 1;
        player.missionProgress.landDiscovery += 2;
        updateMissionLeaders(state);
        appendLog(state, `${player.name}'s Settler founded a new overseas Settlement!`, 'build', player.id);
        return true;
      }

      case 'CAPTURE_PIRATE_LAIR': {
        const ship = state.expansions.explorerShips[action.shipId];
        const hex = state.board.hexes[action.hexId];
        if (!ship || ship.ownerId !== player.id || !hex || hex.terrain !== 'pirate_lair' || hex.pirateLairCapturedBy) {
          throw new Error('Cannot capture Pirate Lair.');
        }
        const cIdx = ship.cargo.findIndex((c) => c.kind === 'crew');
        if (cIdx === -1) throw new Error('Ship needs a Crew aboard to capture a Pirate Lair.');
        ship.cargo.splice(cIdx, 1);
        hex.pirateLairCapturedBy = player.id;
        player.gold += 3;
        player.missionProgress.pirateLairs += 2;
        updateMissionLeaders(state);
        appendLog(state, `${player.name} captured a Pirate Lair (+3 Gold, +2 Pirate Mission)!`, 'expansion', player.id);
        return true;
      }

      case 'LOAD_SPICE_OR_FISH': {
        const ship = state.expansions.explorerShips[action.shipId];
        const hex = state.board.hexes[action.hexId];
        if (!ship || ship.ownerId !== player.id || ship.cargo.length >= 2 || !hex) {
          throw new Error('Cannot load spice/fish.');
        }
        if (hex.terrain === 'spice_hex' && (hex.spiceSacksRemaining ?? 0) > 0) {
          hex.spiceSacksRemaining! -= 1;
          ship.cargo.push({ kind: 'spice' });
          appendLog(state, `${player.name} loaded a Spice Sack!`, 'expansion', player.id);
          return true;
        }
        if (hex.fishingNumber != null) {
          ship.cargo.push({ kind: 'fish' });
          appendLog(state, `${player.name} loaded a Fish Haul!`, 'expansion', player.id);
          return true;
        }
        throw new Error('No spice or fish available at this hex.');
      }

      case 'DELIVER_CARGO': {
        const ship = state.expansions.explorerShips[action.shipId];
        if (!ship || ship.ownerId !== player.id) throw new Error('Ship not found.');
        const deliverables = ship.cargo.filter((c) => c.kind === 'spice' || c.kind === 'fish');
        if (deliverables.length === 0) throw new Error('No Spice or Fish aboard.');
        ship.cargo = ship.cargo.filter((c) => c.kind !== 'spice' && c.kind !== 'fish');
        player.gold += deliverables.length * 2;
        player.missionProgress.spiceTrade += deliverables.length * 2;
        updateMissionLeaders(state);
        appendLog(
          state,
          `${player.name} delivered ${deliverables.length} Council Cargo haul(s) (+${deliverables.length * 2} Gold)!`,
          'expansion',
          player.id
        );
        return true;
      }

      default:
        return false;
    }
  },

  computeVictoryPoints(state, playerId) {
    const p = getPlayer(state, playerId);
    let visible = 0;
    // Mission step VP (1 VP per 2 mission progress points)
    visible += Math.floor(p.missionProgress.landDiscovery / 2);
    visible += Math.floor(p.missionProgress.pirateLairs / 2);
    visible += Math.floor(p.missionProgress.spiceTrade / 2);
    // Mission Leader banners (+1 VP each)
    if (state.expansions.missionLeaders.landDiscovery === playerId) visible += 1;
    if (state.expansions.missionLeaders.pirateLairs === playerId) visible += 1;
    if (state.expansions.missionLeaders.spiceTrade === playerId) visible += 1;
    return { visible, hidden: 0 };
  },
};
