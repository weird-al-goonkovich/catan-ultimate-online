import type {
  BoardState,
  Edge,
  HarborType,
  HexTile,
  MapDefinition,
  TerrainType,
  Vertex,
} from '../types/hex.js';
import type { BoardLayoutMode } from '../types/lobby.js';
import type { DeterministicRng } from '../types/expansion.js';

const SQRT3 = Math.sqrt(3);

export const AXIAL_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

export function hexIdFromAxial(q: number, r: number): string {
  return `h_${q}_${r}`;
}

export function axialToPixel(q: number, r: number, radius = 1): { x: number; y: number } {
  return {
    x: radius * SQRT3 * (q + r / 2),
    y: radius * 1.5 * r,
  };
}

export function isLandTerrain(terrain: TerrainType): boolean {
  return terrain !== 'sea' && terrain !== 'fog' && terrain !== 'lake' && terrain !== 'pirate_lair';
}

export function isProducingTerrain(terrain: TerrainType): boolean {
  return (
    terrain === 'forest' ||
    terrain === 'hills' ||
    terrain === 'pasture' ||
    terrain === 'fields' ||
    terrain === 'mountains' ||
    terrain === 'gold_field' ||
    terrain === 'oil_field'
  );
}

export function getPipCount(token: number | null): number {
  if (token == null) return 0;
  if (token === 2 || token === 12) return 1;
  if (token === 3 || token === 11) return 2;
  if (token === 4 || token === 10) return 3;
  if (token === 5 || token === 9) return 4;
  if (token === 6 || token === 8) return 5;
  return 0;
}

export function areHexesAdjacent(a: { q: number; r: number }, b: { q: number; r: number }): boolean {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -(a.q + a.r) - -(b.q + b.r);
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds)) === 1;
}

function makeVertexKey(x: number, y: number): string {
  const rx = Math.round(x * 1000);
  const ry = Math.round(y * 1000);
  return `v_${rx}_${ry}`;
}

function makeEdgeKey(v1: string, v2: string): string {
  return v1 < v2 ? `e_${v1}__${v2}` : `e_${v2}__${v1}`;
}

/**
 * Build canonical deduplicated hex, vertex, and edge graph from a declarative MapDefinition.
 */
