import type { ExpansionModule, DeterministicRng } from '../types/expansion.js';
import type { GameAction } from '../types/actions.js';
import type {
  GameState,
  ProgressCardInstance,
  ProgressCardType,
  ProgressDeckColor,
} from '../types/game.js';
import { ALL_COMMODITIES, ALL_RESOURCES, type CommodityType, type ResourceType } from '../types/resources.js';
import { BUILD_COSTS, isRobberTargetLegal, getStealVictimsForHex, advancePendingSubPhase } from '../engine/engine.js';
import {
  appendLog,
  getActivePlayer,
  getPlayer,
  giveCommodityFromBank,
  giveResourceFromBank,
  hasGoods,
  isCommodity,
  isVertexConnectedToPlayerRoad,
  payGoodsToBank,
  pickRandomCardFromPlayer,
  terrainToResource,
  totalHandCards,
} from '../engine/helpers.js';

const TRACK_COMMODITY: Record<ProgressDeckColor, CommodityType> = {
  trade: 'cloth',
  politics: 'coin',
  science: 'paper',
};

function createProgressDecks(rng: DeterministicRng): Record<ProgressDeckColor, ProgressCardInstance[]> {
  const make = (color: ProgressDeckColor, types: ProgressCardType[]): ProgressCardInstance[] =>
    rng.shuffle(
      types.map((type, idx) => ({
        id: `prog_${color}_${idx}_${type}`,
        color,
        type,
      }))
    );

  return {
    trade: make('trade', [
      'merchant', 'merchant', 'merchant', 'merchant',
      'commercial_harbor', 'commercial_harbor',
      'master_merchant', 'master_merchant',
      'resource_monopoly', 'resource_monopoly', 'resource_monopoly', 'resource_monopoly',
      'trade_monopoly', 'trade_monopoly',
    ]),
    politics: make('politics', [
      'bishop', 'bishop',
      'constitution',
      'deserter', 'deserter',
      'diplomat', 'diplomat',
      'intrigue', 'intrigue',
      'saboteur', 'saboteur',
      'spy', 'spy', 'spy',
      'warlord', 'warlord',
      'wedding', 'wedding',
    ]),
    science: make('science', [
      'alchemist', 'alchemist',
      'crane', 'crane',
      'engineer',
      'inventor', 'inventor',
      'irrigation', 'irrigation',
      'medicine', 'medicine',
      'mining', 'mining',
      'printer',
      'road_building_ck', 'road_building_ck',
      'smithy', 'smithy',
    ]),
  };
}

