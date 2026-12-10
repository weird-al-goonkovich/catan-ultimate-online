import {
  ALL_COMMODITIES,
  ALL_RESOURCES,
  type BotDifficulty,
  type ResourceType,
} from '../types/resources.js';
import type { GameAction } from '../types/actions.js';
import type { GameState, PlayerState, TradeOffer } from '../types/game.js';
import { getLegalActions, BUILD_COSTS } from '../engine/engine.js';
import { getPipCount, isLandTerrain } from '../engine/board.js';
import {
  getPlayer,
  getPlayerHandLimit,
  hasGoods,
  isCommodity,
  terrainToResource,
  totalHandCards,
} from '../engine/helpers.js';
import { getActiveExpansionModules } from '../expansions/registry.js';

export interface BotDecision {
  action: GameAction;
  speech?: string;
}

function scoreVertex(state: GameState, player: PlayerState, vertexId: string): number {
  const v = state.board.vertices[vertexId];
  if (!v) return -999;
  let score = 0;
  const seenResources = new Set<ResourceType>();
  let hasWood = false;
  let hasBrick = false;
  let hasOre = false;
  let hasGrain = false;

  for (const hId of v.hexIds) {
    const h = state.board.hexes[hId];
    if (!h) continue;
    const pips = getPipCount(h.numberToken);
    if (h.terrain === 'gold_field') {
      score += pips * 3.2;
    } else if (h.terrain === 'oil_field') {
      score += pips * 2.5;
    } else if (h.terrain === 'lake' || h.fishingNumber != null) {
      score += 4;
    } else {
      const res = terrainToResource(h.terrain);
      if (res) {
        score += pips * 2.0;
        seenResources.add(res);
        if (res === 'wood') hasWood = true;
        if (res === 'brick') hasBrick = true;
        if (res === 'ore') hasOre = true;
        if (res === 'grain') hasGrain = true;
      }
    }
    // Foreign island bonus in Seafarers
    if (h.islandId && player.visitedIslandIds.length > 0 && !player.visitedIslandIds.includes(h.islandId)) {
      score += 14;
    }
  }

  // Resource diversity bonus
  score += seenResources.size * 3.5;
  if (hasWood && hasBrick) score += 3;
  if (hasOre && hasGrain) score += 3.5;
  if (v.harbor === 'generic') score += 3;
  else if (v.harbor) score += 4.5;
  if (v.isCoastal && (state.config.mode === 'seafarers' || state.config.mode === 'explorers_and_pirates')) {
    score += 4;
  }

  return score;
}

function scoreRobberHex(state: GameState, bot: PlayerState, hexId: string, isPirate: boolean): number {
  const hex = state.board.hexes[hexId];
  if (!hex) return -100;
  let score = 0;
  const pips = getPipCount(hex.numberToken);

  if (isPirate) {
    for (const e of Object.values(state.board.edges)) {
      if (!e.hexIds.includes(hexId) || e.route?.kind !== 'ship') continue;
      if (e.route.ownerId === bot.id) score -= 20;
      else {
        const opp = getPlayer(state, e.route.ownerId);
        score += 10 + opp.visibleVp * 2;
      }
    }
    return score;
  }

  for (const v of Object.values(state.board.vertices)) {
    if (!v.hexIds.includes(hexId) || !v.building) continue;
    const mult = v.building.kind === 'city' ? 2 : 1;
    if (v.building.ownerId === bot.id) {
      score -= pips * mult * 4;
    } else {
      const opp = getPlayer(state, v.building.ownerId);
      score += pips * mult * (2 + opp.visibleVp * 0.6);
    }
  }
  return score;
}

function getNeededResource(state: GameState, bot: PlayerState): ResourceType {
  // Pick the scarcest resource that helps build a City or Settlement
  const desired: ResourceType[] =
    bot.settlementsRemaining > 0 && bot.visibleVp < 6
      ? ['wood', 'brick', 'grain', 'wool', 'ore']
      : ['ore', 'grain', 'wood', 'brick', 'wool'];
  let best = desired[0];
  let lowest = Infinity;
  for (const r of desired) {
    if (state.bank[r] <= 0) continue;
    if (bot.resources[r] < lowest) {
      lowest = bot.resources[r];
      best = r;
    }
  }
  return best;
}