export function buildBoardFromMap(
  mapDef: MapDefinition,
  layout: BoardLayoutMode,
  rng: DeterministicRng
): BoardState {
  const hexes: Record<string, HexTile> = {};

  // 1. Assign terrains to dynamic 'land' slots
  const landSlots = mapDef.hexSlots.filter((s) => s.zone === 'land' && !s.fixedTerrain);
  const terrainDeck: TerrainType[] = [];
  if (mapDef.terrainPool) {
    for (const [terrain, count] of Object.entries(mapDef.terrainPool)) {
      for (let i = 0; i < (count ?? 0); i++) {
        terrainDeck.push(terrain as TerrainType);
      }
    }
  }
  const fallbackTerrains: TerrainType[] = ['forest', 'hills', 'pasture', 'fields', 'mountains'];
  while (terrainDeck.length < landSlots.length) {
    terrainDeck.push(fallbackTerrains[terrainDeck.length % fallbackTerrains.length]);
  }
  rng.shuffle(terrainDeck);

  let landIdx = 0;
  for (const slot of mapDef.hexSlots) {
    const id = hexIdFromAxial(slot.q, slot.r);
    let terrain: TerrainType;
    if (slot.fixedTerrain) {
      terrain = slot.fixedTerrain;
    } else if (slot.zone === 'sea') {
      terrain = 'sea';
    } else if (slot.zone === 'fog') {
      terrain = 'fog';
    } else if (slot.zone === 'gold') {
      terrain = 'gold_field';
    } else if (slot.zone === 'oil') {
      terrain = 'oil_field';
    } else if (slot.zone === 'lake') {
      terrain = 'lake';
    } else if (slot.zone === 'desert') {
      terrain = 'desert';
    } else if (slot.zone === 'pirate_lair') {
      terrain = 'pirate_lair';
    } else if (slot.zone === 'spice') {
      terrain = 'spice_hex';
    } else if (slot.zone === 'home_land') {
      terrain = terrainDeck[landIdx++] ?? 'fields';
    } else {
      terrain = terrainDeck[landIdx++] ?? 'forest';
    }

    hexes[id] = {
      id,
      q: slot.q,
      r: slot.r,
      terrain,
      numberToken: slot.fixedNumber ?? null,
      islandId: slot.islandId ?? (isLandTerrain(terrain) ? 1 : undefined),
      fogRevealed: terrain === 'fog' ? false : undefined,
      fishingNumber: slot.fishingNumber ?? null,
      spiceSacksRemaining: terrain === 'spice_hex' ? 4 : undefined,
      pirateLairCapturedBy: terrain === 'pirate_lair' ? null : undefined,
    };
  }

  // 2. Assign number tokens to producing hexes that don't have fixedNumber
  const dynamicNumberHexes = Object.values(hexes).filter(
    (h) => isProducingTerrain(h.terrain) && h.numberToken === null
  );

  const numbers: number[] = mapDef.numberPool
    ? [...mapDef.numberPool]
    : [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];

  while (numbers.length < dynamicNumberHexes.length) {
    const cycle = [4, 5, 6, 8, 9, 10, 3, 11, 2, 12];
    numbers.push(cycle[numbers.length % cycle.length]);
  }
  const tokensToPlace = numbers.slice(0, dynamicNumberHexes.length);

  if (layout === 'official_spiral') {
    // Sort by ring radius descending, then clockwise angle
    dynamicNumberHexes.sort((a, b) => {
      const ra = Math.max(Math.abs(a.q), Math.abs(a.r), Math.abs(a.q + a.r));
      const rb = Math.max(Math.abs(b.q), Math.abs(b.r), Math.abs(b.q + b.r));
      if (ra !== rb) return rb - ra;
      const pa = axialToPixel(a.q, a.r);
      const pb = axialToPixel(b.q, b.r);
      return Math.atan2(pa.y, pa.x) - Math.atan2(pb.y, pb.x);
    });
    for (let i = 0; i < dynamicNumberHexes.length; i++) {
      dynamicNumberHexes[i].numberToken = tokensToPlace[i];
    }
  } else {
    rng.shuffle(tokensToPlace);
    for (let i = 0; i < dynamicNumberHexes.length; i++) {
      dynamicNumberHexes[i].numberToken = tokensToPlace[i];
    }
    // Strictly prevent adjacent 6/8 hexes in balanced_random layout
    enforceNoAdjacentRedNumbers(dynamicNumberHexes, rng);
  }

  // 3. Build canonical deduplicated vertices & edges
  const vertices: Record<string, Vertex> = {};
  const edges: Record<string, Edge> = {};

  for (const hex of Object.values(hexes)) {
    const center = axialToPixel(hex.q, hex.r, 1);
    const cornerIds: string[] = [];

    for (let i = 0; i < 6; i++) {
      const angleDeg = 60 * i - 30;
      const angleRad = (Math.PI / 180) * angleDeg;
      const vx = center.x + Math.cos(angleRad);
      const vy = center.y + Math.sin(angleRad);
      const vId = makeVertexKey(vx, vy);
      cornerIds.push(vId);

      if (!vertices[vId]) {
        vertices[vId] = {
          id: vId,
          x: Math.round(vx * 10000) / 10000,
          y: Math.round(vy * 10000) / 10000,
          hexIds: [],
          edgeIds: [],
          adjacentVertexIds: [],
          harbor: null,
          isCoastal: false,
          isLand: false,
          fishingHexIds: [],
          building: null,
          knight: null,
          powerPlant: null,
        };
      }
      if (!vertices[vId].hexIds.includes(hex.id)) {
        vertices[vId].hexIds.push(hex.id);
      }
    }

    for (let i = 0; i < 6; i++) {
      const v1 = cornerIds[i];
      const v2 = cornerIds[(i + 1) % 6];
      const eId = makeEdgeKey(v1, v2);
      if (!edges[eId]) {
        edges[eId] = {
          id: eId,
          v1: v1 < v2 ? v1 : v2,
          v2: v1 < v2 ? v2 : v1,
          hexIds: [],
          isCoastal: false,
          isSea: false,
          isLand: false,
          route: null,
          wallSectionIndex: null,
        };
      }
      if (!edges[eId].hexIds.includes(hex.id)) {
        edges[eId].hexIds.push(hex.id);
      }
      if (!vertices[v1].edgeIds.includes(eId)) vertices[v1].edgeIds.push(eId);
      if (!vertices[v2].edgeIds.includes(eId)) vertices[v2].edgeIds.push(eId);
      if (!vertices[v1].adjacentVertexIds.includes(v2)) vertices[v1].adjacentVertexIds.push(v2);
      if (!vertices[v2].adjacentVertexIds.includes(v1)) vertices[v2].adjacentVertexIds.push(v1);
    }
  }

  // 4. Classify land / coastal / sea on vertices and edges
  reclassifyBoardTopology(hexes, vertices, edges);

  // 5. Assign Harbors
  const harborTypes: HarborType[] = mapDef.harbors.map((h) => h.harborType ?? 'generic');
  const hasAllFixed = mapDef.harbors.every((h) => h.harborType !== undefined);
  if (!hasAllFixed && layout === 'balanced_random') {
    rng.shuffle(harborTypes);
  }
  for (let i = 0; i < mapDef.harbors.length; i++) {
    const anchor = mapDef.harbors[i];
    const seaId = hexIdFromAxial(anchor.seaQ, anchor.seaR);
    const landId = hexIdFromAxial(anchor.landQ, anchor.landR);
    const sharedEdge = Object.values(edges).find(
      (e) => e.hexIds.includes(seaId) && e.hexIds.includes(landId)
    );
    if (sharedEdge) {
      const hType = anchor.harborType ?? harborTypes[i] ?? 'generic';
      vertices[sharedEdge.v1].harbor = hType;
      vertices[sharedEdge.v2].harbor = hType;
    }
  }

  // 6. Place initial Robber on a desert hex (or first non-sea hex)
  const desertHex = Object.values(hexes).find((h) => h.terrain === 'desert');
  const robberHexId = desertHex?.id ?? null;
  if (robberHexId) {
    hexes[robberHexId].hasRobber = true;
  }

  const seaHex = Object.values(hexes).find((h) => h.terrain === 'sea');
  const fogPool = mapDef.fogPool ? rng.shuffle([...mapDef.fogPool]) : [];

  return {
    mapId: mapDef.id,
    hexes,
    vertices,
    edges,
    robberHexId,
    pirateHexId: seaHex?.id ?? null,
    merchantHexId: null,
    merchantOwnerId: null,
    fogPool,
  };
}

