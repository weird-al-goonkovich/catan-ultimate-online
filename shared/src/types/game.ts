import type {
  BotDifficulty,
  CommodityBundle,
  GoodBundle,
  PlayerColor,
  ResourceBundle,
  ResourceType,
  TradeableGood,
} from './resources.js';
import type { BoardState } from './hex.js';
import type { GameConfig } from './lobby.js';

export type GamePhase =
  | 'setup_forward'
  | 'setup_reverse'
  | 'pre_roll'
  | 'discard'
  | 'move_robber'
  | 'steal'
  | 'gold_pick'
  | 'aqueduct_pick'
  | 'barbarian_downgrade'
  | 'main'
  | 'special_building'
  | 'game_over';

export type DevCardType =
  | 'knight'
  | 'victory_point'
  | 'road_building'
  | 'year_of_plenty'
  | 'monopoly';

export type ProgressDeckColor = 'trade' | 'politics' | 'science';

export type ProgressCardType =
  // Trade (Yellow)
  | 'merchant'
  | 'commercial_harbor'
  | 'master_merchant'
  | 'resource_monopoly'
  | 'trade_monopoly'
  // Politics (Blue)
  | 'bishop'
  | 'constitution'
  | 'deserter'
  | 'diplomat'
  | 'intrigue'
  | 'saboteur'
  | 'spy'
  | 'warlord'
  | 'wedding'
  // Science (Green)
  | 'alchemist'
  | 'crane'
  | 'engineer'
  | 'inventor'
  | 'irrigation'
  | 'medicine'
  | 'mining'
  | 'printer'
  | 'road_building_ck'
  | 'smithy';

export type EventDieFace = 'barbarian' | 'trade' | 'politics' | 'science';

export type EventDeckCardKind =
  | 'calm_seas'
  | 'good_neighbors'
  | 'plentiful_year'
  | 'trade_advantage'
  | 'robber_flees'
  | 'epidemic'
  | 'earthquake'
  | 'standard';

export interface EventDeckCard {
  id: string;
  sum: number;
  die1: number;
  die2: number;
  kind: EventDeckCardKind;
  title: string;
  description: string;
}

export interface DevCardInstance {
  id: string;
  type: DevCardType;
  boughtOnTurn: number;
  played: boolean;
}

export interface ProgressCardInstance {
  id: string;
  color: ProgressDeckColor;
  type: ProgressCardType;
}

export interface FishToken {
  id: string;
  value: 1 | 2 | 3 | 0; // 0 = Old Boot
  isOldBoot?: boolean;
}

export type FavorTokenKind =
  | 'free_trade'
  | 'free_road'
  | 'dev_discount'
  | 'guild_vp';

export interface ExplorerShipCargo {
  kind: 'settler' | 'crew' | 'spice' | 'fish';
}

export interface ExplorerShipUnit {
  id: string;
  ownerId: string;
  edgeId: string;
  movesRemaining: number;
  cargo: ExplorerShipCargo[];
}

export interface PlayerState {
  id: string;
  seatIndex: number;
  name: string;
  color: PlayerColor;
  kind: 'human' | 'bot';
  botDifficulty: BotDifficulty;
  connected: boolean;

  resources: ResourceBundle;
  commodities: CommodityBundle;
  devCards: DevCardInstance[];
  progressCards: ProgressCardInstance[];

  /** Remaining pieces in personal supply */
  roadsRemaining: number;
  shipsRemaining: number;
  settlementsRemaining: number;
  citiesRemaining: number;
  cityWallsRemaining: number;
  knightsRemaining: { 1: number; 2: number; 3: number };

  playedKnights: number;
  playedDevCardThisTurn: boolean;
  /** Seafarers: moved an open ship this turn */
  movedShipThisTurn: boolean;
  /** Seafarers: islands where player has already earned foreign island bonus */
  visitedIslandIds: number[];
  foreignIslandBonusVp: number;

  /** Cities & Knights */
  improvements: { trade: number; politics: number; science: number };
  defenderOfCatanVp: number;
  alchemistUsedThisTurn?: boolean;
  craneDiscountActive?: boolean;
  medicineDiscountActive?: boolean;

  /** Fishermen of Catan */
  fishTokens: FishToken[];
  hasOldBoot: boolean;

  /** Oil Springs */
  oilTokens: number;
  sequesteredOil: number;

  /** Frenemies */
  favorTokens: FavorTokenKind[];
  frenemiesVp: number;
  connectedOpponentIds: string[];

  /** Explorers & Pirates */
  gold: number;
  goldBuysThisTurn: number;
  missionProgress: {
    landDiscovery: number;
    pirateLairs: number;
    spiceTrade: number;
  };

  /** Historical: Cheops & Great Wall */
  pyramidContributions: number;
  wallContributions: number;

  /** New Energies */
  fossilPlantsBuilt: number;
  renewablePlantsBuilt: number;
  cleanEnergyResearchVp: number;

  /** Computed VP breakdown cached for UI */
  visibleVp: number;
  totalVp: number;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  /** null means open to all opponents */
  toPlayerId: string | null;
  offering: GoodBundle;
  requesting: GoodBundle;
  responses: Record<string, 'pending' | 'accepted' | 'declined'>;
  createdAtTurn: number;
}

export interface DiceRollResult {
  die1: number;
  die2: number;
  sum: number;
  redDie?: number;
  eventDie?: EventDieFace;
  eventCard?: EventDeckCard | null;
}