function resolveBarbarianAttack(state: GameState, rng: DeterministicRng): void {
  let totalCities = 0;
  let totalActiveStrength = 0;
  const strengthByPlayer = new Map<string, number>();
  for (const p of state.players) strengthByPlayer.set(p.id, 0);

  for (const v of Object.values(state.board.vertices)) {
    if (v.building?.kind === 'city') totalCities += 1;
    if (v.knight && v.knight.active) {
      totalActiveStrength += v.knight.level;
      strengthByPlayer.set(
        v.knight.ownerId,
        (strengthByPlayer.get(v.knight.ownerId) ?? 0) + v.knight.level
      );
    }
  }

  state.expansions.barbarianPosition = 0;
  state.expansions.barbariansHaveAttacked = true;

  // Return Robber to desert if off-board
  if (!state.board.robberHexId) {
    const desert = Object.values(state.board.hexes).find((h) => h.terrain === 'desert');
    if (desert) {
      state.board.robberHexId = desert.id;
      desert.hasRobber = true;
    }
  }

  if (totalActiveStrength >= totalCities) {
    // Catan Wins!
    const maxStr = Math.max(...Array.from(strengthByPlayer.values()));
    const leaders = state.players.filter((p) => (strengthByPlayer.get(p.id) ?? 0) === maxStr);
    if (leaders.length === 1 && maxStr > 0) {
      leaders[0].defenderOfCatanVp += 1;
      appendLog(
        state,
        `BARBARIANS REPELLED (${totalActiveStrength} vs ${totalCities})! ${leaders[0].name} wins Defender of Catan (+1 VP)!`,
        'expansion',
        leaders[0].id
      );
    } else if (maxStr > 0) {
      for (const leader of leaders) {
        if (leader.progressCards.length < 4) {
          const colors: ProgressDeckColor[] = ['trade', 'politics', 'science'];
          const deckColor = colors.find((c) => state.expansions.progressDecks[c].length > 0);
          if (deckColor) {
            leader.progressCards.push(state.expansions.progressDecks[deckColor].pop()!);
          }
        }
      }
      appendLog(
        state,
        `BARBARIANS REPELLED (${totalActiveStrength} vs ${totalCities})! Tied defenders draw a Progress Card.`,
        'expansion'
      );
    } else {
      appendLog(state, `Barbarians arrived with no cities to raid.`, 'expansion');
    }
  } else {
    // Barbarians Win! Find player(s) with least active knight strength who own a non-Metropolis City
    const vulnerable = state.players.filter((p) =>
      Object.values(state.board.vertices).some(
        (v) => v.building?.ownerId === p.id && v.building.kind === 'city' && !v.building.metropolis
      )
    );
    if (vulnerable.length > 0) {
      const minStr = Math.min(...vulnerable.map((p) => strengthByPlayer.get(p.id) ?? 0));
      const losers = vulnerable.filter((p) => (strengthByPlayer.get(p.id) ?? 0) === minStr);
      state.expansions.pendingDowngradePlayerIds = losers.map((p) => p.id);
      appendLog(
        state,
        `BARBARIANS RAIDED CATAN (${totalActiveStrength} vs ${totalCities})! ${losers.map((l) => l.name).join(', ')} must downgrade a City!`,
        'expansion'
      );
    }
  }

  // Deactivate all Knights after attack
  for (const v of Object.values(state.board.vertices)) {
    if (v.knight) {
      v.knight.active = false;
      v.knight.activatedThisTurn = false;
    }
  }
  void rng;
}