export function reclassifyBoardTopology(
  hexes: Record<string, HexTile>,
  vertices: Record<string, Vertex>,
  edges: Record<string, Edge>
): void {
  for (const v of Object.values(vertices)) {
    let hasLand = false;
    let hasWater = false;
    v.fishingHexIds = [];
    for (const hId of v.hexIds) {
      const h = hexes[hId];
      if (!h) continue;
      if (isLandTerrain(h.terrain) && !h.flooded) {
        hasLand = true;
      } else {
        hasWater = true;
      }
      if (h.terrain === 'lake' || h.fishingNumber != null) {
        v.fishingHexIds.push(hId);
      }
    }
    v.isLand = hasLand;
    v.isCoastal = hasLand && hasWater;
  }

  for (const e of Object.values(edges)) {
    let landCount = 0;
    let waterCount = 0;
    for (const hId of e.hexIds) {
      const h = hexes[hId];
      if (!h) continue;
      if (isLandTerrain(h.terrain) && !h.flooded) landCount++;
      else waterCount++;
    }
    e.isLand = landCount > 0;
    e.isCoastal = landCount > 0 && waterCount > 0;
    e.isSea = waterCount > 0;
  }
}

function enforceNoAdjacentRedNumbers(hexList: HexTile[], rng: DeterministicRng): void {
  const isRed = (n: number | null) => n === 6 || n === 8;
  for (let attempt = 0; attempt < 250; attempt++) {
    let conflictHex: HexTile | null = null;
    for (let i = 0; i < hexList.length; i++) {
      if (!isRed(hexList[i].numberToken)) continue;
      for (let j = i + 1; j < hexList.length; j++) {
        if (!isRed(hexList[j].numberToken)) continue;
        if (areHexesAdjacent(hexList[i], hexList[j])) {
          conflictHex = hexList[j];
          break;
        }
      }
      if (conflictHex) break;
    }
    if (!conflictHex) return;

    // Find a non-red hex that has no red neighbors to swap with
    const candidates = hexList.filter((h) => {
      if (isRed(h.numberToken)) return false;
      return !hexList.some(
        (other) => other.id !== conflictHex!.id && isRed(other.numberToken) && areHexesAdjacent(h, other)
      );
    });
    const swapTarget =
      candidates.length > 0
        ? candidates[rng.int(0, candidates.length - 1)]
        : hexList[rng.int(0, hexList.length - 1)];

    const tmp = conflictHex.numberToken;
    conflictHex.numberToken = swapTarget.numberToken;
    swapTarget.numberToken = tmp;
  }
}
