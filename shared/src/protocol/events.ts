import type { GameAction } from '../types/actions.js';
import type { ChatMessage, PlayerGameView } from '../types/game.js';
import type { GameConfig, LobbyRoomState, SeatConfig } from '../types/lobby.js';

export interface CreateRoomPayload {
  playerName: string;
  config?: Partial<GameConfig>;
}

export interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
  reconnectToken?: string;
}

export interface RoomJoinedAck {
  ok: boolean;
  error?: string;
  roomCode?: string;
  playerId?: string;
  reconnectToken?: string;
  room?: LobbyRoomState;
  gameView?: PlayerGameView;
}

export interface ActionAck {
  ok: boolean;
  error?: string;
}

export interface ClientToServerEvents {
  'room:create': (payload: CreateRoomPayload, cb: (ack: RoomJoinedAck) => void) => void;
  'room:join': (payload: JoinRoomPayload, cb: (ack: RoomJoinedAck) => void) => void;
  'room:leave': () => void;
  'room:update_config': (patch: Partial<GameConfig>, cb: (ack: ActionAck) => void) => void;
  'room:update_seat': (seatIndex: number, patch: Partial<SeatConfig>, cb: (ack: ActionAck) => void) => void;
  'room:add_seat': (cb: (ack: ActionAck) => void) => void;
  'room:remove_seat': (seatIndex: number, cb: (ack: ActionAck) => void) => void;
  'room:toggle_ready': (cb: (ack: ActionAck) => void) => void;
  'room:start_game': (cb: (ack: ActionAck) => void) => void;
  'room:replace_with_bot': (seatIndex: number, cb: (ack: ActionAck) => void) => void;
  'game:action': (action: GameAction, cb: (ack: ActionAck) => void) => void;
  'chat:send': (payload: { text: string; isEmote?: boolean }) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: LobbyRoomState) => void;
  'game:state': (view: PlayerGameView) => void;
  'game:timer': (payload: { remainingSeconds: number; activePlayerId: string }) => void;
  'chat:message': (msg: ChatMessage) => void;
  'room:error': (message: string) => void;
}
