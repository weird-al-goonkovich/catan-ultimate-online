import type {
  GoodBundle,
  ResourceBundle,
  ResourceType,
  TradeableGood,
} from './resources.js';
import type { ProgressDeckColor } from './game.js';

export type GameAction =
  // Setup
  | { type: 'PLACE_INITIAL_SETTLEMENT'; playerId: string; vertexId: string }
  | { type: 'PLACE_INITIAL_ROAD'; playerId: string; edgeId: string }
  // Turn flow
  | { type: 'ROLL_DICE'; playerId: string; alchemistDice?: [number, number] }
  | { type: 'END_TURN'; playerId: string }
  | { type: 'PASS_SPECIAL_BUILDING'; playerId: string }
  // Discard & Robber / Pirate
  | { type: 'DISCARD_CARDS'; playerId: string; resources: Partial<ResourceBundle>; commodities?: Partial<Record<'cloth' | 'coin' | 'paper', number>> }
  | { type: 'MOVE_ROBBER'; playerId: string; hexId: string; movePirate?: boolean }
  | { type: 'STEAL_CARD'; playerId: string; victimId: string }
  // Resource Picks (Gold Field, Aqueduct)
  | { type: 'PICK_GOLD_RESOURCES'; playerId: string; resources: ResourceType[] }
  | { type: 'PICK_AQUEDUCT_RESOURCE'; playerId: string; resource: ResourceType }
  // Core Building
  | { type: 'BUILD_ROAD'; playerId: string; edgeId: string }
  | { type: 'BUILD_SETTLEMENT'; playerId: string; vertexId: string }
  | { type: 'BUILD_CITY'; playerId: string; vertexId: string }
  // Seafarers
  | { type: 'BUILD_SHIP'; playerId: string; edgeId: string }
  | { type: 'MOVE_SHIP'; playerId: string; fromEdgeId: string; toEdgeId: string }
  // Base Dev Cards
  | { type: 'BUY_DEV_CARD'; playerId: string }
  | { type: 'PLAY_DEV_KNIGHT'; playerId: string }
  | { type: 'PLAY_DEV_ROAD_BUILDING'; playerId: string }
  | { type: 'PLAY_DEV_YEAR_OF_PLENTY'; playerId: string; resources: [ResourceType, ResourceType] }
  | { type: 'PLAY_DEV_MONOPOLY'; playerId: string; resource: ResourceType }
  // Trading
  | { type: 'MARITIME_TRADE'; playerId: string; give: TradeableGood; giveCount: number; receive: TradeableGood }
  | { type: 'PROPOSE_TRADE'; playerId: string; toPlayerId: string | null; offering: GoodBundle; requesting: GoodBundle }
  | { type: 'RESPOND_TRADE'; playerId: string; tradeId: string; accept: boolean }
  | { type: 'EXECUTE_TRADE'; playerId: string; tradeId: string; partnerId: string }
  | { type: 'CANCEL_TRADE'; playerId: string; tradeId: string }
  // Cities & Knights
  | { type: 'BUILD_CITY_WALL'; playerId: string; vertexId: string }
  | { type: 'UPGRADE_IMPROVEMENT'; playerId: string; track: ProgressDeckColor; cityVertexId?: string }
  | { type: 'BUILD_KNIGHT'; playerId: string; vertexId: string }
  | { type: 'ACTIVATE_KNIGHT'; playerId: string; vertexId: string }
  | { type: 'UPGRADE_KNIGHT'; playerId: string; vertexId: string }
  | { type: 'MOVE_KNIGHT'; playerId: string; fromVertexId: string; toVertexId: string }
  | { type: 'CHASE_ROBBER_KNIGHT'; playerId: string; knightVertexId: string; targetHexId: string }
  | { type: 'DOWNGRADE_CITY'; playerId: string; vertexId: string }
  | { type: 'PLAY_PROGRESS_CARD'; playerId: string; cardId: string; params?: Record<string, unknown> }
  // Fishermen of Catan
  | { type: 'SPEND_FISH'; playerId: string; cost: 2 | 3 | 4 | 5 | 7; targetPlayerId?: string; resource?: ResourceType; edgeId?: string; asShip?: boolean }
  | { type: 'GIFT_OLD_BOOT'; playerId: string; targetPlayerId: string }
  // Oil Springs
  | { type: 'BURN_OIL_FOR_RESOURCES'; playerId: string; resources: [ResourceType, ResourceType] }
  | { type: 'BURN_OIL_FOR_METROPOLIS'; playerId: string; vertexId: string }
  | { type: 'SEQUESTER_OIL'; playerId: string }
  // Frenemies
  | { type: 'GIFT_RESOURCE_FRENEMIES'; playerId: string; targetPlayerId: string; resource: ResourceType }
  | { type: 'USE_FAVOR_TOKEN'; playerId: string; kind: 'free_trade' | 'free_road' | 'dev_discount'; give?: ResourceType; receive?: ResourceType; edgeId?: string }
  // Explorers & Pirates
  | { type: 'BUILD_HARBOR_SETTLEMENT'; playerId: string; vertexId: string }
  | { type: 'SPAWN_EXPLORER_SHIP'; playerId: string; edgeId: string }
  | { type: 'MOVE_EXPLORER_SHIP'; playerId: string; shipId: string; toEdgeId: string; spendWoolForBoost?: boolean }
  | { type: 'LOAD_SHIP_UNIT'; playerId: string; shipId: string; unitKind: 'settler' | 'crew' }
  | { type: 'UNLOAD_SETTLER'; playerId: string; shipId: string; vertexId: string }
  | { type: 'CAPTURE_PIRATE_LAIR'; playerId: string; shipId: string; hexId: string }
  | { type: 'LOAD_SPICE_OR_FISH'; playerId: string; shipId: string; hexId: string }
  | { type: 'DELIVER_CARGO'; playerId: string; shipId: string }
  | { type: 'BUY_RESOURCE_WITH_GOLD'; playerId: string; resource: ResourceType }
  // Historical: Cheops & Great Wall
  | { type: 'CONTRIBUTE_PYRAMID'; playerId: string; resource: ResourceType }
  | { type: 'REINFORCE_GREAT_WALL'; playerId: string; sectionIndex: number; resource: ResourceType }
  // New Energies
  | { type: 'BUILD_POWER_PLANT'; playerId: string; vertexId: string; kind: 'fossil' | 'renewable' };

export interface ActionValidationResult {
  valid: boolean;
  reason?: string;
}
