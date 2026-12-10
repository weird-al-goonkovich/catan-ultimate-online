import React, { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  createGame,
  tryApplyAction,
  getLegalActions,
  sanitizeGameState,
  pickBotAction,
  evaluateTradeOfferForBot,
  type ChatMessage,
  type ClientToServerEvents,
  type GameAction,
  type GameConfig,
  type GameState,
  type LobbyRoomState,
  type PlayerGameView,
  type SeatConfig,
  type ServerToClientEvents,
} from '@catan/shared';
import { LobbyView } from './components/LobbyView';
import { GameView } from './components/GameView';
import { sfx } from './audio/sfx';

const SOLO_SAVE_KEY = 'catan_ultimate_solo_save_v1';
const RECONNECT_KEY = 'catan_ultimate_reconnect_v1';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export default function App() {
  // Solo mode state
  const [soloState, setSoloState] = useState<GameState | null>(null);
  const [hasLocalSave, setHasLocalSave] = useState(() => Boolean(localStorage.getItem(SOLO_SAVE_KEY)));

  // Online mode state
  const socketRef = useRef<ClientSocket | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<LobbyRoomState | null>(null);
  const [onlinePlayerId, setOnlinePlayerId] = useState<string | null>(null);
  const [onlineView, setOnlineView] = useState<PlayerGameView | null>(null);
  const [timerSeconds, setTimerSeconds] = useState<number | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ensureSocket = (): ClientSocket => {
    if (socketRef.current) return socketRef.current;
    const sock: ClientSocket = io(window.location.origin, {
      transports: ['websocket', 'polling'],
    });
    sock.on('room:state', (room) => setOnlineRoom(room));
    sock.on('game:state', (view) => {
      setOnlineView(view);
      if (view.phase === 'game_over') sfx.playVictoryFanfare();
    });
    sock.on('game:timer', ({ remainingSeconds }) => setTimerSeconds(remainingSeconds));
    sock.on('chat:message', (msg) => setChatMessages((prev) => [...prev.slice(-60), msg]));
    sock.on('room:error', (msg) => setErrorMsg(msg));
    socketRef.current = sock;
    return sock;
  };

  // Auto-save solo game to localStorage
  useEffect(() => {
    if (soloState) {
      try {
        localStorage.setItem(SOLO_SAVE_KEY, JSON.stringify(soloState));
        setHasLocalSave(true);
      } catch {
        // ignore quota errors
      }
      if (soloState.phase === 'game_over') sfx.playVictoryFanfare();
    }
  }, [soloState]);

  // Solo Bot orchestration loop
  useEffect(() => {
    if (!soloState || soloState.phase === 'game_over') return;

    const getActorId = (st: GameState): string | null => {
      if (st.phase === 'discard') return st.pendingDiscardPlayerIds[0] ?? null;
      if (st.phase === 'gold_pick') return Object.keys(st.pendingGoldPicks)[0] ?? null;
      if (st.phase === 'aqueduct_pick') return st.pendingAqueductPlayerIds[0] ?? null;
      if (st.phase === 'barbarian_downgrade') return st.expansions.pendingDowngradePlayerIds[0] ?? null;
      if (st.phase === 'special_building' && st.specialBuildingPlayerIndex !== null) {
        return st.players[st.specialBuildingPlayerIndex]?.id ?? null;
      }
      return st.players[st.activePlayerIndex]?.id ?? null;
    };

    const actorId = getActorId(soloState);
    if (!actorId) return;
    const actor = soloState.players.find((p) => p.id === actorId);
    if (!actor || actor.kind !== 'bot') return;

    const delayMs =
      soloState.config.botSpeed === 'instant' ? 40 : soloState.config.botSpeed === 'fast' ? 220 : 550;

    const timer = setTimeout(() => {
      const dec = pickBotAction(soloState, actor.id);
      if (!dec) return;
      const res = tryApplyAction(soloState, dec.action);
      if (res.ok) setSoloState(res.state);
    }, delayMs);

    return () => clearTimeout(timer);
  }, [soloState]);

  const handleStartSolo = (config: GameConfig) => {
    setErrorMsg(null);
    setChatMessages([]);
    const st = createGame(config);
    setSoloState(st);
  };

  const handleResumeLocal = () => {
    try {
      const raw = localStorage.getItem(SOLO_SAVE_KEY);
      if (raw) setSoloState(JSON.parse(raw) as GameState);
    } catch {
      setErrorMsg('Saved solo match could not be loaded.');
    }
  };

  const handleSoloAction = (action: GameAction) => {
    if (!soloState) return;
    const res = tryApplyAction(soloState, action);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    let next = res.state;
    // Let bots respond immediately to solo human trade proposals
    for (const trade of next.activeTrades) {
      for (const [oppId, status] of Object.entries(trade.responses)) {
        if (status !== 'pending') continue;
        const opp = next.players.find((p) => p.id === oppId);
        if (!opp || opp.kind !== 'bot') continue;
        const accept = evaluateTradeOfferForBot(next, opp.id, trade);
        const r2 = tryApplyAction(next, { type: 'RESPOND_TRADE', playerId: opp.id, tradeId: trade.id, accept });
        if (r2.ok) next = r2.state;
      }
    }
    setSoloState(next);
  };

  const handleCreateOnline = (playerName: string, config: GameConfig) => {
    setErrorMsg(null);
    const sock = ensureSocket();
    sock.emit('room:create', { playerName, config }, (ack) => {
      if (!ack.ok) return setErrorMsg(ack.error ?? 'Failed to create room.');
      setOnlineRoom(ack.room ?? null);
      setOnlinePlayerId(ack.playerId ?? null);
      if (ack.roomCode && ack.reconnectToken) {
        sessionStorage.setItem(RECONNECT_KEY, JSON.stringify({ roomCode: ack.roomCode, token: ack.reconnectToken }));
      }
    });
  };

  const handleJoinOnline = (roomCode: string, playerName: string) => {
    setErrorMsg(null);
    const sock = ensureSocket();
    let savedToken: string | undefined;
    try {
      const saved = JSON.parse(sessionStorage.getItem(RECONNECT_KEY) || 'null');
      if (saved?.roomCode === roomCode.toUpperCase()) savedToken = saved.token;
    } catch {
      // ignore
    }
    sock.emit('room:join', { roomCode, playerName, reconnectToken: savedToken }, (ack) => {
      if (!ack.ok) return setErrorMsg(ack.error ?? 'Failed to join room.');
      setOnlineRoom(ack.room ?? null);
      setOnlinePlayerId(ack.playerId ?? null);
      if (ack.gameView) setOnlineView(ack.gameView);
      if (ack.roomCode && ack.reconnectToken) {
        sessionStorage.setItem(RECONNECT_KEY, JSON.stringify({ roomCode: ack.roomCode, token: ack.reconnectToken }));
      }
    });
  };

  const handleOnlineAction = (action: GameAction) => {
    socketRef.current?.emit('game:action', action, (ack) => {
      if (!ack.ok) setErrorMsg(ack.error ?? 'Illegal action.');
    });
  };

  const handleLeaveAll = () => {
    if (onlineRoom) {
      socketRef.current?.emit('room:leave');
      setOnlineRoom(null);
      setOnlineView(null);
      setOnlinePlayerId(null);
      setTimerSeconds(null);
    }
    setSoloState(null);
    setChatMessages([]);
  };

  // Compute legal actions for solo or online view
  const activeView: PlayerGameView | null = useMemo(() => {
    if (onlineView) return onlineView;
    if (soloState) return sanitizeGameState(soloState, soloState.players[0].id);
    return null;
  }, [onlineView, soloState]);

  const legalActions = useMemo<GameAction[]>(() => {
    if (soloState) {
      return getLegalActions(soloState, soloState.players[0].id);
    }
    if (onlineView && onlinePlayerId) {
      // Reconstruct a minimal GameState shape from PlayerGameView for client-side snap-point discovery
      // (Server authoritatively re-validates every action!)
      const pseudoState = {
        ...onlineView,
        devDeck: Array(onlineView.devDeckRemaining).fill({ id: 'x', type: 'knight', boughtOnTurn: 0, played: false }),
        rngState: 1,
        board: { ...onlineView.board, fogPool: [] },
        expansions: {
          ...onlineView.expansions,
          progressDecks: { trade: [], politics: [], science: [] },
          eventDeck: [],
          fishBag: [],
        },
        players: onlineView.players.map((p) => ({
          ...p,
          resources: p.resources ?? { wood: 0, brick: 0, wool: 0, grain: 0, ore: 0 },
          commodities: p.commodities ?? { cloth: 0, coin: 0, paper: 0 },
          devCards: p.devCards ?? [],
          progressCards: p.progressCards ?? [],
          fishTokens: p.fishTokens ?? [],
        })),
      } as unknown as GameState;
      return getLegalActions(pseudoState, onlinePlayerId);
    }
    return [];
  }, [soloState, onlineView, onlinePlayerId]);

  if (activeView) {
    return (
      <GameView
        view={activeView}
        legalActions={legalActions}
        onAction={onlineView ? handleOnlineAction : handleSoloAction}
        onExit={handleLeaveAll}
        isOnline={Boolean(onlineView)}
        isHost={!onlineRoom || onlineRoom.hostPlayerId === onlinePlayerId}
        roomCode={onlineRoom?.roomCode}
        timerSeconds={timerSeconds}
        chatMessages={chatMessages}
        onSendChat={(text, isEmote) => {
          if (onlineView) {
            socketRef.current?.emit('chat:send', { text, isEmote });
          } else {
            const p = activeView.players[0];
            setChatMessages((prev) => [
              ...prev.slice(-60),
              {
                id: `local_${Date.now()}`,
                senderId: p.id,
                senderName: p.name,
                senderColor: p.color,
                text,
                timestampMs: Date.now(),
                isEmote,
              },
            ]);
          }
        }}
        onReplaceWithBot={(seatIndex) => {
          socketRef.current?.emit('room:replace_with_bot', seatIndex, () => {});
        }}
      />
    );
  }

  return (
    <LobbyView
      onlineRoom={onlineRoom}
      onlinePlayerId={onlinePlayerId}
      hasLocalSave={hasLocalSave}
      onResumeLocal={handleResumeLocal}
      onStartSolo={handleStartSolo}
      onCreateOnline={handleCreateOnline}
      onJoinOnline={handleJoinOnline}
      onUpdateOnlineConfig={(patch) => socketRef.current?.emit('room:update_config', patch, () => {})}
      onUpdateOnlineSeat={(idx, patch: Partial<SeatConfig>) =>
        socketRef.current?.emit('room:update_seat', idx, patch, () => {})
      }
      onAddOnlineSeat={() => socketRef.current?.emit('room:add_seat', () => {})}
      onRemoveOnlineSeat={(idx) => socketRef.current?.emit('room:remove_seat', idx, () => {})}
      onStartOnlineGame={() =>
        socketRef.current?.emit('room:start_game', (ack) => {
          if (!ack.ok) setErrorMsg(ack.error ?? 'Could not start match.');
        })
      }
      onLeaveOnline={handleLeaveAll}
      errorMsg={errorMsg}
    />
  );
}
