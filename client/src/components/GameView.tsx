import React, { useMemo, useState } from 'react';
import {
  ALL_COMMODITIES,
  ALL_RESOURCES,
  PLAYER_COLOR_PALETTE,
  PRIMARY_MODES,
  isCitiesAndKnights,
  isSeafarers,
  hasAddon,
  isLandTerrain,
  type ChatMessage,
  type GameAction,
  type PlayerGameView,
  type ResourceType,
  type TradeableGood,
} from '@catan/shared';
import { BoardCanvas, type BoardInteractionMode } from '../canvas/BoardCanvas';
import { ActionNotifications, type NotificationPacing } from './ActionNotifications';
import { sfx } from '../audio/sfx';

interface GameViewProps {
  view: PlayerGameView;
  legalActions: GameAction[];
  onAction: (action: GameAction) => void;
  onExit: () => void;
  isOnline: boolean;
  isHost: boolean;
  roomCode?: string;
  timerSeconds?: number | null;
  chatMessages: ChatMessage[];
  onSendChat: (text: string, isEmote?: boolean) => void;
  onReplaceWithBot?: (seatIndex: number) => void;
}

type BuildTool =
  | null
  | 'road'
  | 'ship'
  | 'settlement'
  | 'city'
  | 'knight'
  | 'activate_knight'
  | 'upgrade_knight'
  | 'city_wall'
  | 'harbor_settlement'
  | 'spawn_explorer_ship'
  | 'fossil_plant'
  | 'renewable_plant';

const RESOURCE_META: Record<ResourceType, { label: string; img: string; accent: string }> = {
  wood: { label: 'Wood', img: '/assets/cards/wood.png', accent: 'border-emerald-600/70' },
  brick: { label: 'Brick', img: '/assets/cards/brick.png', accent: 'border-orange-600/70' },
  wool: { label: 'Wool', img: '/assets/cards/wool.png', accent: 'border-lime-500/70' },
  grain: { label: 'Grain', img: '/assets/cards/grain.png', accent: 'border-amber-400/70' },
  ore: { label: 'Ore', img: '/assets/cards/ore.png', accent: 'border-slate-400/70' },
};

const COMMODITY_META = {
  cloth: { label: 'Cloth', img: '/assets/cards/cloth.png' },
  coin: { label: 'Coin', img: '/assets/cards/coin.png' },
  paper: { label: 'Paper', img: '/assets/cards/paper.png' },
} as const;

