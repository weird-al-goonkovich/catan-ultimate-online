import type { MapDefinition, MapHarborAnchor, MapHexSlot, TerrainType } from '../types/hex.js';
import { registerMap } from '../maps/index.js';

function fillSeaBox(
  qMin: number,
  qMax: number,
  rMin: number,
  rMax: number,
  existing: MapHexSlot[]
): MapHexSlot[] {
  const map = new Map<string, MapHexSlot>();
  for (const s of existing) map.set(`${s.q},${s.r}`, s);
  for (let r = rMin; r <= rMax; r++) {
    for (let q = qMin; q <= qMax; q++) {
      // Keep axial hexes roughly centered horizontally
      const xOff = q + Math.floor(r / 2);
      if (xOff < qMin || xOff > qMax) continue;
      const key = `${q},${r}`;
      if (!map.has(key)) {
        map.set(key, { q, r, zone: 'sea' });
      }
    }
  }
  return Array.from(map.values());
}

// --- MAP 3: HEADING FOR NEW SHORES (Seafarers, 3-4P, Main Island + Gold Treasure Islands) ---
const newShoresSlots: MapHexSlot[] = [
  // Main Island (islandId: 1) — 14 land hexes on the left/center
  { q: -2, r: -1, zone: 'land', islandId: 1 },
  { q: -1, r: -1, zone: 'land', islandId: 1 },
  { q: 0, r: -1, zone: 'land', islandId: 1 },
  { q: -3, r: 0, zone: 'land', islandId: 1 },
  { q: -2, r: 0, zone: 'land', islandId: 1 },
  { q: -1, r: 0, zone: 'land', islandId: 1 },
  { q: 0, r: 0, zone: 'land', islandId: 1 },
  { q: -3, r: 1, zone: 'land', islandId: 1 },
  { q: -2, r: 1, zone: 'land', islandId: 1 },
  { q: -1, r: 1, zone: 'land', islandId: 1 },
  { q: -2, r: 2, zone: 'land', islandId: 1 },
  { q: -1, r: 2, zone: 'land', islandId: 1 },
  { q: -1, r: -2, zone: 'land', islandId: 1 },
  { q: 0, r: -2, zone: 'land', islandId: 1 },
  // Outer Treasure Island North-East (islandId: 2)
  { q: 2, r: -2, zone: 'gold', islandId: 2, fixedNumber: 6 },
  { q: 3, r: -2, zone: 'land', islandId: 2 },
  // Outer Treasure Island East (islandId: 3)
  { q: 2, r: 0, zone: 'gold', islandId: 3, fixedNumber: 8 },
  { q: 2, r: 1, zone: 'land', islandId: 3 },
  // Outer Treasure Island South (islandId: 4)
  { q: 0, r: 2, zone: 'land', islandId: 4 },
  { q: 1, r: 2, zone: 'gold', islandId: 4, fixedNumber: 5 },
];

export const HEADING_FOR_NEW_SHORES_MAP: MapDefinition = {
  id: 'heading_for_new_shores',
  name: 'Heading for New Shores',
  subtitle: 'Seafarers • 3–4 Players',
  description: 'Main island surrounded by sea lanes and outer Gold Field treasure islands (+2 VP per foreign island).',
  recommendedPlayers: [3, 4],
  defaultVpTarget: 13,
  supportedModes: ['seafarers', 'seafarers_ck'],
  foreignIslandBonusVp: 2,
  hexSlots: fillSeaBox(-4, 4, -3, 3, newShoresSlots),
  harbors: [
    { seaQ: -2, seaR: -2, landQ: -1, landR: -2, harborType: 'wood' },
    { seaQ: 1, seaR: -2, landQ: 0, landR: -2, harborType: 'wool' },
    { seaQ: 1, seaR: 0, landQ: 0, landR: 0, harborType: 'generic' },
    { seaQ: -4, seaR: 1, landQ: -3, landR: 1, harborType: 'brick' },
    { seaQ: -3, seaR: 2, landQ: -2, landR: 2, harborType: 'grain' },
    { seaQ: -1, seaR: 3, landQ: -1, landR: 2, harborType: 'ore' },
    { seaQ: 0, seaR: 1, landQ: -1, landR: 1, harborType: 'generic' },
  ],
  terrainPool: { forest: 4, pasture: 4, fields: 4, hills: 3, mountains: 3, desert: 1 },
  numberPool: [4, 5, 6, 8, 9, 10, 3, 11, 2, 12, 5, 9, 4, 10, 3, 11, 6, 8],
};

