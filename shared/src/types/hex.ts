import type { ResourceType } from './resources.js';

export interface AxialCoord {
  q: number;
  r: number;
}

export type TerrainType =
  | 'forest'
  | 'hills'
  | 'pasture'
  | 'fields'
  | 'mountains'
  | 'desert'
  | 'sea'
  | 'gold_field'
  | 'oil_field'
  | 'fog'
  | 'lake'
  | 'pirate_lair'
  | 'spice_hex';

export type HarborType = 'generic' | ResourceType;

export interface HexTile {
  id: string;
  q: number;
  r: number;
  terrain: TerrainType;
  numberToken: number | null;
  /** Island group id for Seafarers foreign-island bonus & E&P home island detection */
  islandId?: number;
  /** Hidden fog pool revealed state */
  fogRevealed?: boolean;
  /** For Oil Springs: hex permanently flooded into sea */
  flooded?: boolean;
  /** For Fishermen: fishing shoal number on sea/coastal hex */
  fishingNumber?: number | null;
  /** For E&P Pirate Lair: remaining lair strength / captured by playerId */
  pirateLairCapturedBy?: string | null;
  /** For E&P Spice Hex: remaining spice sacks */
  spiceSacksRemaining?: number;
  /** For New Energies: power plant on this hex (if hex-scoped) or tracked on vertices */
  hasRobber?: boolean;
  hasPirate?: boolean;
  hasMerchant?: boolean;
}

export interface Vertex {
  id: string;
  /** Normalized key from surrounding hexes or rounded cartesian position */
  x: number;
  y: number;
  hexIds: string[];
  edgeIds: string[];
  adjacentVertexIds: string[];
  harbor: HarborType | null;
  isCoastal: boolean;
  isLand: boolean;
  /** For Fishermen of Catan: touching a fishing shoal or central lake */
  fishingHexIds: string[];
  /** Building on this vertex */
  building: VertexBuilding | null;
  /** Deployable Knight on this vertex (Cities & Knights) */
  knight: KnightPiece | null;
  /** Power plant on this vertex (New Energies) */
  powerPlant: PowerPlantPiece | null;
}

export type BuildingKind = 'settlement' | 'city' | 'harbor_settlement';

export interface VertexBuilding {
  ownerId: string;
  kind: BuildingKind;
  hasCityWall?: boolean;
  metropolis?: 'trade' | 'politics' | 'science' | 'oil' | null;
}

export interface KnightPiece {
  id: string;
  ownerId: string;
  level: 1 | 2 | 3;
  active: boolean;
  /** Cannot act on same turn it was activated or built */
  activatedThisTurn: boolean;
  /** Cannot be upgraded twice in one turn */
  upgradedThisTurn: boolean;
}

export interface PowerPlantPiece {
  ownerId: string;
  kind: 'fossil' | 'renewable';
}

export interface Edge {
  id: string;
  v1: string;
  v2: string;
  hexIds: string[];
  isCoastal: boolean;
  isSea: boolean;
  isLand: boolean;
  /** Static road or Seafarers ship */
  route: EdgeRoute | null;
  /** For Great Wall historical scenario: wall section index (0..3) */
  wallSectionIndex?: number | null;
}

export interface EdgeRoute {
  ownerId: string;
  kind: 'road' | 'ship';
  placedOnTurn: number;
}

export interface BoardState {
  mapId: MapId;
  hexes: Record<string, HexTile>;
  vertices: Record<string, Vertex>;
  edges: Record<string, Edge>;
  robberHexId: string | null;
  pirateHexId: string | null;
  merchantHexId: string | null;
  merchantOwnerId: string | null;
  /** Hidden fog tile pool (server-authoritative, stripped in PlayerGameView) */
  fogPool: Array<{ terrain: TerrainType; numberToken: number | null }>;
}

export type MapId =
  | 'classic_island'
  | 'grand_island'
  | 'heading_for_new_shores'
  | 'four_islands'
  | 'fog_archipelago'
  | 'twin_continents'
  | 'uncharted_sea'
  | 'historical_frontier'
  | 'new_energies_peninsula';

export interface MapHexSlot {
  q: number;
  r: number;
  zone:
    | 'land'
    | 'sea'
    | 'fog'
    | 'gold'
    | 'oil'
    | 'lake'
    | 'desert'
    | 'pirate_lair'
    | 'spice'
    | 'home_land';
  islandId?: number;
  fixedTerrain?: TerrainType;
  fixedNumber?: number | null;
  fishingNumber?: number;
}

export interface MapHarborAnchor {
  /** Sea hex coordinate */
  seaQ: number;
  seaR: number;
  /** Adjacent land hex coordinate that the harbor faces */
  landQ: number;
  landR: number;
  harborType?: HarborType;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  recommendedPlayers: [number, number];
  defaultVpTarget: number;
  supportedModes: string[];
  foreignIslandBonusVp?: number;
  hexSlots: MapHexSlot[];
  harbors: MapHarborAnchor[];
  /** Optional preset terrain counts for randomizing 'land' slots */
  terrainPool?: Partial<Record<TerrainType, number>>;
  /** Optional preset number tokens */
  numberPool?: number[];
  /** Fog pool for 'fog' slots */
  fogPool?: Array<{ terrain: TerrainType; numberToken: number | null }>;
}
