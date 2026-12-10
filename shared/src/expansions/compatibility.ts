import type { AddonId, AddonMetadata, GameConfig, ModeMetadata, PrimaryModeId } from '../types/lobby.js';
import type { MapId } from '../types/hex.js';

export const PRIMARY_MODES: Record<PrimaryModeId, ModeMetadata> = {
  classic: {
    id: 'classic',
    name: 'Classic Base Catan',
    shortName: 'Classic',
    description: 'Official Settlers of Catan rules: build roads, settlements, cities, and compete for Longest Road & Largest Army.',
    defaultVpTarget: 10,
    recommendedMaps: ['classic_island', 'grand_island', 'twin_continents'],
    defaultMap: 'classic_island',
    incompatibleAddons: {},
  },
  seafarers: {
    id: 'seafarers',
    name: 'Seafarers of Catan',
    shortName: 'Seafarers',
    description: 'Build & relocate sailing ships, explore hidden Fog Hexes, mine Gold Fields, and sail past The Pirate.',
    defaultVpTarget: 13,
    recommendedMaps: ['heading_for_new_shores', 'four_islands', 'fog_archipelago', 'twin_continents'],
    defaultMap: 'heading_for_new_shores',
    incompatibleAddons: {},
  },
  cities_and_knights: {
    id: 'cities_and_knights',
    name: 'Cities & Knights',
    shortName: 'Cities & Knights',
    description: 'Commodities, 3 City Improvement tracks, Metropolises, Progress Cards, Deployable Knights, City Walls & Barbarian Invasions.',
    defaultVpTarget: 13,
    recommendedMaps: ['classic_island', 'grand_island', 'twin_continents'],
    defaultMap: 'classic_island',
    incompatibleAddons: {
      balanced_event_deck: 'Cities & Knights uses the Red Die + Event Die instead of the Balanced Event Deck.',
    },
  },
  seafarers_ck: {
    id: 'seafarers_ck',
    name: 'Seafarers + Cities & Knights',
    shortName: 'Seafarers + C&K',
    description: 'The ultimate grand strategy combination: maritime voyages, Fog Hexes, Knights, Commodities, and Barbarian Invasions.',
    defaultVpTarget: 14,
    recommendedMaps: ['heading_for_new_shores', 'four_islands', 'fog_archipelago', 'twin_continents'],
    defaultMap: 'heading_for_new_shores',
    incompatibleAddons: {
      balanced_event_deck: 'Cities & Knights uses the Red Die + Event Die instead of the Balanced Event Deck.',
    },
  },
  explorers_and_pirates: {
    id: 'explorers_and_pirates',
    name: 'Explorers & Pirates',
    shortName: 'Explorers & Pirates',
    description: 'Movable ships with 2 cargo slots, Settlers, Crews, Harbor Settlements, Gold Economy, Pirate Lairs & Spice Council Missions.',
    defaultVpTarget: 15,
    recommendedMaps: ['uncharted_sea'],
    defaultMap: 'uncharted_sea',
    incompatibleAddons: {
      five_six_player: 'Uncharted Sea is balanced for 2–4 players.',
      fishermen: 'Explorers & Pirates includes its own Fish Haul Council Mission.',
      oil_springs: 'Oil Springs coastal flooding conflicts with E&P Council Missions.',
    },
  },
  historical_cheops: {
    id: 'historical_cheops',
    name: 'Historical: Great Pyramid of Cheops',
    shortName: 'Cheops Pyramid',
    description: 'Construct the tiered Great Pyramid along the Nile to claim Pharaoh’s Blessing (+3 VP) and avoid Pharaoh’s Curse (-2 VP).',
    defaultVpTarget: 12,
    recommendedMaps: ['historical_frontier'],
    defaultMap: 'historical_frontier',
    incompatibleAddons: {
      oil_springs: 'Historical scenarios cannot be combined with Oil Springs.',
    },
  },
  historical_great_wall: {
    id: 'historical_great_wall',
    name: 'Historical: The Great Wall',
    shortName: 'The Great Wall',
    description: 'Fortify 4 northern Wall Sections against advancing Steppe Raiders while competing for Top Wall Builder (+2 VP).',
    defaultVpTarget: 12,
    recommendedMaps: ['historical_frontier'],
    defaultMap: 'historical_frontier',
    incompatibleAddons: {
      oil_springs: 'Historical scenarios cannot be combined with Oil Springs.',
    },
  },
  new_energies: {
    id: 'new_energies',
    name: 'Catan: New Energies',
    shortName: 'New Energies',
    description: 'Build cheap Fossil Power Plants or clean Renewable Plants while managing the Global Pollution Meter—climate collapse crowns the cleanest builder!',
    defaultVpTarget: 10,
    recommendedMaps: ['new_energies_peninsula'],
    defaultMap: 'new_energies_peninsula',
    incompatibleAddons: {
      oil_springs: 'New Energies has its own Fossil/Renewable pollution system.',
      fishermen: 'New Energies uses its dedicated Peninsula grid.',
    },
  },
};

