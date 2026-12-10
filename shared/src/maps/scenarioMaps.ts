import type { MapDefinition, MapHexSlot, TerrainType } from '../types/hex.js';
import { registerMap } from '../maps/index.js';

function buildRingSea(land: MapHexSlot[]): MapHexSlot[] {
  const occupied = new Set(land.map((s) => `${s.q},${s.r}`));
  const dirs = [
    [1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1],
  ];
  const sea: MapHexSlot[] = [];
  for (const s of land) {
    for (const [dq, dr] of dirs) {
      const k = `${s.q + dq},${s.r + dr}`;
      if (!occupied.has(k)) {
        occupied.add(k);
        sea.push({ q: s.q + dq, r: s.r + dr, zone: 'sea' });
      }
    }
  }
  return [...land, ...sea];
}

// --- MAP 7: THE UNCHARTED SEA (Explorers & Pirates, 3-4P, 15 VP) ---
const unchartedSlots: MapHexSlot[] = [
  // Central Home Council Island (islandId: 1) — 9 hexes
  { q: 0, r: 0, zone: 'home_land', islandId: 1 },
  { q: 1, r: 0, zone: 'home_land', islandId: 1 },
  { q: -1, r: 0, zone: 'home_land', islandId: 1 },
  { q: 0, r: -1, zone: 'home_land', islandId: 1 },
  { q: 1, r: -1, zone: 'home_land', islandId: 1 },
  { q: -1, r: 1, zone: 'home_land', islandId: 1 },
  { q: 0, r: 1, zone: 'home_land', islandId: 1 },
  { q: -1, r: -1, zone: 'home_land', islandId: 1 },
  { q: 1, r: 1, zone: 'home_land', islandId: 1 },
  // Open navigable sea ring around Home Island (with Fish Shoals)
  { q: -2, r: 0, zone: 'sea', fishingNumber: 5 },
  { q: -2, r: 1, zone: 'sea' },
  { q: -2, r: 2, zone: 'sea' },
  { q: -1, r: 2, zone: 'sea', fishingNumber: 9 },
  { q: 0, r: 2, zone: 'sea' },
  { q: 2, r: -1, zone: 'sea', fishingNumber: 6 },
  { q: 2, r: 0, zone: 'sea' },
  { q: 2, r: -2, zone: 'sea' },
  { q: 1, r: -2, zone: 'sea', fishingNumber: 8 },
  { q: 0, r: -2, zone: 'sea' },
  { q: -1, r: -2, zone: 'sea' },
  // Western & Eastern Uncharted Fog Seas (10 fog hexes)
  { q: -3, r: 0, zone: 'fog', islandId: 2 },
  { q: -3, r: 1, zone: 'fog', islandId: 2 },
  { q: -3, r: 2, zone: 'fog', islandId: 2 },
  { q: -2, r: -1, zone: 'fog', islandId: 2 },
  { q: -2, r: 3, zone: 'fog', islandId: 2 },
  { q: 3, r: -2, zone: 'fog', islandId: 3 },
  { q: 3, r: -1, zone: 'fog', islandId: 3 },
  { q: 3, r: 0, zone: 'fog', islandId: 3 },
  { q: 2, r: 1, zone: 'fog', islandId: 3 },
  { q: 1, r: 2, zone: 'fog', islandId: 3 },
];

const unchartedFogPool: Array<{ terrain: TerrainType; numberToken: number | null }> = [
  { terrain: 'pirate_lair', numberToken: 6 },
  { terrain: 'pirate_lair', numberToken: 8 },
  { terrain: 'pirate_lair', numberToken: 5 },
  { terrain: 'spice_hex', numberToken: 9 },
  { terrain: 'spice_hex', numberToken: 4 },
  { terrain: 'spice_hex', numberToken: 10 },
  { terrain: 'gold_field', numberToken: 6 },
  { terrain: 'forest', numberToken: 5 },
  { terrain: 'mountains', numberToken: 8 },
  { terrain: 'fields', numberToken: 9 },
];

export const UNCHARTED_SEA_MAP: MapDefinition = {
  id: 'uncharted_sea',
  name: 'The Uncharted Sea',
  subtitle: 'Explorers & Pirates • 3–4 Players',
  description: 'Home Council Island flanked by Fog seas hiding Pirate Lairs, Spice Islands & Gold Fields.',
  recommendedPlayers: [3, 4],
  defaultVpTarget: 15,
  supportedModes: ['explorers_and_pirates'],
  hexSlots: buildRingSea(unchartedSlots),
  harbors: [
    { seaQ: -2, seaR: 0, landQ: -1, landR: 0, harborType: 'wood' },
    { seaQ: 2, seaR: 0, landQ: 1, landR: 0, harborType: 'wool' },
    { seaQ: 0, seaR: -2, landQ: 0, landR: -1, harborType: 'grain' },
    { seaQ: 0, seaR: 2, landQ: 0, landR: 1, harborType: 'ore' },
  ],
  terrainPool: { forest: 2, hills: 2, pasture: 2, fields: 2, mountains: 1 },
  numberPool: [4, 5, 6, 8, 9, 10, 3, 11, 5],
  fogPool: unchartedFogPool,
};

