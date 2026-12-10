import type { ExpansionModule } from '../types/expansion.js';
import type { GameAction } from '../types/actions.js';
import type { FishToken, GameState, PlayerState } from '../types/game.js';
import { ALL_RESOURCES } from '../types/resources.js';
import { reclassifyBoardTopology } from '../engine/board.js';
import {
  appendLog,
  getActivePlayer,
  getPlayer,
  giveResourceFromBank,
  isCommodity,
  isEdgeConnectedToPlayerNetwork,
  pickRandomCardFromPlayer,
  totalHandCards,
} from '../engine/helpers.js';
import { isSeafarers } from './compatibility.js';

function createFishBag(): FishToken[] {
  const tokens: FishToken[] = [];
  let idx = 0;
  for (let i = 0; i < 11; i++) tokens.push({ id: `fish_${idx++}`, value: 1 });
  for (let i = 0; i < 10; i++) tokens.push({ id: `fish_${idx++}`, value: 2 });
  for (let i = 0; i < 8; i++) tokens.push({ id: `fish_${idx++}`, value: 3 });
  tokens.push({ id: `fish_boot`, value: 0, isOldBoot: true });
  return tokens;
}

export function totalPlayerFish(player: PlayerState): number {
  return player.fishTokens.reduce((sum, t) => sum + t.value, 0);
}

function spendFishTokens(state: GameState, player: PlayerState, cost: number): void {
  // Sort ascending so we minimize overpay
  player.fishTokens.sort((a, b) => a.value - b.value);
  let paid = 0;
  while (paid < cost && player.fishTokens.length > 0) {
    const tok = player.fishTokens.shift()!;
    paid += tok.value;
    state.expansions.fishBag.push(tok);
  }
}