export const GameView: React.FC<GameViewProps> = ({
  view,
  legalActions,
  onAction,
  onExit,
  isOnline,
  isHost,
  roomCode,
  timerSeconds,
  chatMessages,
  onSendChat,
  onReplaceWithBot,
}) => {
  const [buildTool, setBuildTool] = useState<BuildTool>(null);
  const [showTrade, setShowTrade] = useState(false);
  const [showLog, setShowLog] = useState(true);
  const [showRules, setShowRules] = useState(false);
  const [muted, setMuted] = useState(sfx.muted);
  const [notifPacing, setNotifPacing] = useState<NotificationPacing>('normal');
  const [crtEnabled, setCrtEnabled] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [movePirateChoice, setMovePirateChoice] = useState(false);

  // Domestic Trade Builder state
  const [tradeOfferRes, setTradeOfferRes] = useState<ResourceType>('wood');
  const [tradeReqRes, setTradeReqRes] = useState<ResourceType>('brick');

  const me = view.players.find((p) => p.id === view.viewerId) ?? view.players[0];
  const activePlayer =
    view.phase === 'special_building' && view.specialBuildingPlayerIndex !== null
      ? view.players[view.specialBuildingPlayerIndex]
      : view.players[view.activePlayerIndex];
  const isMyTurn = activePlayer?.id === me.id;

  const isCK = isCitiesAndKnights(view.config);
  const isSF = isSeafarers(view.config);
  const isEP = view.config.mode === 'explorers_and_pirates';
  const isCheops = view.config.mode === 'historical_cheops';
  const isWall = view.config.mode === 'historical_great_wall';
  const isNE = view.config.mode === 'new_energies';
  const isFish = hasAddon(view.config, 'fishermen');
  const isOil = hasAddon(view.config, 'oil_springs');
  const isFrenemies = hasAddon(view.config, 'frenemies');

  const dispatch = (action: GameAction) => {
    if (action.type === 'ROLL_DICE') sfx.playDiceRattle();
    else if (action.type.startsWith('BUILD_') || action.type.startsWith('PLACE_')) sfx.playWoodClack();
    else if (action.type.includes('TRADE')) sfx.playTradeChime();
    else if (action.type.includes('CARD')) sfx.playCardFlick();
    setBuildTool(null);
    onAction(action);
  };

  // Compute interactive board mode based on phase or selected buildTool
  const boardInteraction = useMemo<BoardInteractionMode>(() => {
    if (view.phase === 'game_over') return { kind: 'none' };

    if ((view.phase === 'setup_forward' || view.phase === 'setup_reverse') && isMyTurn) {
      if (view.setupStep === 'settlement') {
        const ids = new Set(
          legalActions.filter((a) => a.type === 'PLACE_INITIAL_SETTLEMENT').map((a) => a.vertexId)
        );
        return {
          kind: 'vertex',
          legalIds: ids,
          label: `Place your initial ${view.phase === 'setup_reverse' && isCK ? 'City' : 'Settlement'}`,
          onSelect: (vertexId) => dispatch({ type: 'PLACE_INITIAL_SETTLEMENT', playerId: me.id, vertexId }),
        };
      }
      const ids = new Set(
        legalActions.filter((a) => a.type === 'PLACE_INITIAL_ROAD').map((a) => a.edgeId)
      );
      return {
        kind: 'edge',
        legalIds: ids,
        label: 'Place your initial Road (or Ship)',
        onSelect: (edgeId) => dispatch({ type: 'PLACE_INITIAL_ROAD', playerId: me.id, edgeId }),
      };
    }

    if (view.phase === 'move_robber' && isMyTurn) {
      const ids = new Set(
        legalActions
          .filter((a): a is Extract<GameAction, { type: 'MOVE_ROBBER' }> =>
            a.type === 'MOVE_ROBBER' && Boolean(a.movePirate) === (isSF && movePirateChoice)
          )
          .map((a) => a.hexId)
      );
      return {
        kind: 'hex',
        legalIds: ids,
        label: isSF && movePirateChoice ? 'Click a sea hex to move The Pirate' : 'Click a land hex to move The Robber',
        onSelect: (hexId) =>
          dispatch({ type: 'MOVE_ROBBER', playerId: me.id, hexId, movePirate: isSF && movePirateChoice }),
      };
    }

    if (view.phase === 'barbarian_downgrade' && view.expansions.pendingDowngradePlayerIds.includes(me.id)) {
      const ids = new Set(
        legalActions.filter((a) => a.type === 'DOWNGRADE_CITY').map((a) => a.vertexId)
      );
      return {
        kind: 'vertex',
        legalIds: ids,
        label: 'Barbarian Raid! Select a City to downgrade',
        onSelect: (vertexId) => dispatch({ type: 'DOWNGRADE_CITY', playerId: me.id, vertexId }),
      };
    }

    if (view.freeRoadsRemaining > 0 && isMyTurn) {
      const ids = new Set(legalActions.filter((a) => a.type === 'BUILD_ROAD').map((a) => a.edgeId));
      return {
        kind: 'edge',
        legalIds: ids,
        label: `Place Free Road (${view.freeRoadsRemaining} remaining)`,
        onSelect: (edgeId) => dispatch({ type: 'BUILD_ROAD', playerId: me.id, edgeId }),
      };
    }

    if (buildTool === 'road') {
      const ids = new Set(legalActions.filter((a) => a.type === 'BUILD_ROAD').map((a) => a.edgeId));
      return { kind: 'edge', legalIds: ids, label: 'Select edge for Road', onSelect: (edgeId) => dispatch({ type: 'BUILD_ROAD', playerId: me.id, edgeId }) };
    }
    if (buildTool === 'ship') {
      const ids = new Set(legalActions.filter((a) => a.type === 'BUILD_SHIP').map((a) => a.edgeId));
      return { kind: 'edge', legalIds: ids, label: 'Select sea edge for Ship', onSelect: (edgeId) => dispatch({ type: 'BUILD_SHIP', playerId: me.id, edgeId }) };
    }
    if (buildTool === 'settlement') {
      const ids = new Set(legalActions.filter((a) => a.type === 'BUILD_SETTLEMENT').map((a) => a.vertexId));
      return { kind: 'vertex', legalIds: ids, label: 'Select vertex for Settlement', onSelect: (vertexId) => dispatch({ type: 'BUILD_SETTLEMENT', playerId: me.id, vertexId }) };
    }
    if (buildTool === 'city') {
      const ids = new Set(legalActions.filter((a) => a.type === 'BUILD_CITY').map((a) => a.vertexId));
      return { kind: 'vertex', legalIds: ids, label: 'Select Settlement to upgrade to City', onSelect: (vertexId) => dispatch({ type: 'BUILD_CITY', playerId: me.id, vertexId }) };
    }
    if (buildTool === 'knight') {
      const ids = new Set(legalActions.filter((a) => a.type === 'BUILD_KNIGHT').map((a) => a.vertexId));
      return { kind: 'vertex', legalIds: ids, label: 'Select vertex for Basic Knight', onSelect: (vertexId) => dispatch({ type: 'BUILD_KNIGHT', playerId: me.id, vertexId }) };
    }
    if (buildTool === 'activate_knight') {
      const ids = new Set(legalActions.filter((a) => a.type === 'ACTIVATE_KNIGHT').map((a) => a.vertexId));
      return { kind: 'vertex', legalIds: ids, label: 'Select Knight to Activate (1 Grain)', onSelect: (vertexId) => dispatch({ type: 'ACTIVATE_KNIGHT', playerId: me.id, vertexId }) };
    }
    if (buildTool === 'upgrade_knight') {
      const ids = new Set(legalActions.filter((a) => a.type === 'UPGRADE_KNIGHT').map((a) => a.vertexId));
      return { kind: 'vertex', legalIds: ids, label: 'Select Knight to Upgrade', onSelect: (vertexId) => dispatch({ type: 'UPGRADE_KNIGHT', playerId: me.id, vertexId }) };
    }
    if (buildTool === 'city_wall') {
      const ids = new Set(legalActions.filter((a) => a.type === 'BUILD_CITY_WALL').map((a) => a.vertexId));
      return { kind: 'vertex', legalIds: ids, label: 'Select City for City Wall', onSelect: (vertexId) => dispatch({ type: 'BUILD_CITY_WALL', playerId: me.id, vertexId }) };
    }
    if (buildTool === 'harbor_settlement') {
      const ids = new Set(legalActions.filter((a) => a.type === 'BUILD_HARBOR_SETTLEMENT').map((a) => a.vertexId));
      return { kind: 'vertex', legalIds: ids, label: 'Select Coastal Settlement for Harbor', onSelect: (vertexId) => dispatch({ type: 'BUILD_HARBOR_SETTLEMENT', playerId: me.id, vertexId }) };
    }
    if (buildTool === 'spawn_explorer_ship') {
      const ids = new Set(legalActions.filter((a) => a.type === 'SPAWN_EXPLORER_SHIP').map((a) => a.edgeId));
      return { kind: 'edge', legalIds: ids, label: 'Select Sea Edge to launch Explorer Ship', onSelect: (edgeId) => dispatch({ type: 'SPAWN_EXPLORER_SHIP', playerId: me.id, edgeId }) };
    }
    if (buildTool === 'fossil_plant' || buildTool === 'renewable_plant') {
      const kind = buildTool === 'fossil_plant' ? 'fossil' : 'renewable';
      const ids = new Set(
        legalActions
          .filter((a): a is Extract<GameAction, { type: 'BUILD_POWER_PLANT' }> =>
            a.type === 'BUILD_POWER_PLANT' && a.kind === kind
          )
          .map((a) => a.vertexId)
      );
      return {
        kind: 'vertex',
        legalIds: ids,
        label: `Select building for ${kind === 'fossil' ? 'Fossil' : 'Renewable'} Power Plant`,
        onSelect: (vertexId) => dispatch({ type: 'BUILD_POWER_PLANT', playerId: me.id, vertexId, kind }),
      };
    }

    return { kind: 'none' };
  }, [view, legalActions, isMyTurn, buildTool, me.id, isCK, isSF, movePirateChoice]);

  const hasLegal = (type: GameAction['type']) => legalActions.some((a) => a.type === type);
  const maritimeActions = legalActions.filter((a) => a.type === 'MARITIME_TRADE');

  // Pending domestic trade offers directed at me
  const incomingTrades = view.activeTrades.filter(
    (t) => t.fromPlayerId !== me.id && t.responses[me.id] === 'pending'
  );

  void isLandTerrain;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#16101b] text-[#f7eed6] overflow-hidden relative">
      {crtEnabled && <div className="crt-scanlines fixed inset-0 z-50" />}
      <ActionNotifications notifications={view.notifications ?? []} pacing={notifPacing} isCK={isCK} />
      {/* TOP BAR: Player Dashboard + Match Controls */}
      <header className="shrink-0 bg-[#2a1f36] border-b-[3px] border-[#16101b] px-3 py-2 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={onExit}
            className="pixel-btn px-3 py-1 bg-[#3b2c4d] hover:bg-[#4d3a63] text-[16px] text-[#ffe060] whitespace-nowrap cursor-pointer"
          >
            ← Lobby
          </button>
          <div className="leading-snug hidden sm:block whitespace-nowrap">
            <div className="text-[18px] text-[#ffe060] pixel-shadow">{PRIMARY_MODES[view.config.mode].shortName}</div>
            <div className="text-[14px] text-[#f7eed6]/80 tracking-[0.06em]">
              Turn {view.turnNumber} • Target {view.config.vpTarget} VP {roomCode ? `• Room ${roomCode}` : ''}
            </div>
          </div>
        </div>

        {/* Opponent & Self Roster Pills */}
        <div className="flex items-center gap-2 shrink-0">
          {view.players.map((p) => {
            const pal = PLAYER_COLOR_PALETTE[p.color];
            const isActive = activePlayer?.id === p.id;
            return (
              <div
                key={p.id}
                className={`shrink-0 flex items-center gap-2.5 px-3 py-1.5 rounded-lg border-2 transition ${
                  isActive
                    ? 'bg-[#46315c] border-[#ffe060] shadow-md'
                    : 'bg-[#1b1424]/95 border-[#16101b]'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full shrink-0 border-2 border-[#f7eed6]/80" style={{ backgroundColor: pal.hex }} />
                <div className="leading-tight whitespace-nowrap">
                  <div className="text-[16px] text-[#f7eed6] flex items-center gap-1.5 pixel-shadow">
                    <span className="max-w-[125px] truncate">{p.name}</span>
                    {!p.connected && <span className="text-[14px] text-rose-400">(DC)</span>}
                  </div>
                  <div className="text-[14px] text-[#f7eed6]/80 flex items-center gap-1.5 whitespace-nowrap tracking-[0.06em]">
                    <span className="text-[#ffe060]">{p.id === me.id ? p.totalVp : p.visibleVp} VP</span>
                    <span>•</span>
                    <span>{p.resourceCount + p.commodityCount} cards</span>
                    {view.longestRoadOwnerId === p.id && <span title="Longest Road (+2 VP)">🛣️</span>}
                    {view.largestArmyOwnerId === p.id && <span title="Largest Army (+2 VP)">⚔️</span>}
                    {view.harbormasterOwnerId === p.id && <span title="Harbormaster (+2 VP)">⚓</span>}
                    {view.expansions.championOfEnvironmentId === p.id && <span title="Champion of Environment (+1 VP)">🌿</span>}
                    {view.expansions.pharaohBlessingOwnerId === p.id && <span title="Pharaoh's Blessing (+3 VP)">🔺</span>}
                  </div>
                </div>
                {isOnline && isHost && !p.connected && p.kind === 'human' && onReplaceWithBot && (
                  <button
                    onClick={() => onReplaceWithBot(p.seatIndex)}
                    className="pixel-btn px-2 py-0.5 bg-amber-600 text-[#16101b] text-[14px] whitespace-nowrap cursor-pointer"
                  >
                    → Bot
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {timerSeconds != null && timerSeconds > 0 && (
            <span className="px-2 py-1 rounded bg-amber-950 border border-amber-500/50 text-xs font-mono text-amber-200">
              ⏱ {timerSeconds}s
            </span>
          )}
          <button
            onClick={() =>
              setNotifPacing((p) => (p === 'normal' ? 'fast' : p === 'fast' ? 'important' : 'normal'))
            }
            className="pixel-btn px-2 py-0.5 bg-[#3b2c4d] text-[#f7eed6] text-[18px] cursor-pointer"
            title="Notification Pacing"
          >
            Notif: {notifPacing}
          </button>
          <button
            onClick={() => setCrtEnabled((v) => !v)}
            className={`pixel-btn px-2 py-0.5 text-[18px] cursor-pointer ${crtEnabled ? 'bg-[#4e9442] text-white' : 'bg-[#3b2c4d] text-[#f7eed6]'}`}
            title="Toggle optional CRT scanlines"
          >
            CRT
          </button>
          <button
            onClick={() => {
              sfx.muted = !muted;
              setMuted(sfx.muted);
            }}
            className="pixel-btn px-2 py-0.5 bg-[#3b2c4d] text-[18px] cursor-pointer"
            title="Toggle Audio"
          >
            {muted ? 'MUTE' : 'SFX'}
          </button>
          <button
            onClick={() => setShowRules((v) => !v)}
            className="pixel-btn px-2.5 py-0.5 bg-[#3b2c4d] text-[18px] cursor-pointer"
          >
            Costs
          </button>
          <button
            onClick={() => setShowLog((v) => !v)}
            className="pixel-btn px-2.5 py-0.5 bg-[#3b2c4d] text-[18px] cursor-pointer"
          >
            {showLog ? 'Hide Log' : 'Log'}
          </button>
        </div>
      </header>

      {/* CONTEXT-AWARE EXPANSION TRACKER STRIP (Only renders active modules!) */}
      {(isCK || isEP || isOil || isFish || isFrenemies || isCheops || isWall || isNE) && (
        <div className="shrink-0 bg-[#1c130c] border-b border-amber-900/40 px-3 py-1.5 flex flex-wrap items-center gap-3 text-xs">
          {isCK && (
            <>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-950/60 border border-rose-700/50">
                <span className="font-bold text-rose-200">⛵ Barbarians: {view.expansions.barbarianPosition}/7</span>
              </div>
              <div className="flex items-center gap-1.5">
                {(['trade', 'politics', 'science'] as const).map((track) => {
                  const canUp = legalActions.some((a) => a.type === 'UPGRADE_IMPROVEMENT' && a.track === track);
                  const upAct = legalActions.find((a) => a.type === 'UPGRADE_IMPROVEMENT' && a.track === track);
                  return (
                    <button
                      key={track}
                      disabled={!canUp}
                      onClick={() => upAct && dispatch(upAct)}
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                        canUp
                          ? 'bg-amber-700/70 border-amber-400 text-amber-50 hover:bg-amber-600'
                          : 'bg-[#140e09] border-amber-900/40 text-amber-200/70 opacity-80'
                      }`}
                    >
                      {track.toUpperCase()} Lvl {me.improvements[track]}/5
                    </button>
                  );
                })}
              </div>
              {me.progressCards && me.progressCards.length > 0 && (
                <div className="flex items-center gap-1">
                  {me.progressCards.map((pc) => (
                    <button
                      key={pc.id}
                      disabled={!isMyTurn}
                      onClick={() => dispatch({ type: 'PLAY_PROGRESS_CARD', playerId: me.id, cardId: pc.id })}
                      className="px-2 py-0.5 rounded bg-indigo-900/80 hover:bg-indigo-800 border border-indigo-400/60 text-[11px] font-semibold cursor-pointer"
                    >
                      Play {pc.type.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {isEP && (
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-amber-900/60 border border-amber-500/40 font-bold text-amber-200">
                🪙 Gold: {me.gold}
              </span>
              <span className="text-amber-100/80">
                Missions — Land: {me.missionProgress.landDiscovery} | Lairs: {me.missionProgress.pirateLairs} | Spice: {me.missionProgress.spiceTrade}
              </span>
              {legalActions.find((a) => a.type === 'BUY_RESOURCE_WITH_GOLD') && (
                <button
                  onClick={() => dispatch({ type: 'BUY_RESOURCE_WITH_GOLD', playerId: me.id, resource: 'ore' })}
                  className="px-2 py-0.5 rounded bg-amber-600 text-amber-950 font-bold text-[11px] cursor-pointer"
                >
                  2 Gold → Ore
                </button>
              )}
            </div>
          )}

          {isOil && (
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-stone-800 border border-amber-600/40 font-bold">
                🛢️ Oil: {me.oilTokens} (Seq: {me.sequesteredOil}) | Disaster: {view.expansions.oilDisasterTrack} (Floods: {view.expansions.floodCount}/4)
              </span>
              {me.oilTokens > 0 && isMyTurn && view.phase === 'main' && (
                <>
                  <button
                    onClick={() => dispatch({ type: 'SEQUESTER_OIL', playerId: me.id })}
                    className="px-2 py-0.5 rounded bg-emerald-700 hover:bg-emerald-600 text-[11px] font-bold cursor-pointer"
                  >
                    Sequester
                  </button>
                  <button
                    onClick={() => dispatch({ type: 'BURN_OIL_FOR_RESOURCES', playerId: me.id, resources: ['ore', 'grain'] })}
                    className="px-2 py-0.5 rounded bg-orange-700 hover:bg-orange-600 text-[11px] font-bold cursor-pointer"
                  >
                    Burn → Ore+Grain
                  </button>
                </>
              )}
            </div>
          )}

          {isFish && (
            <div className="flex items-center gap-2">
              <span className="font-bold text-sky-300">
                🐟 Fish: {(me.fishTokens ?? []).reduce((s, t) => s + t.value, 0)} {me.hasOldBoot ? '🥾(Boot!)' : ''}
              </span>
              {legalActions
                .filter((a) => a.type === 'SPEND_FISH')
                .slice(0, 3)
                .map((act, idx) => (
                  <button
                    key={idx}
                    onClick={() => dispatch(act)}
                    className="px-2 py-0.5 rounded bg-sky-800 hover:bg-sky-700 text-[11px] font-semibold cursor-pointer"
                  >
                    Spend {act.type === 'SPEND_FISH' ? act.cost : ''} Fish
                  </button>
                ))}
            </div>
          )}

          {isFrenemies && (
            <span className="text-amber-200/90">
              🤝 Frenemies Favors: {me.favorTokens.length} (+{me.frenemiesVp} VP)
            </span>
          )}

          {isCheops && (
            <div className="flex items-center gap-2">
              <span className="font-bold text-amber-300">
                🔺 Great Pyramid: {view.expansions.pyramidBlocksBuilt}/{view.expansions.pyramidTotalBlocks} (Yours: {me.pyramidContributions})
              </span>
              {legalActions.find((a) => a.type === 'CONTRIBUTE_PYRAMID') && (
                <button
                  onClick={() => dispatch(legalActions.find((a) => a.type === 'CONTRIBUTE_PYRAMID')!)}
                  className="px-2 py-0.5 rounded bg-amber-600 text-amber-950 font-bold text-[11px] cursor-pointer"
                >
                  + Build Block
                </button>
              )}
            </div>
          )}

          {isWall && (
            <div className="flex items-center gap-2">
              <span className="font-bold text-stone-200">
                🧱 Great Wall: [{view.expansions.wallSections.join(' / ')}] • Raiders: {view.expansions.steppeRaiderTrack}/6
              </span>
              {legalActions.find((a) => a.type === 'REINFORCE_GREAT_WALL') && (
                <button
                  onClick={() => dispatch(legalActions.find((a) => a.type === 'REINFORCE_GREAT_WALL')!)}
                  className="px-2 py-0.5 rounded bg-stone-600 hover:bg-stone-500 text-[11px] font-bold cursor-pointer"
                >
                  + Reinforce Wall
                </button>
              )}
            </div>
          )}

          {isNE && (
            <div className="flex items-center gap-2">
              <span className="font-bold text-emerald-300">
                ⚡ Pollution: {view.expansions.globalPollution}% • Your Plants: 🏭{me.fossilPlantsBuilt} / 🌿{me.renewablePlantsBuilt}
              </span>
              <div className="w-24 h-2 bg-stone-800 rounded-full overflow-hidden">
                <div
                  className={`h-full ${view.expansions.globalPollution >= 70 ? 'bg-rose-500' : 'bg-amber-400'}`}
                  style={{ width: `${view.expansions.globalPollution}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* MAIN WORKSPACE: Board Canvas + Collapsible Log/Chat Sidebar */}
      <div className="flex-1 min-h-0 flex gap-2 p-2">
        <div className="flex-1 min-w-0 relative">
          <BoardCanvas
            view={view}
            interaction={boardInteraction}
            onCancelInteraction={() => setBuildTool(null)}
          />

          {/* Robber vs Pirate Toggle (Seafarers) */}
          {view.phase === 'move_robber' && isMyTurn && isSF && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2 bg-[#1c130c]/95 border border-amber-500/50 rounded-xl p-1.5 shadow-xl">
              <button
                onClick={() => setMovePirateChoice(false)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${!movePirateChoice ? 'bg-amber-600 text-amber-950' : 'text-amber-200'}`}
              >
                Move Robber (Land)
              </button>
              <button
                onClick={() => setMovePirateChoice(true)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${movePirateChoice ? 'bg-amber-600 text-amber-950' : 'text-amber-200'}`}
              >
                Move Pirate (Sea)
              </button>
            </div>
          )}

          {/* Building Costs Overlay */}
          {showRules && (
            <div className="absolute top-12 right-3 z-20 w-64 bg-[#1f150d]/95 border border-amber-600/50 rounded-xl p-3 text-xs shadow-2xl space-y-1.5">
              <div className="font-bold text-amber-300 flex justify-between">
                <span>Building Costs</span>
                <button onClick={() => setShowRules(false)} className="cursor-pointer">✕</button>
              </div>
              <div>Road: 1 Wood, 1 Brick</div>
              {isSF && <div>Ship: 1 Wood, 1 Wool</div>}
              <div>Settlement: 1 Wood, 1 Brick, 1 Wool, 1 Grain</div>
              {!isEP && <div>City: 2 Grain, 3 Ore</div>}
              {!isCK && !isEP && <div>Dev Card: 1 Wool, 1 Grain, 1 Ore</div>}
              {isCK && (
                <>
                  <div>Basic Knight: 1 Wool, 1 Ore</div>
                  <div>Activate Knight: 1 Grain</div>
                  <div>City Wall: 2 Brick</div>
                </>
              )}
              {isNE && (
                <>
                  <div>Fossil Plant: 1 Wood, 1 Brick, 1 Ore</div>
                  <div>Renewable Plant: 2 Ore, 2 Grain, 1 Wool</div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Collapsible Game Log + Room Chat */}
        {showLog && (
          <aside className="w-80 shrink-0 pixel-panel bg-[#22192d] flex flex-col overflow-hidden">
            <div className="px-3.5 py-2 border-b-2 border-[#16101b] text-[18px] text-[#ffe060] uppercase tracking-[0.08em] pixel-shadow">
              Game Log & Chat
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-[16px] leading-relaxed">
              {view.log.slice(-40).map((entry) => (
                <div key={entry.id} className="text-[#f7eed6]/90">
                  <span className="text-[#ffe060]/80 mr-1.5">[T{entry.turn}]</span>
                  {entry.text}
                </div>
              ))}
              {chatMessages.map((m) => (
                <div key={m.id} className="bg-[#2e223d] border-2 border-[#16101b] px-2.5 py-1.5">
                  <span className="text-[#ffe060]">{m.senderName}: </span>
                  <span className="text-[#f7eed6]">{m.text}</span>
                </div>
              ))}
            </div>
            <div className="p-2.5 border-t-2 border-[#16101b] space-y-2">
              <div className="flex gap-1.5">
                {['👍', '🎲', '🤝', '🔥', '😂'].map((em) => (
                  <button
                    key={em}
                    onClick={() => onSendChat(em, true)}
                    className="pixel-btn flex-1 py-0.5 bg-[#16101b] hover:bg-[#3b2c4d] text-[16px] cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatInput.trim()) return;
                  onSendChat(chatInput.trim(), false);
                  setChatInput('');
                }}
                className="flex gap-1.5"
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Chat..."
                  className="flex-1 px-2.5 py-1 bg-[#16101b] border-2 border-[#46355a] text-[16px] text-[#f7eed6]"
                />
                <button className="pixel-btn px-3 py-1 bg-[#f4c02a] hover:bg-[#ffe060] text-[#16101b] text-[16px] cursor-pointer">
                  Send
                </button>
              </form>
            </div>
          </aside>
        )}
      </div>

      {/* BOTTOM HUD: Hand Tray + Dice + Context Action Bar */}
      <footer className="shrink-0 bg-[#21160e] border-t border-amber-800/40 px-3 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* Hand Cards (Balatro-style floating 71x95 pixel cards) */}
        <div className="flex items-center gap-2">
          {ALL_RESOURCES.map((r, i) => {
            const count = me.resources?.[r] ?? 0;
            const meta = RESOURCE_META[r];
            return (
              <div
                key={r}
                style={{ animationDelay: `${i * 180}ms` }}
                className="balatro-card relative w-[52px] h-[70px] bg-[#16101b] select-none cursor-pointer"
                title={`${meta.label}: ${count}`}
              >
                <img src={meta.img} alt={meta.label} className="pixel-art w-full h-full object-contain" />
                <div className="absolute -top-2 -right-2 min-w-[22px] px-1 bg-[#16101b] border-2 border-[#f7eed6] text-center text-[18px] leading-none text-[#ffe060] pixel-shadow">
                  {count}
                </div>
              </div>
            );
          })}
          {isCK &&
            ALL_COMMODITIES.map((c, i) => {
              const count = me.commodities?.[c] ?? 0;
              const meta = COMMODITY_META[c];
              return (
                <div
                  key={c}
                  style={{ animationDelay: `${(i + 5) * 180}ms` }}
                  className="balatro-card relative w-[46px] h-[62px] bg-[#16101b] select-none"
                  title={`${meta.label}: ${count}`}
                >
                  <img src={meta.img} alt={meta.label} className="pixel-art w-full h-full object-contain" />
                  <span className="absolute -top-2 -right-2 min-w-[20px] px-1 bg-[#16101b] border-2 border-[#ffe060] text-center text-[18px] leading-none text-[#ffe060]">
                    {count}
                  </span>
                </div>
              );
            })}
        </div>

        {/* Pixel Dice Tray */}
        <div className="flex items-center gap-2">
          {view.lastRoll && (
            <div className="pixel-panel flex items-center gap-2 bg-[#16101b] px-2.5 py-1">
              <img src={`/assets/pieces/dice_${view.lastRoll.die1}.png`} alt={`Die ${view.lastRoll.die1}`} className="pixel-art w-8 h-8" />
              <img
                src={`/assets/pieces/${isCK ? 'dice_red_' : 'dice_'}${view.lastRoll.die2}.png`}
                alt={`Die ${view.lastRoll.die2}`}
                className="pixel-art w-8 h-8"
              />
              {view.lastRoll.eventDie && (
                <span className="px-2 py-0.5 bg-[#3b2c4d] text-[18px] uppercase text-[#ffe060]">
                  {view.lastRoll.eventDie}
                </span>
              )}
              <span className="text-[18px] text-[#ffe060] pixel-shadow">= {view.lastRoll.sum}</span>
            </div>
          )}

          {view.phase === 'pre_roll' && isMyTurn && (
            <button
              onClick={() => dispatch({ type: 'ROLL_DICE', playerId: me.id })}
              className="pixel-btn px-5 py-1.5 bg-[#f4c02a] hover:bg-[#ffe060] text-[#16101b] text-[18px] cursor-pointer"
            >
              ROLL DICE
            </button>
          )}
        </div>

        {/* Primary Build & Turn Action Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {hasLegal('BUILD_ROAD') && (
            <button
              onClick={() => setBuildTool(buildTool === 'road' ? null : 'road')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${buildTool === 'road' ? 'bg-amber-500 text-amber-950' : 'bg-amber-900/70 hover:bg-amber-800'}`}
            >
              Road
            </button>
          )}
          {hasLegal('BUILD_SHIP') && (
            <button
              onClick={() => setBuildTool(buildTool === 'ship' ? null : 'ship')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${buildTool === 'ship' ? 'bg-amber-500 text-amber-950' : 'bg-sky-900/70 hover:bg-sky-800'}`}
            >
              Ship
            </button>
          )}
          {hasLegal('BUILD_SETTLEMENT') && (
            <button
              onClick={() => setBuildTool(buildTool === 'settlement' ? null : 'settlement')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${buildTool === 'settlement' ? 'bg-amber-500 text-amber-950' : 'bg-amber-900/70 hover:bg-amber-800'}`}
            >
              Settlement
            </button>
          )}
          {hasLegal('BUILD_CITY') && (
            <button
              onClick={() => setBuildTool(buildTool === 'city' ? null : 'city')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${buildTool === 'city' ? 'bg-amber-500 text-amber-950' : 'bg-amber-900/70 hover:bg-amber-800'}`}
            >
              City
            </button>
          )}
          {hasLegal('BUY_DEV_CARD') && (
            <button
              onClick={() => dispatch({ type: 'BUY_DEV_CARD', playerId: me.id })}
              className="px-2.5 py-1.5 rounded-lg bg-purple-900/70 hover:bg-purple-800 text-xs font-bold cursor-pointer"
            >
              Buy Dev Card
            </button>
          )}
          {hasLegal('PLAY_DEV_KNIGHT') && (
            <button
              onClick={() => dispatch({ type: 'PLAY_DEV_KNIGHT', playerId: me.id })}
              className="px-2.5 py-1.5 rounded-lg bg-rose-900/80 hover:bg-rose-800 text-xs font-bold cursor-pointer"
            >
              Play Knight
            </button>
          )}
          {hasLegal('BUILD_KNIGHT') && (
            <button
              onClick={() => setBuildTool(buildTool === 'knight' ? null : 'knight')}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-900/80 hover:bg-indigo-800 text-xs font-bold cursor-pointer"
            >
              + Knight
            </button>
          )}
          {hasLegal('ACTIVATE_KNIGHT') && (
            <button
              onClick={() => setBuildTool(buildTool === 'activate_knight' ? null : 'activate_knight')}
              className="px-2.5 py-1.5 rounded-lg bg-yellow-700/80 hover:bg-yellow-600 text-xs font-bold cursor-pointer"
            >
              Activate Knight
            </button>
          )}
          {hasLegal('BUILD_CITY_WALL') && (
            <button
              onClick={() => setBuildTool(buildTool === 'city_wall' ? null : 'city_wall')}
              className="px-2.5 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-xs font-bold cursor-pointer"
            >
              City Wall
            </button>
          )}
          {hasLegal('BUILD_HARBOR_SETTLEMENT') && (
            <button
              onClick={() => setBuildTool(buildTool === 'harbor_settlement' ? null : 'harbor_settlement')}
              className="px-2.5 py-1.5 rounded-lg bg-sky-800 hover:bg-sky-700 text-xs font-bold cursor-pointer"
            >
              Harbor
            </button>
          )}
          {hasLegal('SPAWN_EXPLORER_SHIP') && (
            <button
              onClick={() => setBuildTool(buildTool === 'spawn_explorer_ship' ? null : 'spawn_explorer_ship')}
              className="px-2.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 text-xs font-bold cursor-pointer"
            >
              Launch Ship
            </button>
          )}
          {legalActions.some((a) => a.type === 'BUILD_POWER_PLANT' && a.kind === 'fossil') && (
            <button
              onClick={() => setBuildTool(buildTool === 'fossil_plant' ? null : 'fossil_plant')}
              className="px-2.5 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-xs font-bold cursor-pointer"
            >
              🏭 Fossil Plant
            </button>
          )}
          {legalActions.some((a) => a.type === 'BUILD_POWER_PLANT' && a.kind === 'renewable') && (
            <button
              onClick={() => setBuildTool(buildTool === 'renewable_plant' ? null : 'renewable_plant')}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-bold cursor-pointer"
            >
              🌿 Renewable Plant
            </button>
          )}

          {view.phase === 'main' && isMyTurn && (
            <button
              onClick={() => setShowTrade(true)}
              className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-600 text-xs font-bold cursor-pointer"
            >
              Trade
            </button>
          )}

          {hasLegal('PASS_SPECIAL_BUILDING') && (
            <button
              onClick={() => dispatch({ type: 'PASS_SPECIAL_BUILDING', playerId: me.id })}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer"
            >
              Done / Pass
            </button>
          )}

          {hasLegal('END_TURN') && (
            <button
              onClick={() => dispatch({ type: 'END_TURN', playerId: me.id })}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer"
            >
              End Turn →
            </button>
          )}
        </div>
      </footer>

      {/* INCOMING INTERACTIVE PIXEL TRADE OFFER POP-UP */}
      {incomingTrades.length > 0 && (
        <div className="pixel-pop-in pixel-panel fixed bottom-24 left-1/2 -translate-x-1/2 z-40 bg-[#2a1f36] p-4 flex flex-wrap items-center gap-4">
          <div className="text-[18px]">
            <div className="text-[#ffe060] pixel-shadow">
              TRADE OFFER: {view.players.find((p) => p.id === incomingTrades[0].fromPlayerId)?.name}
            </div>
            <div className="flex items-center gap-2 mt-1">
              <span>Offers:</span>
              {Object.entries(incomingTrades[0].offering).map(([g, amt]) => (
                <span key={g} className="inline-flex items-center gap-1 bg-[#16101b] px-1.5 py-0.5">
                  <img src={`/assets/cards/${g}.png`} alt={g} className="pixel-art w-5 h-7" />
                  <span>{amt}</span>
                </span>
              ))}
              <span>⇄ Wants:</span>
              {Object.entries(incomingTrades[0].requesting).map(([g, amt]) => (
                <span key={g} className="inline-flex items-center gap-1 bg-[#16101b] px-1.5 py-0.5">
                  <img src={`/assets/cards/${g}.png`} alt={g} className="pixel-art w-5 h-7" />
                  <span>{amt}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => dispatch({ type: 'RESPOND_TRADE', playerId: me.id, tradeId: incomingTrades[0].id, accept: true })}
              className="pixel-btn px-3 py-1 bg-[#4e9442] text-white text-[18px] cursor-pointer"
            >
              ACCEPT
            </button>
            <button
              onClick={() => dispatch({ type: 'RESPOND_TRADE', playerId: me.id, tradeId: incomingTrades[0].id, accept: false })}
              className="pixel-btn px-3 py-1 bg-[#d63644] text-white text-[18px] cursor-pointer"
            >
              DECLINE
            </button>
            <button
              onClick={() => {
                dispatch({ type: 'RESPOND_TRADE', playerId: me.id, tradeId: incomingTrades[0].id, accept: false });
                setShowTrade(true);
              }}
              className="pixel-btn px-3 py-1 bg-[#f4c02a] text-[#16101b] text-[18px] cursor-pointer"
            >
              COUNTER
            </button>
          </div>
        </div>
      )}

      {/* MODAL: DISCARD ON 7 */}
      {view.phase === 'discard' && view.pendingDiscardPlayerIds.includes(me.id) && (
        <div className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#23170e] border border-amber-500/60 rounded-2xl p-5 max-w-sm w-full space-y-3 text-center">
            <h3 className="text-lg font-bold text-amber-200">Rolled 7 — Discard Half Your Hand</h3>
            <p className="text-xs text-amber-100/75">
              Click below to discard the required {Math.floor((me.resourceCount + me.commodityCount) / 2)} cards.
            </p>
            {legalActions[0] && (
              <button
                onClick={() => dispatch(legalActions[0])}
                className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-amber-950 font-bold text-sm cursor-pointer"
              >
                Confirm Discard
              </button>
            )}
          </div>
        </div>
      )}

      {/* MODAL: STEAL VICTIM */}
      {view.phase === 'steal' && isMyTurn && (
        <div className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#23170e] border border-amber-500/60 rounded-2xl p-5 max-w-sm w-full space-y-3">
            <h3 className="text-lg font-bold text-amber-200">Choose a Player to Steal From</h3>
            <div className="space-y-2">
              {view.pendingStealVictimIds.map((vid) => {
                const v = view.players.find((p) => p.id === vid)!;
                return (
                  <button
                    key={vid}
                    onClick={() => dispatch({ type: 'STEAL_CARD', playerId: me.id, victimId: vid })}
                    className="w-full py-2 px-3 rounded-xl bg-amber-900/70 hover:bg-amber-800 text-left text-sm font-bold cursor-pointer"
                  >
                    {v.name} ({v.resourceCount + v.commodityCount} cards)
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GOLD FIELD OR AQUEDUCT PICK */}
      {((view.phase === 'gold_pick' && (view.pendingGoldPicks[me.id] ?? 0) > 0) ||
        (view.phase === 'aqueduct_pick' && view.pendingAqueductPlayerIds.includes(me.id))) && (
        <div className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#23170e] border border-amber-500/60 rounded-2xl p-5 max-w-sm w-full space-y-3">
            <h3 className="text-lg font-bold text-amber-200">
              {view.phase === 'gold_pick' ? 'Gold Field — Pick Free Resource' : 'Aqueduct — Pick Free Resource'}
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {ALL_RESOURCES.map((r) => (
                <button
                  key={r}
                  onClick={() =>
                    view.phase === 'gold_pick'
                      ? dispatch({
                          type: 'PICK_GOLD_RESOURCES',
                          playerId: me.id,
                          resources: Array(view.pendingGoldPicks[me.id]).fill(r),
                        })
                      : dispatch({ type: 'PICK_AQUEDUCT_RESOURCE', playerId: me.id, resource: r })
                  }
                  className="py-2 rounded-lg bg-amber-800 hover:bg-amber-700 text-xs font-bold capitalize cursor-pointer"
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TRADE DRAWER (Maritime + Domestic) */}
      {showTrade && (
        <div className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#23170e] border border-amber-500/60 rounded-2xl p-5 max-w-lg w-full space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold text-amber-200">Trade Post</h3>
              <button onClick={() => setShowTrade(false)} className="text-amber-300 cursor-pointer">✕</button>
            </div>

            {/* Domestic Trade */}
            <div className="bg-[#160f0a] rounded-xl p-3 space-y-2 border border-amber-900/50">
              <div className="text-xs font-bold text-amber-300">Propose Player Trade (1:1)</div>
              <div className="flex items-center gap-2 text-xs">
                <span>Offer 1</span>
                <select value={tradeOfferRes} onChange={(e) => setTradeOfferRes(e.target.value as ResourceType)} className="bg-[#23170e] border border-amber-700/60 rounded px-2 py-1">
                  {ALL_RESOURCES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <span>for 1</span>
                <select value={tradeReqRes} onChange={(e) => setTradeReqRes(e.target.value as ResourceType)} className="bg-[#23170e] border border-amber-700/60 rounded px-2 py-1">
                  {ALL_RESOURCES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <button
                  disabled={(me.resources?.[tradeOfferRes] ?? 0) < 1 || tradeOfferRes === tradeReqRes}
                  onClick={() => {
                    dispatch({
                      type: 'PROPOSE_TRADE',
                      playerId: me.id,
                      toPlayerId: null,
                      offering: { [tradeOfferRes]: 1 },
                      requesting: { [tradeReqRes]: 1 },
                    });
                  }}
                  className="ml-auto px-3 py-1 rounded bg-amber-600 text-amber-950 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Propose
                </button>
              </div>
              {view.activeTrades.filter((t) => t.fromPlayerId === me.id).map((tr) => (
                <div key={tr.id} className="text-[11px] flex items-center justify-between bg-amber-950/50 px-2 py-1 rounded">
                  <span>Open Offer: {JSON.stringify(tr.offering)} → {JSON.stringify(tr.requesting)}</span>
                  <div className="flex gap-1">
                    {Object.entries(tr.responses).map(([pid, st]) =>
                      st === 'accepted' ? (
                        <button
                          key={pid}
                          onClick={() => {
                            dispatch({ type: 'EXECUTE_TRADE', playerId: me.id, tradeId: tr.id, partnerId: pid });
                            setShowTrade(false);
                          }}
                          className="px-2 py-0.5 rounded bg-emerald-600 font-bold cursor-pointer"
                        >
                          Trade w/ {view.players.find((p) => p.id === pid)?.name}
                        </button>
                      ) : null
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Maritime Trade */}
            <div className="bg-[#160f0a] rounded-xl p-3 space-y-2 border border-amber-900/50 max-h-48 overflow-y-auto">
              <div className="text-xs font-bold text-amber-300">Maritime & Harbor Trade</div>
              {maritimeActions.length === 0 ? (
                <div className="text-xs text-amber-200/50">No maritime trades currently affordable.</div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {maritimeActions.slice(0, 12).map((act, idx) =>
                    act.type === 'MARITIME_TRADE' ? (
                      <button
                        key={idx}
                        onClick={() => {
                          dispatch(act);
                          setShowTrade(false);
                        }}
                        className="px-2 py-1.5 rounded bg-amber-900/60 hover:bg-amber-800 text-xs font-semibold cursor-pointer"
                      >
                        {act.giveCount} {act.give as TradeableGood} → 1 {act.receive}
                      </button>
                    ) : null
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VICTORY SUMMARY MODAL */}
      {view.phase === 'game_over' && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#23170e] border-2 border-amber-400 rounded-2xl p-6 max-w-lg w-full space-y-4 shadow-2xl">
            <div className="text-center">
              <div className="text-3xl">🏆</div>
              <h2 className="text-2xl font-extrabold text-amber-200 mt-1">Victory!</h2>
              <p className="text-sm text-amber-100/85 mt-1">{view.winReason}</p>
            </div>

            <div className="space-y-1.5">
              {[...view.players]
                .sort((a, b) => b.totalVp - a.totalVp)
                .map((p, idx) => (
                  <div key={p.id} className="flex items-center justify-between bg-[#160f0a] px-3 py-2 rounded-lg text-xs">
                    <span className="font-bold">
                      #{idx + 1} {p.name}
                    </span>
                    <span className="font-extrabold text-amber-300">{p.totalVp} VP</span>
                  </div>
                ))}
            </div>

            {/* Dice Histogram */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-amber-300/80 mb-1.5">Dice Roll Distribution</div>
              <div className="grid grid-cols-11 gap-1 items-end h-16 bg-[#140e09] p-2 rounded-lg">
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((num) => {
                  const cnt = view.diceHistogram[num] ?? 0;
                  const maxCnt = Math.max(1, ...Object.values(view.diceHistogram));
                  return (
                    <div key={num} className="flex flex-col items-center h-full justify-end">
                      <div
                        className="w-full bg-amber-500/80 rounded-t"
                        style={{ height: `${Math.max(8, (cnt / maxCnt) * 100)}%` }}
                      />
                      <span className="text-[9px] text-amber-200/70 mt-0.5">{num}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              onClick={onExit}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-amber-950 font-extrabold text-sm cursor-pointer"
            >
              Return to Lobby
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
