import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  PLAYER_COLORS,
  createGame,
  tryApplyAction,
  sanitizeGameState,
  pickBotAction,
  evaluateTradeOfferForBot,
  sanitizeAddonsForMode,
  getRecommendedMapForConfig,
  getRecommendedVpTarget,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type GameConfig,
  type GameState,
  type LobbyRoomState,
  type SeatConfig,
  type ChatMessage,
  type GameAction,
} from '@catan/shared';

type CatanIO = Server<ClientToServerEvents, ServerToClientEvents>;
type CatanSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

interface InternalRoom {
  roomCode: string;
  hostPlayerId: string;
  status: 'lobby' | 'in_game' | 'finished';
  config: GameConfig;
  createdAtMs: number;
  gameState: GameState | null;
  /** playerId -> reconnectToken */
  tokens: Map<string, string>;
  /** playerId -> socketId */
  sockets: Map<string, string>;
  botTimer: NodeJS.Timeout | null;
  turnTimer: NodeJS.Timeout | null;
  remainingTurnSeconds: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing: Map<string, InternalRoom>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function makeDefaultConfig(hostId: string, hostName: string): GameConfig {
  const seats: SeatConfig[] = [
    {
      seatIndex: 0,
      playerId: hostId,
      name: hostName || 'Host',
      kind: 'human',
      botDifficulty: 'standard',
      color: 'red',
      ready: true,
      connected: true,
    },
    {
      seatIndex: 1,
      playerId: 'bot_1',
      name: 'Captain Mara (Bot)',
      kind: 'bot',
      botDifficulty: 'standard',
      color: 'blue',
      ready: true,
      connected: true,
    },
    {
      seatIndex: 2,
      playerId: 'bot_2',
      name: 'Merchant Leo (Bot)',
      kind: 'bot',
      botDifficulty: 'standard',
      color: 'orange',
      ready: true,
      connected: true,
    },
    {
      seatIndex: 3,
      playerId: 'bot_3',
      name: 'Baroness Ivy (Bot)',
      kind: 'bot',
      botDifficulty: 'ruthless',
      color: 'white',
      ready: true,
      connected: true,
    },
  ];
  return {
    mode: 'classic',
    addons: [],
    mapId: 'classic_island',
    layout: 'balanced_random',
    vpTarget: 10,
    turnTimerSeconds: 0,
    botSpeed: 'fast',
    seats,
  };
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private socketToRoom = new Map<string, { roomCode: string; playerId: string }>();

  constructor(private io: CatanIO) {}

  public registerSocket(socket: CatanSocket): void {
    socket.on('room:create', (payload, cb) => {
      const roomCode = generateRoomCode(this.rooms);
      const hostId = `p_${crypto.randomBytes(4).toString('hex')}`;
      const token = crypto.randomBytes(16).toString('hex');
      const baseCfg = makeDefaultConfig(hostId, payload.playerName?.trim() || 'Player 1');
      const config: GameConfig = {
        ...baseCfg,
        ...payload.config,
        seats: baseCfg.seats,
      };

      const room: InternalRoom = {
        roomCode,
        hostPlayerId: hostId,
        status: 'lobby',
        config,
        createdAtMs: Date.now(),
        gameState: null,
        tokens: new Map([[hostId, token]]),
        sockets: new Map([[hostId, socket.id]]),
        botTimer: null,
        turnTimer: null,
        remainingTurnSeconds: config.turnTimerSeconds,
      };

      this.rooms.set(roomCode, room);
      this.socketToRoom.set(socket.id, { roomCode, playerId: hostId });
      socket.join(roomCode);

      cb({
        ok: true,
        roomCode,
        playerId: hostId,
        reconnectToken: token,
        room: this.toPublicLobby(room),
      });
      this.broadcastLobby(room);
    });

    socket.on('room:join', (payload, cb) => {
      const code = payload.roomCode?.trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        cb({ ok: false, error: `Room "${code}" not found.` });
        return;
      }

      // 1. Check reconnectToken first
      if (payload.reconnectToken) {
        for (const [pId, tok] of room.tokens.entries()) {
          if (tok === payload.reconnectToken) {
            const seat = room.config.seats.find((s) => s.playerId === pId);
            if (seat) {
              seat.connected = true;
              seat.disconnectDeadlineMs = null;
              if (room.gameState) {
                const gp = room.gameState.players.find((p) => p.id === pId);
                if (gp) gp.connected = true;
              }
              room.sockets.set(pId, socket.id);
              this.socketToRoom.set(socket.id, { roomCode: code, playerId: pId });
              socket.join(code);
              cb({
                ok: true,
                roomCode: code,
                playerId: pId,
                reconnectToken: tok,
                room: this.toPublicLobby(room),
                gameView: room.gameState ? sanitizeGameState(room.gameState, pId) : undefined,
              });
              this.broadcastLobby(room);
              if (room.gameState) this.broadcastGame(room);
              return;
            }
          }
        }
      }

      if (room.status !== 'lobby') {
        cb({ ok: false, error: 'Game already in progress.' });
        return;
      }

      // Claim an available Bot seat or add a new seat up to 6
      const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;
      const token = crypto.randomBytes(16).toString('hex');
      const playerName = payload.playerName?.trim() || `Player ${room.config.seats.length + 1}`;

      const botSeat = room.config.seats.find((s) => s.kind === 'bot');
      if (botSeat) {
        botSeat.playerId = playerId;
        botSeat.name = playerName;
        botSeat.kind = 'human';
        botSeat.connected = true;
        botSeat.ready = true;
      } else if (room.config.seats.length < 6) {
        const usedColors = new Set(room.config.seats.map((s) => s.color));
        const nextColor = PLAYER_COLORS.find((c) => !usedColors.has(c)) ?? 'green';
        room.config.seats.push({
          seatIndex: room.config.seats.length,
          playerId,
          name: playerName,
          kind: 'human',
          botDifficulty: 'standard',
          color: nextColor,
          ready: true,
          connected: true,
        });
      } else {
        cb({ ok: false, error: 'Room is full (max 6 players).' });
        return;
      }

      room.tokens.set(playerId, token);
      room.sockets.set(playerId, socket.id);
      this.socketToRoom.set(socket.id, { roomCode: code, playerId });
      socket.join(code);

      cb({
        ok: true,
        roomCode: code,
        playerId,
        reconnectToken: token,
        room: this.toPublicLobby(room),
      });
      this.broadcastLobby(room);
    });

    socket.on('room:update_config', (patch, cb) => {
      const ctx = this.getHostRoom(socket.id);
      if (!ctx) return cb({ ok: false, error: 'Only the host can update settings.' });
      const { room } = ctx;
      if (room.status !== 'lobby') return cb({ ok: false, error: 'Match already started.' });

      const nextMode = patch.mode ?? room.config.mode;
      const nextAddons = sanitizeAddonsForMode(nextMode, patch.addons ?? room.config.addons);
      const modeChanged = patch.mode !== undefined && patch.mode !== room.config.mode;

      room.config = {
        ...room.config,
        ...patch,
        mode: nextMode,
        addons: nextAddons,
        mapId:
          patch.mapId ??
          (modeChanged
            ? getRecommendedMapForConfig(nextMode, nextAddons, room.config.seats.length)
            : room.config.mapId),
        vpTarget:
          patch.vpTarget ??
          (modeChanged ? getRecommendedVpTarget(nextMode, nextAddons) : room.config.vpTarget),
        seats: room.config.seats,
      };
      this.broadcastLobby(room);
      cb({ ok: true });
    });

    socket.on('room:update_seat', (seatIndex, patch, cb) => {
      const ctx = this.getHostRoom(socket.id);
      if (!ctx) return cb({ ok: false, error: 'Only the host can edit seats.' });
      const { room } = ctx;
      const seat = room.config.seats[seatIndex];
      if (!seat) return cb({ ok: false, error: 'Seat not found.' });
      Object.assign(seat, patch, { seatIndex });
      this.broadcastLobby(room);
      cb({ ok: true });
    });

    socket.on('room:add_seat', (cb) => {
      const ctx = this.getHostRoom(socket.id);
      if (!ctx) return cb({ ok: false, error: 'Only the host can add seats.' });
      const { room } = ctx;
      if (room.config.seats.length >= 6) return cb({ ok: false, error: 'Max 6 seats.' });
      const used = new Set(room.config.seats.map((s) => s.color));
      const color = PLAYER_COLORS.find((c) => !used.has(c)) ?? 'brown';
      const idx = room.config.seats.length;
      room.config.seats.push({
        seatIndex: idx,
        playerId: `bot_${idx + 1}`,
        name: `Bot ${idx + 1}`,
        kind: 'bot',
        botDifficulty: 'standard',
        color,
        ready: true,
        connected: true,
      });
      if (room.config.seats.length >= 5 && !room.config.addons.includes('five_six_player')) {
        room.config.addons = sanitizeAddonsForMode(room.config.mode, [
          ...room.config.addons,
          'five_six_player',
        ]);
      }
      this.broadcastLobby(room);
      cb({ ok: true });
    });

    socket.on('room:remove_seat', (seatIndex, cb) => {
      const ctx = this.getHostRoom(socket.id);
      if (!ctx) return cb({ ok: false, error: 'Only the host can remove seats.' });
      const { room } = ctx;
      if (room.config.seats.length <= 2) return cb({ ok: false, error: 'Minimum 2 seats required.' });
      if (seatIndex <= 0 || seatIndex >= room.config.seats.length) {
        return cb({ ok: false, error: 'Cannot remove host seat.' });
      }
      room.config.seats.splice(seatIndex, 1);
      room.config.seats.forEach((s, i) => (s.seatIndex = i));
      this.broadcastLobby(room);
      cb({ ok: true });
    });

    socket.on('room:toggle_ready', (cb) => {
      const ref = this.socketToRoom.get(socket.id);
      if (!ref) return cb({ ok: false, error: 'Not in a room.' });
      const room = this.rooms.get(ref.roomCode);
      if (!room) return cb({ ok: false, error: 'Room not found.' });
      const seat = room.config.seats.find((s) => s.playerId === ref.playerId);
      if (seat) seat.ready = !seat.ready;
      this.broadcastLobby(room);
      cb({ ok: true });
    });

    socket.on('room:start_game', (cb) => {
      const ctx = this.getHostRoom(socket.id);
      if (!ctx) return cb({ ok: false, error: 'Only the host can start the game.' });
      const { room } = ctx;
      try {
        room.gameState = createGame(room.config);
        room.status = 'in_game';
        this.broadcastLobby(room);
        this.broadcastGame(room);
        this.resetTurnTimer(room);
        this.scheduleBotTurn(room);
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    });

    socket.on('room:replace_with_bot', (seatIndex, cb) => {
      const ctx = this.getHostRoom(socket.id);
      if (!ctx) return cb({ ok: false, error: 'Only the host can replace a seat with a bot.' });
      const { room } = ctx;
      const seat = room.config.seats[seatIndex];
      if (!seat) return cb({ ok: false, error: 'Seat not found.' });
      seat.kind = 'bot';
      seat.connected = true;
      seat.disconnectDeadlineMs = null;
      if (room.gameState) {
        const gp = room.gameState.players.find((p) => p.id === seat.playerId);
        if (gp) {
          gp.kind = 'bot';
          gp.connected = true;
        }
        this.broadcastGame(room);
        this.scheduleBotTurn(room);
      }
      this.broadcastLobby(room);
      cb({ ok: true });
    });

    socket.on('game:action', (action, cb) => {
      const ref = this.socketToRoom.get(socket.id);
      if (!ref) return cb({ ok: false, error: 'Not in a room.' });
      const room = this.rooms.get(ref.roomCode);
      if (!room || !room.gameState) return cb({ ok: false, error: 'Game not active.' });

      // Anti-cheat: strictly verify socket owns action.playerId
      if (action.playerId !== ref.playerId) {
        return cb({ ok: false, error: 'Action playerId does not match authenticated seat.' });
      }

      const res = tryApplyAction(room.gameState, action);
      if (!res.ok) {
        return cb({ ok: false, error: res.error });
      }

      room.gameState = res.state;
      if (room.gameState.phase === 'game_over') {
        room.status = 'finished';
        this.clearTimers(room);
      } else {
        // Auto-respond to domestic trade offers from bots
        this.processBotTradeResponses(room);
        this.resetTurnTimer(room);
        this.scheduleBotTurn(room);
      }

      this.broadcastGame(room);
      if (room.status === 'finished') this.broadcastLobby(room);
      cb({ ok: true });
    });

    socket.on('chat:send', (payload) => {
      const ref = this.socketToRoom.get(socket.id);
      if (!ref) return;
      const room = this.rooms.get(ref.roomCode);
      if (!room) return;
      const seat = room.config.seats.find((s) => s.playerId === ref.playerId);
      if (!seat) return;
      const text = payload.text.trim().slice(0, 280);
      if (!text) return;
      const msg: ChatMessage = {
        id: `chat_${Date.now()}_${crypto.randomInt(100, 999)}`,
        senderId: seat.playerId,
        senderName: seat.name,
        senderColor: seat.color,
        text,
        timestampMs: Date.now(),
        isEmote: payload.isEmote,
      };
      this.io.to(room.roomCode).emit('chat:message', msg);
    });

    socket.on('room:leave', () => this.handleDisconnect(socket.id));
    socket.on('disconnect', () => this.handleDisconnect(socket.id));
  }

  public dispose(): void {
    for (const room of this.rooms.values()) {
      this.clearTimers(room);
    }
    this.rooms.clear();
    this.socketToRoom.clear();
  }

  private handleDisconnect(socketId: string): void {
    const ref = this.socketToRoom.get(socketId);
    if (!ref) return;
    this.socketToRoom.delete(socketId);
    const room = this.rooms.get(ref.roomCode);
    if (!room) return;

    if (room.sockets.get(ref.playerId) === socketId) {
      room.sockets.delete(ref.playerId);
      const seat = room.config.seats.find((s) => s.playerId === ref.playerId);
      if (seat && seat.kind === 'human') {
        seat.connected = false;
        seat.disconnectDeadlineMs = Date.now() + 60_000;
        if (room.gameState) {
          const gp = room.gameState.players.find((p) => p.id === ref.playerId);
          if (gp) gp.connected = false;
          this.broadcastGame(room);
        }
        this.broadcastLobby(room);
      }
    }
  }

  private getHostRoom(socketId: string): { room: InternalRoom; playerId: string } | null {
    const ref = this.socketToRoom.get(socketId);
    if (!ref) return null;
    const room = this.rooms.get(ref.roomCode);
    if (!room || room.hostPlayerId !== ref.playerId) return null;
    return { room, playerId: ref.playerId };
  }

  private toPublicLobby(room: InternalRoom): LobbyRoomState {
    return {
      roomCode: room.roomCode,
      hostPlayerId: room.hostPlayerId,
      status: room.status,
      config: room.config,
      createdAtMs: room.createdAtMs,
    };
  }

  private broadcastLobby(room: InternalRoom): void {
    this.io.to(room.roomCode).emit('room:state', this.toPublicLobby(room));
  }

  private broadcastGame(room: InternalRoom): void {
    if (!room.gameState) return;
    for (const [playerId, socketId] of room.sockets.entries()) {
      const sock = this.io.sockets.sockets.get(socketId);
      if (sock) {
        sock.emit('game:state', sanitizeGameState(room.gameState, playerId));
      }
    }
  }

  private processBotTradeResponses(room: InternalRoom): void {
    if (!room.gameState) return;
    for (const trade of room.gameState.activeTrades) {
      for (const [oppId, status] of Object.entries(trade.responses)) {
        if (status !== 'pending') continue;
        const opp = room.gameState.players.find((p) => p.id === oppId);
        if (!opp || opp.kind !== 'bot') continue;
        const accept = evaluateTradeOfferForBot(room.gameState, opp.id, trade);
        const res = tryApplyAction(room.gameState, {
          type: 'RESPOND_TRADE',
          playerId: opp.id,
          tradeId: trade.id,
          accept,
        });
        if (res.ok) room.gameState = res.state;
      }
    }
  }

  private getNextActorId(state: GameState): string | null {
    if (state.phase === 'game_over') return null;
    if (state.phase === 'discard') return state.pendingDiscardPlayerIds[0] ?? null;
    if (state.phase === 'gold_pick') return Object.keys(state.pendingGoldPicks)[0] ?? null;
    if (state.phase === 'aqueduct_pick') return state.pendingAqueductPlayerIds[0] ?? null;
    if (state.phase === 'barbarian_downgrade') return state.expansions.pendingDowngradePlayerIds[0] ?? null;
    if (state.phase === 'special_building' && state.specialBuildingPlayerIndex !== null) {
      return state.players[state.specialBuildingPlayerIndex]?.id ?? null;
    }
    return state.players[state.activePlayerIndex]?.id ?? null;
  }

  private scheduleBotTurn(room: InternalRoom): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (!room.gameState || room.gameState.phase === 'game_over') return;

    const actorId = this.getNextActorId(room.gameState);
    if (!actorId) return;
    const actor = room.gameState.players.find((p) => p.id === actorId);
    if (!actor || actor.kind !== 'bot') return;

    const delayMs =
      room.config.botSpeed === 'instant' ? 20 : room.config.botSpeed === 'fast' ? 180 : 500;

    room.botTimer = setTimeout(() => {
      if (!room.gameState || room.gameState.phase === 'game_over') return;
      const decision = pickBotAction(room.gameState, actor.id);
      if (!decision) return;
      const res = tryApplyAction(room.gameState, decision.action);
      if (res.ok) {
        room.gameState = res.state;
        if (room.gameState.phase === 'game_over') {
          room.status = 'finished';
          this.clearTimers(room);
          this.broadcastLobby(room);
        }
        this.broadcastGame(room);
        this.scheduleBotTurn(room);
      }
    }, delayMs);
  }