function buildSmartDiscard(state: GameState, bot: PlayerState): GameAction {
  const need = Math.floor(totalHandCards(bot) / 2);
  const resDiscard: Partial<Record<ResourceType, number>> = {};
  const commDiscard: Partial<Record<'cloth' | 'coin' | 'paper', number>> = {};
  let rem = need;

  // Discard most abundant resources first while keeping pairs
  const sortedRes = [...ALL_RESOURCES].sort((a, b) => bot.resources[b] - bot.resources[a]);
  for (const r of sortedRes) {
    if (rem <= 0) break;
    const take = Math.min(rem, Math.max(0, bot.resources[r] - 1));
    if (take > 0) {
      resDiscard[r] = take;
      rem -= take;
    }
  }
  for (const r of sortedRes) {
    if (rem <= 0) break;
    const already = resDiscard[r] ?? 0;
    const take = Math.min(rem, bot.resources[r] - already);
    if (take > 0) {
      resDiscard[r] = already + take;
      rem -= take;
    }
  }
  for (const c of ALL_COMMODITIES) {
    if (rem <= 0) break;
    const take = Math.min(rem, bot.commodities[c]);
    if (take > 0) {
      commDiscard[c] = take;
      rem -= take;
    }
  }
  return { type: 'DISCARD_CARDS', playerId: bot.id, resources: resDiscard, commodities: commDiscard };
}

export function evaluateTradeOfferForBot(
  state: GameState,
  botId: string,
  trade: TradeOffer
): boolean {
  const bot = getPlayer(state, botId);
  const proposer = getPlayer(state, trade.fromPlayerId);
  if (!hasGoods(bot, trade.requesting)) return false;

  // Refuse trades that hand a near-winning leader the victory on standard/ruthless
  if (bot.botDifficulty !== 'casual' && proposer.visibleVp >= state.config.vpTarget - 2) {
    return false;
  }

  let gainVal = 0;
  let lossVal = 0;
  for (const [g, amt] of Object.entries(trade.offering)) {
    if (!amt) continue;
    const have = isCommodity(g as ResourceType)
      ? bot.commodities[g as 'cloth' | 'coin' | 'paper']
      : bot.resources[g as ResourceType];
    gainVal += amt * (have === 0 ? 1.8 : 1.0);
  }
  for (const [g, amt] of Object.entries(trade.requesting)) {
    if (!amt) continue;
    const have = isCommodity(g as ResourceType)
      ? bot.commodities[g as 'cloth' | 'coin' | 'paper']
      : bot.resources[g as ResourceType];
    lossVal += amt * (have <= amt ? 1.7 : 0.9);
  }
  const threshold = bot.botDifficulty === 'casual' ? 0.85 : bot.botDifficulty === 'ruthless' ? 1.15 : 1.0;
  return gainVal >= lossVal * threshold;
}

/**
 * Pick the highest-utility legal action for `botId` across Base + every active expansion.
 */