export interface GameLogEntry {
  id: string;
  turn: number;
  timestampMs: number;
  actorId?: string;
  text: string;
  category: 'system' | 'roll' | 'build' | 'trade' | 'card' | 'expansion' | 'victory';
}

export interface FloatingCalloutData {
  hexId: string;
  text: string;
  color: string;
}

export interface GameNotificationEvent {
  id: string;
  turn: number;
  timestampMs: number;
  tier: 'spotlight' | 'toast';
  category: 'roll' | 'trade' | 'build' | 'card' | 'robber' | 'award' | 'turn' | 'expansion';
  actorId?: string;
  actorName?: string;
  actorColor?: PlayerColor;
  title: string;
  detail?: string;
  /** Secret detail shown ONLY to players in secretForPlayerIds (sanitized out for everyone else) */
  secretForPlayerIds?: string[];
  secretDetail?: string;
  icon?: string;
  dice?: { die1: number; die2: number; sum: number; eventDie?: EventDieFace };
  floatingCallouts?: FloatingCalloutData[];
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: PlayerColor;
  text: string;
  timestampMs: number;
  isEmote?: boolean;
}

export interface ExpansionStates {
  /** Cities & Knights */
  barbarianPosition: number; // 0..7
  barbariansHaveAttacked: boolean;
  metropolisOwners: {
    trade: string | null;
    politics: string | null;
    science: string | null;
  };
  progressDecks: Record<ProgressDeckColor, ProgressCardInstance[]>;
  pendingDowngradePlayerIds: string[];

  /** Balanced Event Deck */
  eventDeck: EventDeckCard[];
  eventDiscard: EventDeckCard[];

  /** Fishermen of Catan */
  fishBag: FishToken[];

  /** Oil Springs */
  oilDisasterTrack: number;
  floodCount: number;
  championOfEnvironmentId: string | null;

  /** Frenemies */
  favorSupply: FavorTokenKind[];

  /** Explorers & Pirates */
  explorerShips: Record<string, ExplorerShipUnit>;
  missionLeaders: {
    landDiscovery: string | null;
    pirateLairs: string | null;
    spiceTrade: string | null;
  };

  /** Historical: Great Pyramid of Cheops */
  pyramidBlocksBuilt: number;
  pyramidTotalBlocks: number;
  pyramidComplete: boolean;
  pharaohBlessingOwnerId: string | null;
  pharaohCurseOwnerId: string | null;

  /** Historical: The Great Wall */
  wallSections: number[]; // 4 sections, 0..3 fortification each
  steppeRaiderTrack: number; // 0..6
  topWallBuilderId: string | null;

  /** New Energies */
  globalPollution: number; // 0..100
  cleanEnergyLeaderId: string | null;
}

export interface GameState {
  id: string;
  config: GameConfig;
  turnNumber: number;
  phase: GamePhase;
  activePlayerIndex: number;
  /** For 5-6P Special Building Phase */
  specialBuildingPlayerIndex: number | null;
  /** Setup tracking */
  setupStep: 'settlement' | 'road';
  setupLastVertexId: string | null;

  board: BoardState;
  players: PlayerState[];
  bank: ResourceBundle;
  commodityBank: CommodityBundle;
  devDeck: DevCardInstance[];

  /** Awards */
  longestRoadOwnerId: string | null;
  longestRoadLength: number;
  largestArmyOwnerId: string | null;
  largestArmySize: number;
  harbormasterOwnerId: string | null;
  harbormasterPoints: number;

  /** Pending sub-phase state */
  lastRoll: DiceRollResult | null;
  diceHistogram: Record<number, number>;
  pendingDiscardPlayerIds: string[];
  pendingStealVictimIds: string[];
  pendingStealIsPirate: boolean;
  pendingGoldPicks: Record<string, number>;
  pendingAqueductPlayerIds: string[];
  freeRoadsRemaining: number;
  /** Active open trades */
  activeTrades: TradeOffer[];

  /** Expansion-specific state */
  expansions: ExpansionStates;

  /** RNG internal state (mulberry32 uint32) */
  rngState: number;

  winnerId: string | null;
  winReason: string | null;
  log: GameLogEntry[];
  notifications: GameNotificationEvent[];
}

/**
 * Sanitized per-player view sent over Socket.IO so clients cannot cheat by inspecting hidden state.
 */
export interface PublicPlayerView
  extends Omit<PlayerState, 'resources' | 'commodities' | 'devCards' | 'progressCards' | 'fishTokens'> {
  resourceCount: number;
  commodityCount: number;
  devCardCount: number;
  progressCardCount: number;
  fishTokenCount: number;
  /** Populated ONLY for the viewing player (or all players after game_over) */
  resources?: ResourceBundle;
  commodities?: CommodityBundle;
  devCards?: DevCardInstance[];
  progressCards?: ProgressCardInstance[];
  fishTokens?: FishToken[];
}

export interface PlayerGameView
  extends Omit<GameState, 'players' | 'devDeck' | 'rngState' | 'board' | 'expansions'> {
  viewerId: string;
  players: PublicPlayerView[];
  devDeckRemaining: number;
  board: Omit<BoardState, 'fogPool'> & { fogPoolRemaining: number };
  expansions: Omit<ExpansionStates, 'progressDecks' | 'eventDeck' | 'fishBag'> & {
    progressDeckCounts: Record<ProgressDeckColor, number>;
    eventDeckRemaining: number;
    fishBagRemaining: number;
  };
}

export type ActiveTradeSummary = {
  offering: GoodBundle;
  requesting: GoodBundle;
  giveGood?: TradeableGood;
};