export const ADDON_METADATA: Record<AddonId, AddonMetadata> = {
  five_six_player: {
    id: 'five_six_player',
    name: '5–6 Player Extension',
    description: 'Expands supplies, supports 5–6 seats, and adds the Special Building Phase after every turn.',
  },
  harbormaster: {
    id: 'harbormaster',
    name: 'Harbormaster',
    description: 'Awards +2 VP for 3+ Harbor Points (Settlement on port = 1 pt, City on port = 2 pts).',
    vpAdjustment: 1,
  },
  fishermen: {
    id: 'fishermen',
    name: 'Fishermen of Catan',
    description: 'Adds coastal Fishing Shoals, Central Lake, Fish Tokens (2–7 fish perks), and the Old Boot.',
  },
  balanced_event_deck: {
    id: 'balanced_event_deck',
    name: 'Balanced Event Deck',
    description: 'Replaces 2d6 with an exact-probability 36-card Event Deck featuring Catan mini-events.',
  },
  oil_springs: {
    id: 'oil_springs',
    name: 'Oil Springs',
    description: 'Adds Oil Fields: burn Oil for 2 resources or a Metropolis, or Sequester Oil to prevent Coastal Floods.',
    vpAdjustment: 1,
  },
  frenemies: {
    id: 'frenemies',
    name: 'Frenemies of Catan',
    description: 'Earn Guild Favor Tokens for gifting resources, connecting roads, or merciful Robber moves.',
  },
  friendly_robber: {
    id: 'friendly_robber',
    name: 'Friendly Robber',
    description: 'House rule: the Robber or Pirate cannot be placed on a hex touching any player with ≤ 2 VP.',
  },
};

export function getAddonCompatibility(
  mode: PrimaryModeId,
  activeAddons: AddonId[],
  candidate: AddonId
): { compatible: boolean; reason?: string } {
  const modeMeta = PRIMARY_MODES[mode];
  const modeBlock = modeMeta.incompatibleAddons[candidate];
  if (modeBlock) {
    return { compatible: false, reason: modeBlock };
  }
  const candMeta = ADDON_METADATA[candidate];
  for (const active of activeAddons) {
    if (active === candidate) continue;
    const conflictA = candMeta.incompatibleWith?.[active];
    if (conflictA) return { compatible: false, reason: conflictA };
    const conflictB = ADDON_METADATA[active].incompatibleWith?.[candidate];
    if (conflictB) return { compatible: false, reason: conflictB };
  }
  return { compatible: true };
}

export function sanitizeAddonsForMode(mode: PrimaryModeId, addons: AddonId[]): AddonId[] {
  const result: AddonId[] = [];
  for (const addon of addons) {
    if (getAddonCompatibility(mode, result, addon).compatible) {
      result.push(addon);
    }
  }
  return result;
}

export function getRecommendedVpTarget(mode: PrimaryModeId, addons: AddonId[]): number {
  let vp = PRIMARY_MODES[mode].defaultVpTarget;
  for (const addon of addons) {
    vp += ADDON_METADATA[addon].vpAdjustment ?? 0;
  }
  return vp;
}

export function getRecommendedMapForConfig(mode: PrimaryModeId, addons: AddonId[], seatCount: number): MapId {
  if (mode === 'classic' || mode === 'cities_and_knights') {
    if (addons.includes('five_six_player') || seatCount >= 5) {
      return 'grand_island';
    }
    return 'classic_island';
  }
  return PRIMARY_MODES[mode].defaultMap;
}

export function hasAddon(config: GameConfig, addon: AddonId): boolean {
  return config.addons.includes(addon);
}

export function isCitiesAndKnights(config: GameConfig): boolean {
  return config.mode === 'cities_and_knights' || config.mode === 'seafarers_ck';
}

export function isSeafarers(config: GameConfig): boolean {
  return config.mode === 'seafarers' || config.mode === 'seafarers_ck';
}