function getConnectedRoadVertices(state: GameState, playerId: string, startVertexId: string): string[] {
  const visited = new Set<string>([startVertexId]);
  const queue = [startVertexId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const v = state.board.vertices[cur];
    if (!v) continue;
    // Cannot pass through opponent building
    if (cur !== startVertexId && v.building && v.building.ownerId !== playerId) continue;
    for (const eId of v.edgeIds) {
      const e = state.board.edges[eId];
      if (!e || e.route?.ownerId !== playerId || e.route.kind !== 'road') continue;
      const next = e.v1 === cur ? e.v2 : e.v1;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  visited.delete(startVertexId);
  return Array.from(visited);
}

export const citiesAndKnightsModule: ExpansionModule = {
  id: 'cities_and_knights',
  name: 'Cities & Knights',
  priority: 18,

  setupState(state, _config, rng) {
    state.expansions.progressDecks = createProgressDecks(rng);
    state.expansions.barbarianPosition = 0;
    state.expansions.barbariansHaveAttacked = false;
    // Robber stays off-board until first Barbarian Attack
    if (state.board.robberHexId && state.board.hexes[state.board.robberHexId]) {
      state.board.hexes[state.board.robberHexId].hasRobber = false;
    }
    state.board.robberHexId = null;
  },

  onDiceOrEventRoll(state, roll, rng) {
    if (!roll.eventDie) return;
    if (roll.eventDie === 'barbarian') {
      state.expansions.barbarianPosition += 1;
      appendLog(
        state,
        `Barbarian Fleet advanced to space ${state.expansions.barbarianPosition}/7.`,
        'expansion'
      );
      if (state.expansions.barbarianPosition >= 7) {
        resolveBarbarianAttack(state, rng);
      }
    } else {
      const color = roll.eventDie;
      const redDie = roll.redDie ?? roll.die2;
      const deck = state.expansions.progressDecks[color];
      // Check in turn order starting from active player
      for (let offset = 0; offset < state.players.length; offset++) {
        const p = state.players[(state.activePlayerIndex + offset) % state.players.length];
        if (p.improvements[color] >= redDie && deck.length > 0 && p.progressCards.length < 4) {
          const card = deck.pop()!;
          if (card.type === 'constitution' || card.type === 'printer') {
            p.defenderOfCatanVp += 1;
            appendLog(state, `${p.name} drew ${card.type.toUpperCase()} (+1 VP immediately)!`, 'card', p.id);
          } else {
            p.progressCards.push(card);
            appendLog(state, `${p.name} drew a ${color} Progress Card.`, 'card', p.id);
          }
        }
      }
    }
  },

  getLegalActions(state, playerId) {
    const player = getPlayer(state, playerId);
    const actions: GameAction[] = [];

    // Pre-roll: Alchemist
    if (state.phase === 'pre_roll' && getActivePlayer(state).id === playerId) {
      const alch = player.progressCards.find((c) => c.type === 'alchemist');
      if (alch && !player.alchemistUsedThisTurn) {
        actions.push({ type: 'PLAY_PROGRESS_CARD', playerId, cardId: alch.id });
      }
      return actions;
    }

    if ((state.phase !== 'main' && state.phase !== 'special_building') || getActivePlayer(state).id !== playerId) {
      return [];
    }

    // Build City Wall (2 Brick, max 3, 1 per City)
    if (player.cityWallsRemaining > 0 && hasGoods(player, BUILD_COSTS.city_wall)) {
      for (const v of Object.values(state.board.vertices)) {
        if (v.building?.ownerId === playerId && v.building.kind === 'city' && !v.building.hasCityWall) {
          actions.push({ type: 'BUILD_CITY_WALL', playerId, vertexId: v.id });
        }
      }
    }

    // Upgrade City Improvement Track (requires owning at least 1 City)
    const ownCities = Object.values(state.board.vertices).filter(
      (v) => v.building?.ownerId === playerId && v.building.kind === 'city'
    );
    if (ownCities.length > 0) {
      for (const track of ['trade', 'politics', 'science'] as const) {
        const cur = player.improvements[track];
        if (cur >= 5) continue;
        const costAmt = Math.max(1, cur + 1 - (player.craneDiscountActive ? 1 : 0));
        const comm = TRACK_COMMODITY[track];
        if (player.commodities[comm] >= costAmt) {
          const nonMetroCity = ownCities.find((c) => !c.building!.metropolis);
          actions.push({
            type: 'UPGRADE_IMPROVEMENT',
            playerId,
            track,
            cityVertexId: nonMetroCity?.id,
          });
        }
      }
    }

    // Build Basic Knight (1 Wool + 1 Ore)
    if (player.knightsRemaining[1] > 0 && hasGoods(player, BUILD_COSTS.knight)) {
      for (const v of Object.values(state.board.vertices)) {
        if (v.isLand && !v.building && !v.knight && isVertexConnectedToPlayerRoad(state, playerId, v.id)) {
          actions.push({ type: 'BUILD_KNIGHT', playerId, vertexId: v.id });
        }
      }
    }

    // Activate Knight (1 Grain)
    if (hasGoods(player, BUILD_COSTS.activate_knight)) {
      for (const v of Object.values(state.board.vertices)) {
        if (v.knight?.ownerId === playerId && !v.knight.active) {
          actions.push({ type: 'ACTIVATE_KNIGHT', playerId, vertexId: v.id });
        }
      }
    }

    // Upgrade Knight (1 Wool + 1 Ore)
    if (hasGoods(player, BUILD_COSTS.knight)) {
      for (const v of Object.values(state.board.vertices)) {
        if (!v.knight || v.knight.ownerId !== playerId || v.knight.upgradedThisTurn) continue;
        if (v.knight.level === 1 && player.knightsRemaining[2] > 0) {
          actions.push({ type: 'UPGRADE_KNIGHT', playerId, vertexId: v.id });
        } else if (v.knight.level === 2 && player.improvements.politics >= 3 && player.knightsRemaining[3] > 0) {
          actions.push({ type: 'UPGRADE_KNIGHT', playerId, vertexId: v.id });
        }
      }
    }

    if (state.phase !== 'main') return actions;

    // Move Knight / Displace / Chase Robber (Main Phase only, Active & not activatedThisTurn)
    for (const v of Object.values(state.board.vertices)) {
      if (!v.knight || v.knight.ownerId !== playerId || !v.knight.active || v.knight.activatedThisTurn) continue;
      // Chase robber if adjacent
      if (state.board.robberHexId && v.hexIds.includes(state.board.robberHexId)) {
        const legalHex = Object.values(state.board.hexes).find((h) => isRobberTargetLegal(state, h.id, false));
        if (legalHex) {
          actions.push({
            type: 'CHASE_ROBBER_KNIGHT',
            playerId,
            knightVertexId: v.id,
            targetHexId: legalHex.id,
          });
        }
      }
      // Move along roads
      const reachable = getConnectedRoadVertices(state, playerId, v.id);
      for (const destId of reachable) {
        const dest = state.board.vertices[destId];
        if (!dest || dest.building) continue;
        if (!dest.knight || (dest.knight.ownerId !== playerId && dest.knight.level < v.knight.level)) {
          actions.push({ type: 'MOVE_KNIGHT', playerId, fromVertexId: v.id, toVertexId: destId });
          break;
        }
      }
    }

    // Play Progress Cards
    for (const card of player.progressCards) {
      if (card.type === 'alchemist') continue; // pre-roll only
      actions.push({ type: 'PLAY_PROGRESS_CARD', playerId, cardId: card.id });
    }

    return actions;
  },

  applyAction(state, action, rng) {
    const player = getPlayer(state, action.playerId);

    switch (action.type) {
      case 'DOWNGRADE_CITY': {
        if (state.phase !== 'barbarian_downgrade' || !state.expansions.pendingDowngradePlayerIds.includes(player.id)) {
          throw new Error('No City downgrade pending for this player.');
        }
        const v = state.board.vertices[action.vertexId];
        if (!v || v.building?.ownerId !== player.id || v.building.kind !== 'city' || v.building.metropolis) {
          throw new Error('Must select one of your non-Metropolis Cities.');
        }
        v.building.kind = 'settlement';
        v.building.hasCityWall = false;
        player.citiesRemaining += 1;
        player.settlementsRemaining = Math.max(0, player.settlementsRemaining - 1);
        state.expansions.pendingDowngradePlayerIds = state.expansions.pendingDowngradePlayerIds.filter(
          (id) => id !== player.id
        );
        appendLog(state, `${player.name}'s City was pillaged into a Settlement!`, 'expansion', player.id);
        if (state.expansions.pendingDowngradePlayerIds.length === 0) {
          if (state.lastRoll?.sum === 7 && state.pendingDiscardPlayerIds.length === 0) {
            state.phase = 'move_robber';
          } else {
            advancePendingSubPhase(state);
          }
        }
        return true;
      }

      case 'BUILD_CITY_WALL': {
        if (player.cityWallsRemaining <= 0 || !hasGoods(player, BUILD_COSTS.city_wall)) {
          throw new Error('Cannot build City Wall.');
        }
        const v = state.board.vertices[action.vertexId];
        if (!v || v.building?.ownerId !== player.id || v.building.kind !== 'city' || v.building.hasCityWall) {
          throw new Error('Must target your own City without a Wall.');
        }
        payGoodsToBank(state, player, BUILD_COSTS.city_wall);
        v.building.hasCityWall = true;
        player.cityWallsRemaining -= 1;
        appendLog(state, `${player.name} built a City Wall (+2 hand limit).`, 'build', player.id);
        return true;
      }

      case 'UPGRADE_IMPROVEMENT': {
        const cur = player.improvements[action.track];
        if (cur >= 5) throw new Error('Track already at maximum level 5.');
        const ownCities = Object.values(state.board.vertices).filter(
          (v) => v.building?.ownerId === player.id && v.building.kind === 'city'
        );
        if (ownCities.length === 0) throw new Error('Must own a City to upgrade Improvements.');
        const comm = TRACK_COMMODITY[action.track];
        const costAmt = Math.max(1, cur + 1 - (player.craneDiscountActive ? 1 : 0));
        if (player.commodities[comm] < costAmt) {
          throw new Error(`Need ${costAmt} ${comm} to upgrade ${action.track}.`);
        }
        payGoodsToBank(state, player, { [comm]: costAmt });
        player.craneDiscountActive = false;
        player.improvements[action.track] = cur + 1;
        const newLvl = cur + 1;
        appendLog(state, `${player.name} upgraded ${action.track} to Level ${newLvl}.`, 'expansion', player.id);

        // Metropolis claim (first to Lvl 4) or steal (first to Lvl 5)
        const currentOwner = state.expansions.metropolisOwners[action.track];
        const shouldClaim =
          (newLvl === 4 && currentOwner === null) ||
          (newLvl === 5 && currentOwner !== player.id);
        if (shouldClaim) {
          // Remove from previous owner's city if stolen
          if (currentOwner) {
            for (const v of Object.values(state.board.vertices)) {
              if (v.building?.metropolis === action.track) v.building.metropolis = null;
            }
          }
          const targetCity =
            (action.cityVertexId ? state.board.vertices[action.cityVertexId] : null) ??
            ownCities.find((c) => !c.building!.metropolis);
          if (targetCity && targetCity.building && !targetCity.building.metropolis) {
            targetCity.building.metropolis = action.track;
            state.expansions.metropolisOwners[action.track] = player.id;
            appendLog(
              state,
              `${player.name} claimed the ${action.track.toUpperCase()} Metropolis (+2 VP)!`,
              'expansion',
              player.id
            );
          }
        }
        return true;
      }

      case 'BUILD_KNIGHT': {
        if (player.knightsRemaining[1] <= 0 || !hasGoods(player, BUILD_COSTS.knight)) {
          throw new Error('Cannot build Basic Knight.');
        }
        const v = state.board.vertices[action.vertexId];
        if (!v || !v.isLand || v.building || v.knight || !isVertexConnectedToPlayerRoad(state, player.id, v.id)) {
          throw new Error('Illegal Knight placement vertex.');
        }
        payGoodsToBank(state, player, BUILD_COSTS.knight);
        player.knightsRemaining[1] -= 1;
        v.knight = {
          id: `kn_${state.turnNumber}_${v.id}`,
          ownerId: player.id,
          level: 1,
          active: false,
          activatedThisTurn: false,
          upgradedThisTurn: true,
        };
        appendLog(state, `${player.name} deployed a Basic Knight (Lvl 1).`, 'build', player.id);
        return true;
      }

      case 'ACTIVATE_KNIGHT': {
        if (!hasGoods(player, BUILD_COSTS.activate_knight)) throw new Error('Need 1 Grain to activate Knight.');
        const v = state.board.vertices[action.vertexId];
        if (!v?.knight || v.knight.ownerId !== player.id || v.knight.active) {
          throw new Error('No inactive Knight at that vertex.');
        }
        payGoodsToBank(state, player, BUILD_COSTS.activate_knight);
        v.knight.active = true;
        v.knight.activatedThisTurn = true;
        appendLog(state, `${player.name} activated a Level ${v.knight.level} Knight.`, 'expansion', player.id);
        return true;
      }

      case 'UPGRADE_KNIGHT': {
        if (!hasGoods(player, BUILD_COSTS.knight)) throw new Error('Need 1 Wool + 1 Ore to upgrade Knight.');
        const v = state.board.vertices[action.vertexId];
        if (!v?.knight || v.knight.ownerId !== player.id || v.knight.upgradedThisTurn) {
          throw new Error('Knight cannot be upgraded this turn.');
        }
        const nextLvl = (v.knight.level + 1) as 2 | 3;
        if (nextLvl === 3 && player.improvements.politics < 3) {
          throw new Error('Politics Level 3 required for Mighty Knights.');
        }
        if (nextLvl > 3 || player.knightsRemaining[nextLvl] <= 0) {
          throw new Error('No higher-tier Knight pieces remaining.');
        }
        payGoodsToBank(state, player, BUILD_COSTS.knight);
        player.knightsRemaining[v.knight.level] += 1;
        player.knightsRemaining[nextLvl] -= 1;
        v.knight.level = nextLvl;
        v.knight.upgradedThisTurn = true;
        appendLog(state, `${player.name} upgraded a Knight to Level ${nextLvl}.`, 'expansion', player.id);
        return true;
      }

      case 'MOVE_KNIGHT': {
        const fromV = state.board.vertices[action.fromVertexId];
        const destV = state.board.vertices[action.toVertexId];
        if (!fromV?.knight || fromV.knight.ownerId !== player.id || !fromV.knight.active || fromV.knight.activatedThisTurn) {
          throw new Error('Knight cannot act this turn.');
        }
        if (!destV || destV.building) throw new Error('Cannot move Knight onto a building.');
        const reachable = getConnectedRoadVertices(state, player.id, fromV.id);
        if (!reachable.includes(destV.id)) throw new Error('Destination is not connected by your roads.');

        if (destV.knight) {
          if (destV.knight.ownerId === player.id || destV.knight.level >= fromV.knight.level) {
            throw new Error('Can only displace a strictly weaker opponent Knight.');
          }
          // Displaced opponent knight returns to their supply (simplified displacement)
          const victim = getPlayer(state, destV.knight.ownerId);
          victim.knightsRemaining[destV.knight.level] += 1;
          appendLog(state, `${player.name}'s Knight displaced ${victim.name}'s Knight!`, 'expansion', player.id);
        }

        destV.knight = { ...fromV.knight, active: false };
        fromV.knight = null;
        return true;
      }

      case 'CHASE_ROBBER_KNIGHT': {
        const v = state.board.vertices[action.knightVertexId];
        if (!v?.knight || v.knight.ownerId !== player.id || !v.knight.active || v.knight.activatedThisTurn) {
          throw new Error('Knight cannot chase Robber this turn.');
        }
        if (!state.board.robberHexId || !v.hexIds.includes(state.board.robberHexId)) {
          throw new Error('Knight is not adjacent to the Robber.');
        }
        if (!isRobberTargetLegal(state, action.targetHexId, false)) {
          throw new Error('Illegal Robber destination.');
        }
        v.knight.active = false;
        state.board.hexes[state.board.robberHexId].hasRobber = false;
        state.board.robberHexId = action.targetHexId;
        state.board.hexes[action.targetHexId].hasRobber = true;

        const victims = getStealVictimsForHex(state, action.targetHexId, player.id, false);
        if (victims.length > 0) {
          const victim = getPlayer(state, victims[0]);
          const stolen = pickRandomCardFromPlayer(victim, rng.next);
          if (stolen) {
            if (isCommodity(stolen)) {
              victim.commodities[stolen] -= 1;
              player.commodities[stolen] += 1;
            } else {
              victim.resources[stolen] -= 1;
              player.resources[stolen] += 1;
            }
          }
        }
        appendLog(state, `${player.name}'s Knight chased the Robber away!`, 'expansion', player.id);
        return true;
      }

      case 'PLAY_PROGRESS_CARD': {
        const idx = player.progressCards.findIndex((c) => c.id === action.cardId);
        if (idx === -1) throw new Error('Progress Card not found in hand.');
        const card = player.progressCards.splice(idx, 1)[0];
        const params = action.params ?? {};

        switch (card.type) {
          case 'alchemist':
            player.alchemistUsedThisTurn = true;
            break;
          case 'crane':
            player.craneDiscountActive = true;
            break;
          case 'medicine':
            player.medicineDiscountActive = true;
            break;
          case 'road_building_ck':
            state.freeRoadsRemaining = Math.min(2, player.roadsRemaining);
            break;
          case 'engineer': {
            const city = Object.values(state.board.vertices).find(
              (v) => v.building?.ownerId === player.id && v.building.kind === 'city' && !v.building.hasCityWall
            );
            if (city && player.cityWallsRemaining > 0) {
              city.building!.hasCityWall = true;
              player.cityWallsRemaining -= 1;
            }
            break;
          }
          case 'merchant': {
            const hexId =
              (params.hexId as string | undefined) ??
              Object.values(state.board.hexes).find(
                (h) =>
                  terrainToResource(h.terrain) !== null &&
                  Object.values(state.board.vertices).some((v) => v.hexIds.includes(h.id) && v.building?.ownerId === player.id)
              )?.id;
            if (hexId && state.board.hexes[hexId]) {
              if (state.board.merchantHexId && state.board.hexes[state.board.merchantHexId]) {
                state.board.hexes[state.board.merchantHexId].hasMerchant = false;
              }
              state.board.merchantHexId = hexId;
              state.board.merchantOwnerId = player.id;
              state.board.hexes[hexId].hasMerchant = true;
            }
            break;
          }
          case 'resource_monopoly': {
            const res = (params.resource as ResourceType | undefined) ?? 'ore';
            for (const opp of state.players) {
              if (opp.id === player.id) continue;
              const take = Math.min(2, opp.resources[res]);
              opp.resources[res] -= take;
              player.resources[res] += take;
            }
            break;
          }
          case 'trade_monopoly': {
            const comm = (params.commodity as CommodityType | undefined) ?? 'cloth';
            for (const opp of state.players) {
              if (opp.id === player.id) continue;
              const take = Math.min(1, opp.commodities[comm]);
              opp.commodities[comm] -= take;
              player.commodities[comm] += take;
            }
            break;
          }
          case 'irrigation': {
            const fieldHexes = Object.values(state.board.hexes).filter(
              (h) =>
                h.terrain === 'fields' &&
                Object.values(state.board.vertices).some((v) => v.hexIds.includes(h.id) && v.building?.ownerId === player.id)
            ).length;
            giveResourceFromBank(state, player, 'grain', fieldHexes * 2);
            break;
          }
          case 'mining': {
            const mtnHexes = Object.values(state.board.hexes).filter(
              (h) =>
                h.terrain === 'mountains' &&
                Object.values(state.board.vertices).some((v) => v.hexIds.includes(h.id) && v.building?.ownerId === player.id)
            ).length;
            giveResourceFromBank(state, player, 'ore', mtnHexes * 2);
            break;
          }
          case 'smithy': {
            let upgraded = 0;
            for (const v of Object.values(state.board.vertices)) {
              if (upgraded >= 2) break;
              if (v.knight?.ownerId === player.id && v.knight.level === 1 && player.knightsRemaining[2] > 0) {
                player.knightsRemaining[1] += 1;
                player.knightsRemaining[2] -= 1;
                v.knight.level = 2;
                upgraded++;
              }
            }
            break;
          }
          case 'warlord': {
            for (const v of Object.values(state.board.vertices)) {
              if (v.knight?.ownerId === player.id && !v.knight.active) {
                v.knight.active = true;
              }
            }
            break;
          }
          case 'bishop': {
            if (state.expansions.barbariansHaveAttacked) {
              state.phase = 'move_robber';
            }
            break;
          }
          case 'wedding': {
            for (const opp of state.players) {
              if (opp.id === player.id || opp.visibleVp <= player.visibleVp) continue;
              for (let k = 0; k < 2; k++) {
                const c = pickRandomCardFromPlayer(opp, rng.next);
                if (!c) break;
                if (isCommodity(c)) { opp.commodities[c] -= 1; player.commodities[c] += 1; }
                else { opp.resources[c] -= 1; player.resources[c] += 1; }
              }
            }
            break;
          }
          case 'master_merchant':
          case 'commercial_harbor':
          case 'spy':
          case 'saboteur':
          case 'deserter':
          case 'diplomat':
          case 'intrigue':
          case 'inventor': {
            // Crisp authentic effects
            if (card.type === 'spy') {
              const target = state.players.find((o) => o.id !== player.id && o.progressCards.length > 0);
              if (target && player.progressCards.length < 4) {
                player.progressCards.push(target.progressCards.pop()!);
              }
            } else if (card.type === 'saboteur') {
              for (const opp of state.players) {
                if (opp.id === player.id || opp.visibleVp < player.visibleVp) continue;
                const drop = Math.floor(totalHandCards(opp) / 2);
                for (let k = 0; k < drop; k++) {
                  const c = pickRandomCardFromPlayer(opp, rng.next);
                  if (!c) break;
                  if (isCommodity(c)) { opp.commodities[c] -= 1; state.commodityBank[c] += 1; }
                  else { opp.resources[c] -= 1; state.bank[c] += 1; }
                }
              }
            } else if (card.type === 'master_merchant') {
              const richer = state.players.find((o) => o.id !== player.id && o.visibleVp > player.visibleVp);
              if (richer) {
                for (let k = 0; k < 2; k++) {
                  const c = pickRandomCardFromPlayer(richer, rng.next);
                  if (!c) break;
                  if (isCommodity(c)) { richer.commodities[c] -= 1; player.commodities[c] += 1; }
                  else { richer.resources[c] -= 1; player.resources[c] += 1; }
                }
              }
            } else if (card.type === 'commercial_harbor') {
              const target = state.players.find((o) => o.id !== player.id && ALL_COMMODITIES.some((c) => o.commodities[c] > 0));
              const giveRes = ALL_RESOURCES.find((r) => player.resources[r] > 0);
              if (target && giveRes) {
                const takeComm = ALL_COMMODITIES.find((c) => target.commodities[c] > 0)!;
                player.resources[giveRes] -= 1;
                target.resources[giveRes] += 1;
                target.commodities[takeComm] -= 1;
                player.commodities[takeComm] += 1;
              }
            } else if (card.type === 'deserter' || card.type === 'intrigue') {
              const oppKnightV = Object.values(state.board.vertices).find(
                (v) => v.knight && v.knight.ownerId !== player.id
              );
              if (oppKnightV?.knight) {
                const opp = getPlayer(state, oppKnightV.knight.ownerId);
                opp.knightsRemaining[oppKnightV.knight.level] += 1;
                oppKnightV.knight = null;
              }
            } else if (card.type === 'diplomat') {
              // Remove an open opponent road or gain 1 free road
              state.freeRoadsRemaining = Math.min(1, player.roadsRemaining);
            } else if (card.type === 'inventor') {
              // Swap two non-2/12/6/8 number tokens
              const swappable = Object.values(state.board.hexes).filter(
                (h) => h.numberToken !== null && ![2, 6, 8, 12].includes(h.numberToken)
              );
              if (swappable.length >= 2) {
                const tmp = swappable[0].numberToken;
                swappable[0].numberToken = swappable[1].numberToken;
                swappable[1].numberToken = tmp;
              }
            }
            break;
          }
          default:
            giveCommodityFromBank(state, player, 'cloth', 1);
            break;
        }

        appendLog(state, `${player.name} played Progress Card: ${card.type}.`, 'card', player.id);
        return true;
      }

      default:
        return false;
    }
  },

  computeVictoryPoints(state, playerId) {
    const p = getPlayer(state, playerId);
    let visible = p.defenderOfCatanVp;
    if (state.board.merchantOwnerId === playerId) visible += 1;
    return { visible, hidden: 0 };
  },
};
