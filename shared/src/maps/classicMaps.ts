import type { MapDefinition, MapHarborAnchor, MapHexSlot } from '../types/hex.js';
import { registerMap } from '../maps/index.js';

function buildRingSeaBorder(landCoords: Array<[number, number]>): MapHexSlot[] {
  const landSet = new Set(landCoords.map(([q, r]) => `${q},${r}`));
  const seaSet = new Set<string>();
  const dirs = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ];
  const seaSlots: MapHexSlot[] = [];
  for (const [q, r] of landCoords) {
    for (const [dq, dr] of dirs) {
      const nq = q + dq;
      const nr = r + dr;
      const key = `${nq},${nr}`;
      if (!landSet.has(key) && !seaSet.has(key)) {
        seaSet.add(key);
        seaSlots.push({ q: nq, r: nr, zone: 'sea' });
      }
    }
  }
  return seaSlots;
}

// --- MAP 1: CLASSIC ISLAND (19 Land Hexes, 9 Harbors) ---
const classicLandCoords: Array<[number, number]> = [];
for (let q = -2; q <= 2; q++) {
  for (let r = -2; r <= 2; r++) {
    if (Math.abs(q + r) <= 2) {
      classicLandCoords.push([q, r]);
    }
  }
}

const classicHarbors: MapHarborAnchor[] = [
  { seaQ: 0, seaR: -3, landQ: 0, landR: -2, harborType: 'generic' },
  { seaQ: 2, seaR: -3, landQ: 1, landR: -2, harborType: 'grain' },
  { seaQ: 3, seaR: -2, landQ: 2, landR: -1, harborType: 'ore' },
  { seaQ: 3, seaR: 0, landQ: 2, landR: 0, harborType: 'generic' },
  { seaQ: 1, seaR: 2, landQ: 1, landR: 1, harborType: 'wool' },
  { seaQ: -1, seaR: 3, landQ: 0, landR: 2, harborType: 'generic' },
  { seaQ: -3, seaR: 3, landQ: -2, landR: 2, harborType: 'generic' },
  { seaQ: -3, seaR: 1, landQ: -2, landR: 1, harborType: 'brick' },
  { seaQ: -2, seaR: -1, landQ: -1, landR: -1, harborType: 'wood' },
];
// Fix harbor #9 so seaQ=-2,seaR=-1 is actually on the outer sea ring!
// Wait: (-2,-1) has |q+r|=3 -> it IS on the radius-3 sea ring, adjacent to (-1,-1) (wait: (-2,-1) + (1,0) = (-1,-1) which has |q+r|=2 -> land!).
// Check all 9 harbors: each sea hex has radius 3 and is adjacent to its land hex (radius 2).
// Let's verify #5: sea (1,2) has |q+r|=3, land (1,1) has |q+r|=2, diff (0,-1) -> adjacent!
// #2: sea (2,-3) has max(2,3,1)=3, land (1,-2) has max(1,2,1)=2, diff (-1,1) -> adjacent!
// #3: sea (3,-2) has max(3,2,1)=3, land (2,-1) has max(2,1,1)=2, diff (-1,1) -> adjacent!
// All 9 are exact radius-3 sea hexes adjacent to radius-2 land hexes!

export const CLASSIC_ISLAND_MAP: MapDefinition = {
  id: 'classic_island',
  name: 'Classic Island',
  subtitle: '3–4 Players • 19 Land Hexes',
  description: 'The iconic hexagonal Catan island ringed by 9 harbors.',
  recommendedPlayers: [3, 4],
  defaultVpTarget: 10,
  supportedModes: ['classic', 'cities_and_knights'],
  hexSlots: [
    ...classicLandCoords.map(([q, r]): MapHexSlot => ({ q, r, zone: 'land', islandId: 1 })),
    ...buildRingSeaBorder(classicLandCoords),
  ],
  harbors: classicHarbors,
  terrainPool: {
    forest: 4,
    pasture: 4,
    fields: 4,
    hills: 3,
    mountains: 3,
    desert: 1,
  },
  numberPool: [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11],
};

// --- MAP 2: GRAND ISLAND (5-6 Players, 30 Land Hexes, 11 Harbors) ---
// Rows of 3, 4, 5, 6, 5, 4, 3 hexes = 30 land hexes
const grandLandCoords: Array<[number, number]> = [];
const grandRows: Array<{ r: number; qMin: number; qMax: number }> = [
  { r: -3, qMin: 0, qMax: 2 },   // 3
  { r: -2, qMin: -1, qMax: 2 },  // 4
  { r: -1, qMin: -2, qMax: 2 },  // 5
  { r: 0, qMin: -3, qMax: 2 },   // 6
  { r: 1, qMin: -3, qMax: 1 },   // 5
  { r: 2, qMin: -3, qMax: 0 },   // 4
  { r: 3, qMin: -3, qMax: -1 },  // 3
];
for (const row of grandRows) {
  for (let q = row.qMin; q <= row.qMax; q++) {
    grandLandCoords.push([q, row.r]);
  }
}

const grandHarbors: MapHarborAnchor[] = [
  { seaQ: 0, seaR: -4, landQ: 0, landR: -3, harborType: 'generic' },
  { seaQ: 2, seaR: -4, landQ: 2, landR: -3, harborType: 'wool' },
  { seaQ: 3, seaR: -3, landQ: 2, landR: -2, harborType: 'generic' },
  { seaQ: 3, seaR: -1, landQ: 2, landR: -1, harborType: 'ore' },
  { seaQ: 3, seaR: 0, landQ: 2, landR: 0, harborType: 'grain' },
  { seaQ: 2, seaR: 1, landQ: 1, landR: 1, harborType: 'generic' },
  { seaQ: 0, seaR: 3, landQ: 0, landR: 2, harborType: 'wool' },
  { seaQ: -2, seaR: 4, landQ: -2, landR: 3, harborType: 'generic' },
  { seaQ: -4, seaR: 3, landQ: -3, landR: 2, harborType: 'brick' },
  { seaQ: -4, seaR: 1, landQ: -3, landR: 1, harborType: 'wood' },
  { seaQ: -3, seaR: -1, landQ: -2, landR: -1, harborType: 'generic' },
];

export const GRAND_ISLAND_MAP: MapDefinition = {
  id: 'grand_island',
  name: 'Grand Island',
  subtitle: '5–6 Players • 30 Land Hexes',
  description: 'Expanded 30-hex mainland with 11 harbors and 5–6P supplies.',
  recommendedPlayers: [5, 6],
  defaultVpTarget: 10,
  supportedModes: ['classic', 'cities_and_knights'],
  hexSlots: [
    ...grandLandCoords.map(([q, r]): MapHexSlot => ({ q, r, zone: 'land', islandId: 1 })),
    ...buildRingSeaBorder(grandLandCoords),
  ],
  harbors: grandHarbors,
  terrainPool: {
    forest: 6,
    pasture: 6,
    fields: 6,
    hills: 5,
    mountains: 5,
    desert: 2,
  },
  numberPool: [
    2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6,
    8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12,
  ],
};

export function registerClassicMaps(): void {
  registerMap(CLASSIC_ISLAND_MAP);
  registerMap(GRAND_ISLAND_MAP);
}
