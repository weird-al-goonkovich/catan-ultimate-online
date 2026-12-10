export type ResourceType = 'wood' | 'brick' | 'wool' | 'grain' | 'ore';

export const ALL_RESOURCES: readonly ResourceType[] = [
  'wood',
  'brick',
  'wool',
  'grain',
  'ore',
] as const;

export type CommodityType = 'cloth' | 'coin' | 'paper';

export const ALL_COMMODITIES: readonly CommodityType[] = [
  'cloth',
  'coin',
  'paper',
] as const;

export type TradeableGood = ResourceType | CommodityType;

export const ALL_TRADEABLE_GOODS: readonly TradeableGood[] = [
  ...ALL_RESOURCES,
  ...ALL_COMMODITIES,
] as const;

export type ResourceBundle = Record<ResourceType, number>;
export type CommodityBundle = Record<CommodityType, number>;
export type GoodBundle = Partial<Record<TradeableGood, number>>;

export function emptyResources(): ResourceBundle {
  return { wood: 0, brick: 0, wool: 0, grain: 0, ore: 0 };
}

export function emptyCommodities(): CommodityBundle {
  return { cloth: 0, coin: 0, paper: 0 };
}

export type PlayerColor = 'red' | 'blue' | 'orange' | 'white' | 'green' | 'brown';

export const PLAYER_COLORS: readonly PlayerColor[] = [
  'red',
  'blue',
  'orange',
  'white',
  'green',
  'brown',
] as const;

export const PLAYER_COLOR_PALETTE: Record<
  PlayerColor,
  { hex: string; light: string; dark: string; stroke: string; label: string }
> = {
  red: { hex: '#D6382E', light: '#F26B63', dark: '#8C1D16', stroke: '#4A0D09', label: 'Crimson Red' },
  blue: { hex: '#2368B8', light: '#5A9BE6', dark: '#133E73', stroke: '#092242', label: 'Royal Blue' },
  orange: { hex: '#E67E22', light: '#F5A65B', dark: '#9E4D08', stroke: '#592902', label: 'Amber Orange' },
  white: { hex: '#F2ECE1', light: '#FFFFFF', dark: '#B8AD9E', stroke: '#5E5549', label: 'Ivory White' },
  green: { hex: '#2D8A4E', light: '#57B879', dark: '#17542D', stroke: '#0B2E18', label: 'Forest Green' },
  brown: { hex: '#7D4E2D', light: '#A8734D', dark: '#4A2B15', stroke: '#2B1609', label: 'Walnut Brown' },
};

export type BotDifficulty = 'casual' | 'standard' | 'ruthless';
export type BotSpeed = 'normal' | 'fast' | 'instant';
