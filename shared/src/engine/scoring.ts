import type { GameState, PlayerGameView, PublicPlayerView } from '../types/game.js';
import { getActiveExpansionModules } from '../expansions/registry.js';
import { totalCommodities, totalResources } from './helpers.js';

/**
 * Recompute visible and total VP for every player, aggregating core VP + all active ExpansionModules.
 */
export function recomputeAllVictoryPoints(state: GameState): void {
  const modules = getActiveExpansionModules(state.config);

  for (const player of state.players) {
    let visible = 0;
    let hidden = 0;

    // 1. Buildings on board
    for (const v of Object.values(state.board.vertices)) {
      if (v.building?.ownerId !== player.id) continue;
      if (v.building.kind === 'settlement') visible += 1;
      else if (v.building.kind === 'city') visible += 2;
      else if (v.building.kind === 'harbor_settlement') visible += 2;

      if (v.building.metropolis) {
        // C&K Metropolis (+2 VP on top of City = 4 total), Oil Springs Metropolis (+1 VP on top of City = 3 total)
        visible += v.building.metropolis === 'oil' ? 1 : 2;
      }
    }

    // 2. Core Awards
    if (state.longestRoadOwnerId === player.id) visible += 2;
    if (state.largestArmyOwnerId === player.id) visible += 2;

    // 3. Base hidden Victory Point Dev Cards
    for (const card of player.devCards) {
      if (card.type === 'victory_point') hidden += 1;
    }

    // 4. Expansion Module VP hooks
    for (const mod of modules) {
      if (mod.computeVictoryPoints) {
        const delta = mod.computeVictoryPoints(state, player.id);
        visible += delta.visible;
        hidden += delta.hidden;
      }
    }

    player.visibleVp = Math.max(0, visible);
    player.totalVp = Math.max(0, visible + hidden);
  }
}

export function getEffectiveVpTarget(state: GameState, playerId: string): number {
  const player = state.players.find((p) => p.id === playerId);
  const oldBootPenalty = player?.hasOldBoot ? 1 : 0;
  return state.config.vpTarget + oldBootPenalty;
}

export function checkVictory(state: GameState, candidatePlayerId?: string): boolean {
  if (state.phase === 'game_over') return true;
  recomputeAllVictoryPoints(state);

  const checkId = candidatePlayerId ?? state.players[state.activePlayerIndex]?.id;
  if (!checkId) return false;
  const player = state.players.find((p) => p.id === checkId);
  if (!player) return false;

  const target = getEffectiveVpTarget(state, player.id);
  if (player.totalVp >= target) {
    state.winnerId = player.id;
    state.winReason = `${player.name} reached ${player.totalVp} Victory Points (target ${target})!`;
    state.phase = 'game_over';
    return true;
  }
  return false;
}

/**
 * Create a strictly sanitized PlayerGameView for a given viewerId so opponents cannot inspect hidden hands/decks.
 */
export function sanitizeGameState(state: GameState, viewerId: string): PlayerGameView {
  const revealAll = state.phase === 'game_over';

  const publicPlayers: PublicPlayerView[] = state.players.map((p) => {
    const isSelf = p.id === viewerId || revealAll;
    const { resources, commodities, devCards, progressCards, fishTokens, ...rest } = p;
    return {
      ...rest,
      resourceCount: totalResources(resources),
      commodityCount: totalCommodities(p),
      devCardCount: devCards.filter((c) => !c.played).length,
      progressCardCount: progressCards.length,
      fishTokenCount: fishTokens.length,
      ...(isSelf
        ? {
            resources: { ...resources },
            commodities: { ...commodities },
            devCards: devCards.map((c) => ({ ...c })),
            progressCards: progressCards.map((c) => ({ ...c })),
            fishTokens: fishTokens.map((t) => ({ ...t })),
          }
        : {}),
    };
  });

  const { fogPool, ...publicBoard } = state.board;
  const { progressDecks, eventDeck, fishBag, ...publicExpansions } = state.expansions;

  const view: PlayerGameView = {
    id: state.id,
    viewerId,
    config: state.config,
    turnNumber: state.turnNumber,
    phase: state.phase,
    activePlayerIndex: state.activePlayerIndex,
    specialBuildingPlayerIndex: state.specialBuildingPlayerIndex,
    setupStep: state.setupStep,
    setupLastVertexId: state.setupLastVertexId,
    board: {
      ...publicBoard,
      fogPoolRemaining: fogPool.length,
    },
    players: publicPlayers,
    bank: { ...state.bank },
    commodityBank: { ...state.commodityBank },
    devDeckRemaining: state.devDeck.length,
    longestRoadOwnerId: state.longestRoadOwnerId,
    longestRoadLength: state.longestRoadLength,
    largestArmyOwnerId: state.largestArmyOwnerId,
    largestArmySize: state.largestArmySize,
    harbormasterOwnerId: state.harbormasterOwnerId,
    harbormasterPoints: state.harbormasterPoints,
    lastRoll: state.lastRoll ? { ...state.lastRoll } : null,
    diceHistogram: { ...state.diceHistogram },
    pendingDiscardPlayerIds: [...state.pendingDiscardPlayerIds],
    pendingStealVictimIds: [...state.pendingStealVictimIds],
    pendingStealIsPirate: state.pendingStealIsPirate,
    pendingGoldPicks: { ...state.pendingGoldPicks },
    pendingAqueductPlayerIds: [...state.pendingAqueductPlayerIds],
    freeRoadsRemaining: state.freeRoadsRemaining,
    activeTrades: state.activeTrades.map((t) => ({ ...t })),
    expansions: {
      ...publicExpansions,
      progressDeckCounts: {
        trade: progressDecks.trade.length,
        politics: progressDecks.politics.length,
        science: progressDecks.science.length,
      },
      eventDeckRemaining: eventDeck.length,
      fishBagRemaining: fishBag.length,
    },
    winnerId: state.winnerId,
    winReason: state.winReason,
    log: state.log.slice(-80),
    notifications: state.notifications.slice(-25).map((n) => {
      const canSeeSecret = revealAll || !n.secretForPlayerIds || n.secretForPlayerIds.includes(viewerId);
      const { secretForPlayerIds: _sIds, secretDetail, ...pub } = n;
      return {
        ...pub,
        detail: canSeeSecret && secretDetail ? secretDetail : pub.detail,
      };
    }),
  };

  for (const mod of getActiveExpansionModules(state.config)) {
    if (mod.sanitizeView) {
      mod.sanitizeView(state, view, viewerId);
    }
  }

  return view;
}
