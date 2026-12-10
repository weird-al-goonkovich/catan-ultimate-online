import type { TerrainType } from '@catan/shared';

export const TERRAIN_ASSET_PATHS: Partial<Record<TerrainType, string>> = {
  forest: '/assets/hexes/forest.png',
  hills: '/assets/hexes/hills.png',
  pasture: '/assets/hexes/pasture.png',
  fields: '/assets/hexes/fields.png',
  mountains: '/assets/hexes/mountains.png',
  desert: '/assets/hexes/desert.png',
  gold_field: '/assets/hexes/gold_field.png',
  oil_field: '/assets/hexes/oil_field.png',
  fog: '/assets/hexes/fog_tile.png',
  lake: '/assets/hexes/lake_hex.png',
  pirate_lair: '/assets/hexes/pirate_lair.png',
  spice_hex: '/assets/hexes/spice_hex.png',
};

export const TERRAIN_FALLBACK_COLORS: Record<TerrainType, string> = {
  forest: '#2d5a34',
  hills: '#b45334',
  pasture: '#6da34d',
  fields: '#d9a838',
  mountains: '#64707d',
  desert: '#d9b578',
  sea: '#195a73',
  gold_field: '#c9a63b',
  oil_field: '#5c4d3e',
  fog: '#7fa8b2',
  lake: '#2b86b0',
  pirate_lair: '#3a4654',
  spice_hex: '#8a9c46',
};

const imageCache = new Map<string, HTMLImageElement>();

export function loadImage(src: string, onLoad?: () => void): HTMLImageElement | null {
  if (typeof window === 'undefined') return null;
  const cached = imageCache.get(src);
  if (cached) {
    return cached.complete && cached.naturalWidth > 0 ? cached : null;
  }
  const img = new Image();
  img.src = src;
  img.onload = () => onLoad?.();
  imageCache.set(src, img);
  return null;
}

export function preloadBoardAssets(onReady: () => void): void {
  const paths = [
    ...Object.values(TERRAIN_ASSET_PATHS).filter((p): p is string => Boolean(p)),
    '/assets/table/wood_table.png',
  ];
  let loaded = 0;
  for (const p of paths) {
    const img = loadImage(p, () => {
      loaded++;
      if (loaded >= paths.length || loaded % 3 === 0) onReady();
    });
    if (img) loaded++;
  }
  if (loaded >= paths.length) onReady();
}