// --- MAP 8: NILE & THE NORTHERN FRONTIER (Historical Pack, 3-4P, 12 VP) ---
const historicalCoords: Array<[number, number]> = [];
for (let q = -2; q <= 2; q++) {
  for (let r = -2; r <= 2; r++) {
    if (Math.abs(q + r) <= 2) {
      historicalCoords.push([q, r]);
    }
  }
}

export const HISTORICAL_FRONTIER_MAP: MapDefinition = {
  id: 'historical_frontier',
  name: 'Nile & Northern Frontier',
  subtitle: 'Historical Pack • 3–4 Players',
  description: 'Auto-configures for the Great Pyramid of Cheops along the Nile or the fortified Great Wall frontier.',
  recommendedPlayers: [3, 4],
  defaultVpTarget: 12,
  supportedModes: ['historical_cheops', 'historical_great_wall'],
  hexSlots: buildRingSea(
    historicalCoords.map(([q, r]): MapHexSlot => ({
      q,
      r,
      zone: q === 0 && r === 0 ? 'gold' : 'land',
      islandId: 1,
      fixedNumber: q === 0 && r === 0 ? 6 : undefined,
    }))
  ),
  harbors: [
    { seaQ: 0, seaR: -3, landQ: 0, landR: -2, harborType: 'generic' },
    { seaQ: 3, seaR: -2, landQ: 2, landR: -1, harborType: 'ore' },
    { seaQ: 3, seaR: 0, landQ: 2, landR: 0, harborType: 'grain' },
    { seaQ: -1, seaR: 3, landQ: 0, landR: 2, harborType: 'brick' },
    { seaQ: -3, seaR: 1, landQ: -2, landR: 1, harborType: 'wood' },
    { seaQ: -2, seaR: -1, landQ: -1, landR: -1, harborType: 'wool' },
  ],
  terrainPool: { forest: 4, pasture: 3, fields: 4, hills: 4, mountains: 3 },
  numberPool: [5, 2, 8, 3, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11, 4],
};

// --- MAP 9: NEW ENERGIES PENINSULA (New Energies, 3-4P, 10 VP) ---
const newEnergiesCoords: Array<[number, number]> = [];
for (let q = -2; q <= 2; q++) {
  for (let r = -2; r <= 2; r++) {
    if (Math.abs(q + r) <= 2) {
      newEnergiesCoords.push([q, r]);
    }
  }
}

export const NEW_ENERGIES_PENINSULA_MAP: MapDefinition = {
  id: 'new_energies_peninsula',
  name: 'New Energies Peninsula',
  subtitle: 'New Energies • 3–4 Players',
  description: 'Modern energy grid balancing coastal industrial hubs with clean wind and solar highland corridors.',
  recommendedPlayers: [3, 4],
  defaultVpTarget: 10,
  supportedModes: ['new_energies'],
  hexSlots: buildRingSea(
    newEnergiesCoords.map(([q, r]): MapHexSlot => ({
      q,
      r,
      zone: 'land',
      islandId: 1,
    }))
  ),
  harbors: [
    { seaQ: 0, seaR: -3, landQ: 0, landR: -2, harborType: 'generic' },
    { seaQ: 2, seaR: -3, landQ: 1, landR: -2, harborType: 'ore' },
    { seaQ: 3, seaR: 0, landQ: 2, landR: 0, harborType: 'grain' },
    { seaQ: 1, seaR: 2, landQ: 1, landR: 1, harborType: 'wool' },
    { seaQ: -3, seaR: 3, landQ: -2, landR: 2, harborType: 'brick' },
    { seaQ: -3, seaR: 1, landQ: -2, landR: 1, harborType: 'wood' },
    { seaQ: -2, seaR: -1, landQ: -1, landR: -1, harborType: 'generic' },
  ],
  terrainPool: { forest: 4, pasture: 4, fields: 4, hills: 3, mountains: 4 },
  numberPool: [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11, 5],
};

export function registerScenarioMaps(): void {
  registerMap(UNCHARTED_SEA_MAP);
  registerMap(HISTORICAL_FRONTIER_MAP);
  registerMap(NEW_ENERGIES_PENINSULA_MAP);
}