// --- MAP 4: THE FOUR ISLANDS (Seafarers, 3-4P) ---
const fourIslandsSlots: MapHexSlot[] = [
  // NW Island (islandId: 1)
  { q: -2, r: -2, zone: 'land', islandId: 1 },
  { q: -1, r: -2, zone: 'land', islandId: 1 },
  { q: -2, r: -1, zone: 'land', islandId: 1 },
  { q: -1, r: -1, zone: 'land', islandId: 1 },
  { q: -3, r: -1, zone: 'land', islandId: 1 },
  // NE Island (islandId: 2)
  { q: 2, r: -2, zone: 'land', islandId: 2 },
  { q: 3, r: -2, zone: 'land', islandId: 2 },
  { q: 1, r: -1, zone: 'land', islandId: 2 },
  { q: 2, r: -1, zone: 'land', islandId: 2 },
  { q: 2, r: 0, zone: 'gold', islandId: 2, fixedNumber: 5 },
  // SW Island (islandId: 3)
  { q: -3, r: 1, zone: 'land', islandId: 3 },
  { q: -2, r: 1, zone: 'land', islandId: 3 },
  { q: -3, r: 2, zone: 'land', islandId: 3 },
  { q: -2, r: 2, zone: 'land', islandId: 3 },
  { q: -1, r: 2, zone: 'land', islandId: 3 },
  // SE Island (islandId: 4)
  { q: 1, r: 1, zone: 'land', islandId: 4 },
  { q: 2, r: 1, zone: 'land', islandId: 4 },
  { q: 0, r: 2, zone: 'land', islandId: 4 },
  { q: 1, r: 2, zone: 'land', islandId: 4 },
  { q: 1, r: 3, zone: 'gold', islandId: 4, fixedNumber: 9 },
];

export const FOUR_ISLANDS_MAP: MapDefinition = {
  id: 'four_islands',
  name: 'The Four Islands',
  subtitle: 'Seafarers • 3–4 Players',
  description: 'Four distinct islands separated by navigable straits. Settle foreign shores for +2 VP each!',
  recommendedPlayers: [3, 4],
  defaultVpTarget: 12,
  supportedModes: ['seafarers', 'seafarers_ck'],
  foreignIslandBonusVp: 2,
  hexSlots: fillSeaBox(-4, 4, -3, 3, fourIslandsSlots),
  harbors: [
    { seaQ: 0, seaR: -2, landQ: -1, landR: -2, harborType: 'wood' },
    { seaQ: 0, seaR: -1, landQ: 1, landR: -1, harborType: 'wool' },
    { seaQ: -1, seaR: 0, landQ: -1, landR: -1, harborType: 'generic' },
    { seaQ: 0, seaR: 1, landQ: 1, landR: 1, harborType: 'ore' },
    { seaQ: -1, seaR: 1, landQ: -2, landR: 1, harborType: 'brick' },
    { seaQ: 0, seaR: 0, landQ: 1, landR: -1, harborType: 'grain' },
  ],
  terrainPool: { forest: 4, pasture: 4, fields: 4, hills: 3, mountains: 3 },
  numberPool: [5, 6, 8, 9, 4, 10, 3, 11, 2, 12, 4, 5, 6, 8, 9, 10, 3, 11],
};

