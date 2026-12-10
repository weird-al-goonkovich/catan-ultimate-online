import type { ExpansionModule } from '../types/expansion.js';
import type { GameAction } from '../types/actions.js';
import type { FavorTokenKind } from '../types/game.js';
import { ALL_RESOURCES } from '../types/resources.js';
import {
  appendLog,
  getActivePlayer,
  getPlayer,
  giveResourceFromBank,
  hasGoods,
  isEdgeConnectedToPlayerNetwork,
  payGoodsToBank,
} from '../engine/helpers.js';

export const frenemiesModule: ExpansionModule = {
  id: 'frenemies',
  name: 'Frenemies of Catan',
  priority: 35,

  setupState(state, _config, rng) {
    const supply: FavorTokenKind[] = [
      'free_trade', 'free_trade', 'free_trade', 'free_trade',
      'free_road', 'free_road', 'free_road',
      'dev_discount', 'dev_discount', 'dev_discount',
      'guild_vp', 'guild_vp', 'guild_vp', 'guild_vp',
    ];
    state.expansions.favorSupply = rng.shuffle(supply);
  },

  getLegalActions(state, playerId) {
    if (state.phase !== 'main' || getActivePlayer(state).id !== playerId) return [];
    const player = getPlayer(state, playerId);
    const actions: GameAction[] = [];

    // Gift 1 resource to an opponent with equal or lower visible VP
    if (state.expansions.favorSupply.length > 0) {
      for (const opp of state.players) {
        if (opp.id === playerId || opp.visibleVp > player.visibleVp) continue;
        for (const r of ALL_RESOURCES) {
          if (player.resources[r] > 0) {
            actions.push({ type: 'GIFT_RESOURCE_FRENEMIES', playerId, targetPlayerId: opp.id, resource: r });
          }
        }
      }
    }

    // Spend Favor Tokens
    if (player.favorTokens.includes('free_trade')) {
      for (const give of ALL_RESOURCES) {
        if (player.resources[give] <= 0) continue;
        for (const receive of ALL_RESOURCES) {
          if (receive !== give && state.bank[receive] > 0) {
            actions.push({ type: 'USE_FAVOR_TOKEN', playerId, kind: 'free_trade', give, receive });
          }
        }
      }
    }
    if (player.favorTokens.includes('free_road') && player.roadsRemaining > 0) {
      for (const e of Object.values(state.board.edges)) {
        if (isEdgeConnectedToPlayerNetwork(state, playerId, e.id, 'road')) {
          actions.push({ type: 'USE_FAVOR_TOKEN', playerId, kind: 'free_road', edgeId: e.id });
          break;
        }
      }
    }
    if (
      player.favorTokens.includes('dev_discount') &&
      state.devDeck.length > 0 &&
      hasGoods(player, { grain: 1, ore: 1 })
    ) {
      actions.push({ type: 'USE_FAVOR_TOKEN', playerId, kind: 'dev_discount' });
    }

    return actions;
  },

  applyAction(state, action) {
    if (action.type === 'GIFT_RESOURCE_FRENEMIES') {
      const player = getPlayer(state, action.playerId);
      const target = getPlayer(state, action.targetPlayerId);
      if (target.visibleVp > player.visibleVp) {
        throw new Error('Frenemies gift must go to a player with equal or lower VP.');
      }
      if (player.resources[action.resource] <= 0) {
        throw new Error(`You do not have ${action.resource} to gift.`);
      }
      player.resources[action.resource] -= 1;
      target.resources[action.resource] += 1;

      if (state.expansions.favorSupply.length > 0) {
        const token = state.expansions.favorSupply.pop()!;
        if (token === 'guild_vp') player.frenemiesVp += 1;
        else player.favorTokens.push(token);
        appendLog(
          state,
          `${player.name} gifted 1 ${action.resource} to ${target.name} and earned a Favor Token (${token})!`,
          'expansion',
          player.id
        );
      }
      return true;
    }

    if (action.type === 'USE_FAVOR_TOKEN') {
      const player = getPlayer(state, action.playerId);
      const idx = player.favorTokens.indexOf(action.kind);
      if (idx === -1) throw new Error(`No "${action.kind}" Favor Token held.`);

      if (action.kind === 'free_trade') {
        if (!action.give || !action.receive || player.resources[action.give] <= 0 || state.bank[action.receive] <= 0) {
          throw new Error('Invalid 1:1 Favor trade.');
        }
        payGoodsToBank(state, player, { [action.give]: 1 });
        giveResourceFromBank(state, player, action.receive, 1);
        player.favorTokens.splice(idx, 1);
        appendLog(state, `${player.name} used a Favor Token for a 1:1 swap (${action.give} → ${action.receive}).`, 'expansion', player.id);
        return true;
      }

      if (action.kind === 'free_road') {
        if (!action.edgeId || !isEdgeConnectedToPlayerNetwork(state, player.id, action.edgeId, 'road')) {
          throw new Error('Invalid edge for free Favor road.');
        }
        state.board.edges[action.edgeId].route = { ownerId: player.id, kind: 'road', placedOnTurn: state.turnNumber };
        player.roadsRemaining -= 1;
        player.favorTokens.splice(idx, 1);
        appendLog(state, `${player.name} used a Favor Token to build a free Road.`, 'expansion', player.id);
        return true;
      }

      if (action.kind === 'dev_discount') {
        if (state.devDeck.length === 0 || !hasGoods(player, { grain: 1, ore: 1 })) {
          throw new Error('Requires 1 Grain + 1 Ore and a non-empty Dev Deck.');
        }
        payGoodsToBank(state, player, { grain: 1, ore: 1 });
        const card = state.devDeck.pop()!;
        card.boughtOnTurn = state.turnNumber;
        player.devCards.push(card);
        player.favorTokens.splice(idx, 1);
        appendLog(state, `${player.name} used a Favor Token to buy a discounted Dev Card.`, 'expansion', player.id);
        return true;
      }
    }

    return false;
  },

  computeVictoryPoints(state, playerId) {
    const p = getPlayer(state, playerId);
    return { visible: p.frenemiesVp, hidden: 0 };
  },
};
