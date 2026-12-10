import type { BotDifficulty, BotSpeed, PlayerColor } from './resources.js';
import type { MapId } from './hex.js';

export type PrimaryModeId =
  | 'classic'
  | 'seafarers'
  | 'cities_and_knights'
  | 'seafarers_ck'
  | 'explorers_and_pirates'
  | 'historical_cheops'
  | 'historical_great_wall'
  | 'new_energies';

export type AddonId =
  | 'five_six_player'
  | 'harbormaster'
  | 'fishermen'
  | 'balanced_event_deck'
  | 'oil_springs'
  | 'frenemies'
  | 'friendly_robber';

export type BoardLayoutMode = 'official_spiral' | 'balanced_random';
export type TurnTimerOption = 0 | 60 | 90 | 120;

export interface SeatConfig {
  seatIndex: number;
  playerId: string;
  name: string;
  kind: 'human' | 'bot';
  botDifficulty: BotDifficulty;
  color: PlayerColor;
  ready: boolean;
  connected: boolean;
  /** Disconnect grace deadline epoch ms (online only) */
  disconnectDeadlineMs?: number | null;
}

export interface GameConfig {
  mode: PrimaryModeId;
  addons: AddonId[];
  mapId: MapId;
  layout: BoardLayoutMode;
  vpTarget: number;
  turnTimerSeconds: TurnTimerOption;
  botSpeed: BotSpeed;
  seed?: number;
  seats: SeatConfig[];
}

export interface LobbyRoomState {
  roomCode: string;
  hostPlayerId: string;
  status: 'lobby' | 'in_game' | 'finished';
  config: GameConfig;
  createdAtMs: number;
}

export interface ModeMetadata {
  id: PrimaryModeId;
  name: string;
  shortName: string;
  description: string;
  defaultVpTarget: number;
  recommendedMaps: MapId[];
  defaultMap: MapId;
  incompatibleAddons: Partial<Record<AddonId, string>>;
}

export interface AddonMetadata {
  id: AddonId;
  name: string;
  description: string;
  vpAdjustment?: number;
  incompatibleWith?: Partial<Record<AddonId, string>>;
}