// --- MAP 5: THE FOG ARCHIPELAGO (Seafarers, 3-4P, Dense Unexplored Fog Ring) ---
const fogArchipelagoSlots: MapHexSlot[] = [
  // Starter Western Peninsula (islandId: 1) — 11 hexes
  { q: -3, r: 0, zone: 'land', islandId: 1 },
  { q: -2, r: 0, zone: 'land', islandId: 1 },
  { q: -2, r: -1, zone: 'land', islandId: 1 },
  { q: -1, r: -1, zone: 'land', islandId: 1 },
  { q: -2, r: 1, zone: 'land', islandId: 1 },
  { q: -1, r: 1, zone: 'land', islandId: 1 },
  { q: -1, r: 0, zone: 'land', islandId: 1 },
  { q: -3, r: 1, zone: 'land', islandId: 1 },
  { q: -2, r: 2, zone: 'land', islandId: 1 },
  { q: -1, r: -2, zone: 'land', islandId: 1 },
  { q: 0, r: -2, zone: 'land', islandId: 1 },
  // Dense Unexplored Fog Ring (12 fog hexes across center/east)
  { q: 1, r: -2, zone: 'fog', islandId: 2 },
  { q: 2, r: -2, zone: 'fog', islandId: 2 },
  { q: 0, r: -1, zone: 'fog', islandId: 2 },
  { q: 1, r: -1, zone: 'fog', islandId: 2 },
  { q: 2, r: -1, zone: 'fog', islandId: 2 },
  { q: 1, r: 0, zone: 'fog', islandId: 2 },
  { q: 2, r: 0, zone: 'fog', islandId: 2 },
  { q: 0, r: 1, zone: 'fog', islandId: 2 },
  { q: 1, r: 1, zone: 'fog', islandId: 2 },
  { q: 2, r: 1, zone: 'fog', islandId: 2 },
  { q: 0, r: 2, zone: 'fog', islandId: 2 },
  { q: 1, r: 2, zone: 'fog', islandId: 2 },
];

const fogPool: Array<{ terrain: TerrainType; numberToken: number | null }> = [
  { terrain: 'gold_field', numberToken: 6 },
  { terrain: 'gold_field', numberToken: 8 },
  { terrain: 'forest', numberToken: 5 },
  { terrain: 'hills', numberToken: 9 },
  { terrain: 'mountains', numberToken: 4 },
  { terrain: 'fields', numberToken: 10 },
  { terrain: 'pasture', numberToken: 3 },
  { terrain: 'forest', numberToken: 11 },
  { terrain: 'sea', numberToken: null },
  { terrain: 'sea', numberToken: null },
  { terrain: 'sea', numberToken: null },
  { terrain: 'sea', numberToken: null },
];

export const FOG_ARCHIPELAGO_MAP: MapDefinition = {
  id: 'fog_archipelago',
  name: 'The Fog Archipelago',
  subtitle: 'Seafarers • 3–4 Players',
  description: 'Build roads and ships into swirling Fog Hexes to reveal uncharted islands and Gold Fields.',
  recommendedPlayers: [3, 4],
  defaultVpTarget: 12,
  supportedModes: ['seafarers', 'seafarers_ck'],
  foreignIslandBonusVp: 2,
  hexSlots: fillSeaBox(-4, 3, -3, 3, fogArchipelagoSlots),
  harbors: [
    { seaQ: -2, seaR: -2, landQ: -1, landR: -2, harborType: 'wood' },
    { seaQ: -4, seaR: 1, landQ: -3, landR: 1, harborType: 'brick' },
    { seaQ: -3, seaR: 2, landQ: -2, landR: 2, harborType: 'wool' },
    { seaQ: -1, seaR: 2, landQ: -1, landR: 1, harborType: 'grain' },
    { seaQ: 0, seaR: 0, landQ: -1, landR: 0, harborType: 'generic' },
  ],
  terrainPool: { forest: 3, pasture: 2, fields: 2, hills: 2, mountains: 2 },
  numberPool: [5, 6, 8, 9, 4, 10, 3, 11, 2, 12, 5],
  fogPool,
};