export const fishermenModule: ExpansionModule = {
  id: 'fishermen',
  name: 'Fishermen of Catan',
  priority: 30,

  setupBoard(board, _config, rng) {
    // Convert desert into Central Fishing Lake (produces on 2, 3, 11, 12)
    for (const h of Object.values(board.hexes)) {
      if (h.terrain === 'desert') {
        h.terrain = 'lake';
        h.numberToken = null;
        h.hasRobber = false;
        if (board.robberHexId === h.id) {
          board.robberHexId = null;
        }
      }
    }
    // Add 6 coastal Fishing Shoals on sea hexes that don't host harbors
    const shoalNumbers = rng.shuffle([4, 5, 6, 8, 9, 10]);
    const seaHexes = Object.values(board.hexes).filter((h) => h.terrain === 'sea');
    let placed = 0;
    for (const sea of seaHexes) {
      if (placed >= shoalNumbers.length) break;
      const touchesHarbor = Object.values(board.vertices).some(
        (v) => v.hexIds.includes(sea.id) && v.harbor !== null
      );
      if (!touchesHarbor) {
        sea.fishingNumber = shoalNumbers[placed++];
      }
    }
    reclassifyBoardTopology(board.hexes, board.vertices, board.edges);
  },

  setupState(state, _config, rng) {
    state.expansions.fishBag = rng.shuffle(createFishBag());
  },

  onResourceProduction(state, roll, rng) {
    const sum = roll.sum;
    const isLakeRoll = sum === 2 || sum === 3 || sum === 11 || sum === 12;

    for (const v of Object.values(state.board.vertices)) {
      if (!v.building || v.fishingHexIds.length === 0) continue;
      for (const hId of v.fishingHexIds) {
        const h = state.board.hexes[hId];
        if (!h) continue;
        const triggered = (h.terrain === 'lake' && isLakeRoll) || h.fishingNumber === sum;
        if (!triggered) continue;

        const owner = getPlayer(state, v.building.ownerId);
        const draws = v.building.kind === 'city' ? 2 : 1;
        for (let i = 0; i < draws; i++) {
          if (state.expansions.fishBag.length === 0) break;
          // Draw random fish token
          const idx = rng.int(0, state.expansions.fishBag.length - 1);
          const tok = state.expansions.fishBag.splice(idx, 1)[0];
          if (tok.isOldBoot) {
            owner.hasOldBoot = true;
            appendLog(state, `${owner.name} fished up the Old Boot (+1 VP needed to win)!`, 'expansion', owner.id);
          } else {
            owner.fishTokens.push(tok);
            appendLog(state, `${owner.name} caught a Fish Token (${tok.value} fish).`, 'expansion', owner.id);
          }
        }
      }
    }
  },

  getLegalActions(state, playerId) {
    if (state.phase !== 'main' || getActivePlayer(state).id !== playerId) return [];
    const player = getPlayer(state, playerId);
    const fish = totalPlayerFish(player);
    const actions: GameAction[] = [];

    // 2 Fish: Move robber off-board
    if (fish >= 2 && state.board.robberHexId !== null) {
      actions.push({ type: 'SPEND_FISH', playerId, cost: 2 });
    }
    // 3 Fish: Steal 1 random card from any opponent with cards
    if (fish >= 3) {
      for (const opp of state.players) {
        if (opp.id !== playerId && totalHandCards(opp) > 0) {
          actions.push({ type: 'SPEND_FISH', playerId, cost: 3, targetPlayerId: opp.id });
        }
      }
    }
    // 4 Fish: Take 1 resource of choice from bank
    if (fish >= 4) {
      for (const r of ALL_RESOURCES) {
        if (state.bank[r] > 0) {
          actions.push({ type: 'SPEND_FISH', playerId, cost: 4, resource: r });
        }
      }
    }
    // 5 Fish: Build 1 free road (or ship)
    if (fish >= 5 && player.roadsRemaining > 0) {
      for (const e of Object.values(state.board.edges)) {
        if (isEdgeConnectedToPlayerNetwork(state, playerId, e.id, 'road')) {
          actions.push({ type: 'SPEND_FISH', playerId, cost: 5, edgeId: e.id, asShip: false });
          break; // Bot/UI can pass any legal edgeId; provide sample for discovery
        }
      }
    }
    // 7 Fish: Draw 1 free Dev Card
    if (fish >= 7 && state.devDeck.length > 0) {
      actions.push({ type: 'SPEND_FISH', playerId, cost: 7 });
    }
    // Gift Old Boot to opponent with equal or higher visible VP
    if (player.hasOldBoot) {
      for (const opp of state.players) {
        if (opp.id !== playerId && opp.visibleVp >= player.visibleVp) {
          actions.push({ type: 'GIFT_OLD_BOOT', playerId, targetPlayerId: opp.id });
        }
      }
    }
    return actions;
  },

  applyAction(state, action, rng) {
    if (action.type === 'GIFT_OLD_BOOT') {
      const player = getPlayer(state, action.playerId);
      const target = getPlayer(state, action.targetPlayerId);
      if (!player.hasOldBoot || target.visibleVp < player.visibleVp) {
        throw new Error('Can only gift the Old Boot to an opponent with equal or higher VP.');
      }
      player.hasOldBoot = false;
      target.hasOldBoot = true;
      appendLog(state, `${player.name} gifted the Old Boot to ${target.name}!`, 'expansion', player.id);
      return true;
    }

    if (action.type !== 'SPEND_FISH') return false;
    if (state.phase !== 'main' || getActivePlayer(state).id !== action.playerId) {
      throw new Error('Can only spend fish during your Main Phase.');
    }
    const player = getPlayer(state, action.playerId);
    const fish = totalPlayerFish(player);
    if (fish < action.cost) {
      throw new Error(`Not enough fish (have ${fish}, need ${action.cost}).`);
    }

    switch (action.cost) {
      case 2: {
        if (state.board.robberHexId && state.board.hexes[state.board.robberHexId]) {
          state.board.hexes[state.board.robberHexId].hasRobber = false;
        }
        state.board.robberHexId = null;
        spendFishTokens(state, player, 2);
        appendLog(state, `${player.name} spent 2 Fish to chase the Robber off-board.`, 'expansion', player.id);
        return true;
      }
      case 3: {
        if (!action.targetPlayerId) throw new Error('Must choose a target player.');
        const victim = getPlayer(state, action.targetPlayerId);
        const card = pickRandomCardFromPlayer(victim, rng.next);
        if (!card) throw new Error('Target has no cards to steal.');
        if (isCommodity(card)) {
          victim.commodities[card] -= 1;
          player.commodities[card] += 1;
        } else {
          victim.resources[card] -= 1;
          player.resources[card] += 1;
        }
        spendFishTokens(state, player, 3);
        appendLog(state, `${player.name} spent 3 Fish to steal a card from ${victim.name}.`, 'expansion', player.id);
        return true;
      }
      case 4: {
        if (!action.resource || state.bank[action.resource] <= 0) {
          throw new Error('Must choose an available resource.');
        }
        giveResourceFromBank(state, player, action.resource, 1);
        spendFishTokens(state, player, 4);
        appendLog(state, `${player.name} spent 4 Fish to claim 1 ${action.resource}.`, 'expansion', player.id);
        return true;
      }
      case 5: {
        if (!action.edgeId) throw new Error('Must choose a legal edge.');
        const kind: 'road' | 'ship' = action.asShip && isSeafarers(state.config) ? 'ship' : 'road';
        if (!isEdgeConnectedToPlayerNetwork(state, player.id, action.edgeId, kind)) {
          throw new Error('Selected edge is not legally connected.');
        }
        state.board.edges[action.edgeId].route = { ownerId: player.id, kind, placedOnTurn: state.turnNumber };
        if (kind === 'ship') player.shipsRemaining -= 1;
        else player.roadsRemaining -= 1;
        spendFishTokens(state, player, 5);
        appendLog(state, `${player.name} spent 5 Fish to build a free ${kind}.`, 'expansion', player.id);
        return true;
      }
      case 7: {
        if (state.devDeck.length === 0) throw new Error('Dev deck is empty.');
        const card = state.devDeck.pop()!;
        card.boughtOnTurn = state.turnNumber;
        player.devCards.push(card);
        spendFishTokens(state, player, 7);
        appendLog(state, `${player.name} spent 7 Fish to draw a free Development Card.`, 'expansion', player.id);
        return true;
      }
    }
  },
};