  private resetTurnTimer(room: InternalRoom): void {
    if (room.turnTimer) {
      clearInterval(room.turnTimer);
      room.turnTimer = null;
    }
    if (!room.gameState || room.config.turnTimerSeconds <= 0 || room.gameState.phase === 'game_over') {
      return;
    }
    room.remainingTurnSeconds = room.config.turnTimerSeconds;
    room.turnTimer = setInterval(() => {
      if (!room.gameState || room.gameState.phase === 'game_over') {
        this.clearTimers(room);
        return;
      }
      const actorId = this.getNextActorId(room.gameState);
      if (!actorId) return;
      room.remainingTurnSeconds = Math.max(0, room.remainingTurnSeconds - 1);
      this.io.to(room.roomCode).emit('game:timer', {
        remainingSeconds: room.remainingTurnSeconds,
        activePlayerId: actorId,
      });
      if (room.remainingTurnSeconds <= 0) {
        // Auto-step so the game never stalls on timeout
        const fallback: GameAction | null = pickBotAction(room.gameState, actorId)?.action ?? null;
        if (fallback) {
          const res = tryApplyAction(room.gameState, fallback);
          if (res.ok) {
            room.gameState = res.state;
            this.broadcastGame(room);
            this.resetTurnTimer(room);
            this.scheduleBotTurn(room);
          }
        }
      }
    }, 1000);
  }

  private clearTimers(room: InternalRoom): void {
    if (room.botTimer) clearTimeout(room.botTimer);
    if (room.turnTimer) clearInterval(room.turnTimer);
    room.botTimer = null;
    room.turnTimer = null;
  }
}