// --- MAP 6: THE TWIN CONTINENTS (3-6P, Strategic Strait) ---
const twinContinentsSlots: MapHexSlot[] = [
  // West Continent (islandId: 1) — 12 hexes
  { q: -2, r: -2, zone: 'land', islandId: 1 },
  { q: -1, r: -2, zone: 'land', islandId: 1 },
  { q: -3, r: -1, zone: 'land', islandId: 1 },
  { q: -2, r: -1, zone: 'land', islandId: 1 },
  { q: -1, r: -1, zone: 'land', islandId: 1 },
  { q: -3, r: 0, zone: 'land', islandId: 1 },
  { q: -2, r: 0, zone: 'land', islandId: 1 },
  { q: -1, r: 0, zone: 'land', islandId: 1 },
  { q: -3, r: 1, zone: 'land', islandId: 1 },
  { q: -2, r: 1, zone: 'land', islandId: 1 },
  { q: -2, r: 2, zone: 'land', islandId: 1 },
  { q: -1, r: 2, zone: 'land', islandId: 1 },
  // East Continent (islandId: 2) — 12 hexes
  { q: 1, r: -2, zone: 'land', islandId: 2 },
  { q: 2, r: -2, zone: 'land', islandId: 2 },
  { q: 1, r: -1, zone: 'land', islandId: 2 },
  { q: 2, r: -1, zone: 'land', islandId: 2 },
  { q: 3, r: -1, zone: 'land', islandId: 2 },
  { q: 1, r: 0, zone: 'land', islandId: 2 },
  { q: 2, r: 0, zone: 'land', islandId: 2 },
  { q: 3, r: 0, zone: 'land', islandId: 2 },
  { q: 1, r: 1, zone: 'land', islandId: 2 },
  { q: 2, r: 1, zone: 'land', islandId: 2 },
  { q: 0, r: 2, zone: 'land', islandId: 2 },
  { q: 1, r: 2, zone: 'land', islandId: 2 },
];

export const TWIN_CONTINENTS_MAP: MapDefinition = {
  id: 'twin_continents',
  name: 'The Twin Continents',
  subtitle: '3–6 Players • Strategic Strait',
  description: 'Two rich continents separated by a contested sea strait—ideal for Seafarers, C&K, or Oil Springs.',
  recommendedPlayers: [3, 6],
  defaultVpTarget: 12,
  supportedModes: ['classic', 'seafarers', 'cities_and_knights', 'seafarers_ck'],
  foreignIslandBonusVp: 2,
  hexSlots: fillSeaBox(-4, 4, -3, 3, twinContinentsSlots),
  harbors: [
    { seaQ: 0, seaR: -2, landQ: -1, landR: -2, harborType: 'wood' },
    { seaQ: 0, seaR: -1, landQ: 1, landR: -1, harborType: 'ore' },
    { seaQ: 0, seaR: 0, landQ: -1, landR: 0, harborType: 'generic' },
    { seaQ: 0, seaR: 1, landQ: 1, landR: 1, harborType: 'grain' },
    { seaQ: -4, seaR: 0, landQ: -3, landR: 0, harborType: 'brick' },
    { seaQ: 4, seaR: -1, landQ: 3, landR: -1, harborType: 'wool' },
    { seaQ: -3, seaR: 2, landQ: -2, landR: 2, harborType: 'generic' },
    { seaQ: 2, seaR: 2, landQ: 1, landR: 2, harborType: 'generic' },
  ],
  terrainPool: { forest: 5, pasture: 5, fields: 5, hills: 4, mountains: 4, desert: 1 },
  numberPool: [
    2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6,
    8, 8, 8, 9, 9, 9, 10, 10, 11, 11, 12, 4,
  ],
};

export function registerSeafarersMaps(): void {
  registerMap(HEADING_FOR_NEW_SHORES_MAP);
  registerMap(FOUR_ISLANDS_MAP);
  registerMap(FOG_ARCHIPELAGO_MAP);
  registerMap(TWIN_CONTINENTS_MAP);
}