export function pickBotAction(state: GameState, botId: string): BotDecision | null {
  const legal = getLegalActions(state, botId);
  if (legal.length === 0) return null;

  const bot = getPlayer(state, botId);
  const diff: BotDifficulty = bot.botDifficulty;

  // Immediate deterministic phases
  if (state.phase === 'discard') {
    return { action: buildSmartDiscard(state, bot) };
  }

  if (state.phase === 'pre_roll') {
    const alch = legal.find((a) => a.type === 'PLAY_PROGRESS_CARD');
    if (alch && diff !== 'casual') return { action: alch, speech: 'Adjusting the dice with Alchemist!' };
    const knight = legal.find((a) => a.type === 'PLAY_DEV_KNIGHT');
    if (knight && state.board.robberHexId) {
      const robberBlocksMe = Object.values(state.board.vertices).some(
        (v) => v.hexIds.includes(state.board.robberHexId!) && v.building?.ownerId === bot.id
      );
      if (robberBlocksMe) return { action: knight, speech: 'My Knight will clear this Robber!' };
    }
    const roll = legal.find((a) => a.type === 'ROLL_DICE')!;
    return { action: roll };
  }

  // Score every legal action
  const barbarianUrgent =
    (state.config.mode === 'cities_and_knights' || state.config.mode === 'seafarers_ck') &&
    state.expansions.barbarianPosition >= 4;

  const pollutionHigh =
    state.config.mode === 'new_energies' && state.expansions.globalPollution >= 65;

  const oilDisasterHigh = state.expansions.oilDisasterTrack % 5 >= 3 || state.expansions.floodCount >= 2;

  // Deterministic pseudo-noise for casual/standard variety
  const noiseSeed = (state.turnNumber * 31 + state.log.length * 17 + bot.seatIndex * 13) % 97;
  const noiseMag = diff === 'casual' ? 12 : diff === 'standard' ? 3 : 0.5;

  const scores = new Map<GameAction, number>();
  const neededRes = getNeededResource(state, bot);

  for (let idx = 0; idx < legal.length; idx++) {
    const a = legal[idx];
    let s = 0;

    switch (a.type) {
      case 'PLACE_INITIAL_SETTLEMENT':
        s = 100 + scoreVertex(state, bot, a.vertexId);
        break;
      case 'PLACE_INITIAL_ROAD': {
        const edge = state.board.edges[a.edgeId];
        const v1 = state.board.vertices[edge.v1];
        const v2 = state.board.vertices[edge.v2];
        s = 10 + (v1.isCoastal || v2.isCoastal ? 3 : 0);
        break;
      }
      case 'MOVE_ROBBER':
        s = 50 + scoreRobberHex(state, bot, a.hexId, Boolean(a.movePirate));
        break;
      case 'STEAL_CARD': {
        const v = getPlayer(state, a.victimId);
        s = 40 + v.visibleVp * 5 + totalHandCards(v);
        break;
      }
      case 'PICK_GOLD_RESOURCES':
        s = a.resources[0] === neededRes ? 80 : 40;
        break;
      case 'PICK_AQUEDUCT_RESOURCE':
        s = a.resource === neededRes ? 80 : 40;
        break;
      case 'DOWNGRADE_CITY': {
        const v = state.board.vertices[a.vertexId];
        s = 50 - scoreVertex(state, bot, v.id); // Downgrade least valuable city
        break;
      }
      case 'BUILD_CITY':
        s = 95 + scoreVertex(state, bot, a.vertexId) * 0.5;
        break;
      case 'BUILD_SETTLEMENT':
        s = 90 + scoreVertex(state, bot, a.vertexId) * 0.5;
        break;
      case 'BUILD_HARBOR_SETTLEMENT':
        s = 92;
        break;
      case 'UPGRADE_IMPROVEMENT': {
        const cur = bot.improvements[a.track];
        // Huge priority for Aqueduct (Science 3) and Metropolis (Lvl 4/5)
        s = 76 + (cur === 2 && a.track === 'science' ? 22 : 0) + (cur >= 3 ? 30 : 0);
        break;
      }
      case 'BUILD_KNIGHT':
        s = barbarianUrgent ? 88 : 55;
        break;
      case 'ACTIVATE_KNIGHT':
        s = barbarianUrgent ? 96 : 42;
        break;
      case 'UPGRADE_KNIGHT':
        s = barbarianUrgent ? 78 : 48;
        break;
      case 'BUILD_CITY_WALL':
        s = totalHandCards(bot) >= getPlayerHandLimit(state, bot) ? 72 : 38;
        break;
      case 'CHASE_ROBBER_KNIGHT':
        s = 68;
        break;
      case 'MOVE_KNIGHT':
        s = 12;
        break;
      case 'PLAY_PROGRESS_CARD':
        s = 74;
        break;
      case 'BUILD_SHIP': {
        const edge = state.board.edges[a.edgeId];
        const touchesFog = edge.hexIds.some((hId) => state.board.hexes[hId]?.terrain === 'fog');
        s = touchesFog ? 84 : 46;
        break;
      }
      case 'MOVE_SHIP': {
        const edge = state.board.edges[a.toEdgeId];
        const touchesFog = edge.hexIds.some((hId) => state.board.hexes[hId]?.terrain === 'fog');
        s = touchesFog ? 64 : -5; // Don't shuffle ships aimlessly
        break;
      }
      case 'BUILD_ROAD': {
        const edge = state.board.edges[a.edgeId];
        const touchesFog = edge.hexIds.some((hId) => state.board.hexes[hId]?.terrain === 'fog');
        const canExpand = bot.settlementsRemaining > 0 && bot.roadsRemaining > 5;
        s = state.freeRoadsRemaining > 0 ? 95 : touchesFog ? 78 : canExpand ? 44 : 18;
        break;
      }
      case 'BUY_DEV_CARD':
        s = 58 + (bot.playedKnights >= 2 ? 15 : 0);
        break;
      case 'PLAY_DEV_KNIGHT':
        s = 66 + (bot.playedKnights === 2 ? 25 : 0);
        break;
      case 'PLAY_DEV_ROAD_BUILDING':
      case 'PLAY_DEV_YEAR_OF_PLENTY':
      case 'PLAY_DEV_MONOPOLY':
        s = 75;
        break;
      case 'MARITIME_TRADE': {
        // Only trade if we have surplus of `give` and actually need `receive` (prevents infinite loops!)
        const haveGive = isCommodity(a.give) ? bot.commodities[a.give] : bot.resources[a.give];
        const haveRec = isCommodity(a.receive) ? 0 : bot.resources[a.receive];
        if (haveGive >= a.giveCount && haveRec === 0 && a.receive === neededRes) {
          s = 36;
        } else if (haveGive >= a.giveCount + 2 && haveRec < 2) {
          s = 22;
        } else {
          s = -20; // Below END_TURN so bot never loops maritime trades
        }
        break;
      }
      case 'RESPOND_TRADE': {
        const trade = state.activeTrades.find((t) => t.id === a.tradeId);
        const want = trade ? evaluateTradeOfferForBot(state, botId, trade) : false;
        s = a.accept === want ? 80 : -10;
        break;
      }
      case 'EXECUTE_TRADE':
        s = 85;
        break;
      case 'SPEND_FISH':
        s = a.cost === 7 ? 74 : a.cost === 5 ? 64 : a.cost === 4 && a.resource === neededRes ? 62 : a.cost === 3 ? 52 : 30;
        break;
      case 'GIFT_OLD_BOOT':
        s = 98; // Always dump the Old Boot!
        break;
      case 'SEQUESTER_OIL':
        s = oilDisasterHigh || bot.sequesteredOil < 3 ? 74 : 45;
        break;
      case 'BURN_OIL_FOR_METROPOLIS':
        s = 96;
        break;
      case 'BURN_OIL_FOR_RESOURCES':
        s = oilDisasterHigh ? 25 : a.resources[0] === neededRes ? 68 : 30;
        break;
      case 'GIFT_RESOURCE_FRENEMIES':
        s = bot.resources[a.resource] >= 3 ? 48 : -10;
        break;
      case 'USE_FAVOR_TOKEN':
        s = 72;
        break;
      // Explorers & Pirates
      case 'SPAWN_EXPLORER_SHIP':
        s = 84;
        break;
      case 'LOAD_SHIP_UNIT':
        s = a.unitKind === 'settler' ? 82 : 76;
        break;
      case 'UNLOAD_SETTLER':
        s = 96;
        break;
      case 'CAPTURE_PIRATE_LAIR':
        s = 97;
        break;
      case 'LOAD_SPICE_OR_FISH':
        s = 86;
        break;
      case 'DELIVER_CARGO':
        s = 99;
        break;
      case 'BUY_RESOURCE_WITH_GOLD':
        s = a.resource === neededRes ? 66 : 15;
        break;
      case 'MOVE_EXPLORER_SHIP': {
        const dest = state.board.edges[a.toEdgeId];
        const ship = state.expansions.explorerShips[a.shipId];
        if (!ship || a.spendWoolForBoost) {
          s = -15;
          break;
        }
        const hasDeliverable = ship.cargo.some((c) => c.kind === 'spice' || c.kind === 'fish');
        const touchesFog = dest.hexIds.some((hId) => state.board.hexes[hId]?.terrain === 'fog');
        const touchesLair = dest.hexIds.some(
          (hId) => state.board.hexes[hId]?.terrain === 'pirate_lair' && !state.board.hexes[hId]?.pirateLairCapturedBy
        );
        const touchesSpice = dest.hexIds.some(
          (hId) => state.board.hexes[hId]?.terrain === 'spice_hex' && (state.board.hexes[hId]?.spiceSacksRemaining ?? 0) > 0
        );
        const touchesHome = [dest.v1, dest.v2].some((vId) => state.board.vertices[vId]?.building?.ownerId === bot.id);

        if (hasDeliverable && touchesHome) s = 88;
        else if (touchesLair && ship.cargo.some((c) => c.kind === 'crew')) s = 86;
        else if (touchesSpice && ship.cargo.length < 2) s = 82;
        else if (touchesFog) s = 78;
        else if (ship.movesRemaining >= 3) s = 18; // Explore outward without looping forever
        else s = -10;
        break;
      }
      // Historical: Cheops & Great Wall
      case 'CONTRIBUTE_PYRAMID':
        s = bot.resources[a.resource] >= 2 || bot.pyramidContributions < 3 ? 65 : 28;
        break;
      case 'REINFORCE_GREAT_WALL': {
        const weak = state.expansions.wallSections[a.sectionIndex] < 2;
        s = weak ? 72 : 42;
        break;
      }
      // New Energies
      case 'BUILD_POWER_PLANT': {
        if (a.kind === 'renewable') {
          s = pollutionHigh ? 98 : 88;
        } else {
          s = pollutionHigh ? -15 : 70;
        }
        break;
      }
      case 'PASS_SPECIAL_BUILDING':
      case 'END_TURN':
        s = 0; // Baseline: only do actions strictly better than ending turn!
        break;
      default:
        s = 10;
    }

    // Add difficulty-scaled deterministic jitter (never push bad negative actions above END_TURN)
    if (s > 0 && a.type !== 'END_TURN' && a.type !== 'PASS_SPECIAL_BUILDING') {
      s += (((noiseSeed + idx * 19) % 11) / 11) * noiseMag;
    }
    scores.set(a, s);
  }

  // Allow active expansion modules to adjust bot scores
  for (const mod of getActiveExpansionModules(state.config)) {
    if (mod.scoreBotActions) {
      for (const scored of mod.scoreBotActions(state, botId, diff, legal)) {
        scores.set(scored.action, (scores.get(scored.action) ?? 0) + scored.score);
      }
    }
  }

  let bestAction = legal[0];
  let bestScore = -Infinity;
  for (const [act, sc] of scores.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      bestAction = act;
    }
  }

  // Ensure bots don't get stuck in infinite ship movement if movesRemaining is somehow preserved
  const speech =
    bestAction.type === 'BUILD_CITY'
      ? 'Expanding to a City!'
      : bestAction.type === 'UPGRADE_IMPROVEMENT'
        ? `Investing in ${bestAction.track}!`
        : bestAction.type === 'CAPTURE_PIRATE_LAIR'
          ? 'Pirate Lair captured!'
          : bestAction.type === 'BUILD_POWER_PLANT'
            ? bestAction.kind === 'renewable'
              ? 'Going green with Renewables!'
              : 'Firing up a Fossil Plant!'
            : undefined;

  void BUILD_COSTS;
  void isLandTerrain;
  return { action: bestAction, speech };
}
