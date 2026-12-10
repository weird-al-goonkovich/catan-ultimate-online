import type { TerrainType } from '@catan/shared';

export const TERRAIN_ASSET_PATHS: Partial<Record<TerrainType, string>> = {
  forest: '/assets/tiles/forest.png',
  hills: '/assets/tiles/hills.png',
  pasture: '/assets/tiles/pasture.png',
  fields: '/assets/tiles/fields.png',
  mountains: '/assets/tiles/mountains.png',
  desert: '/assets/tiles/desert.png',
  gold_field: '/assets/tiles/gold_field.png',
  oil_field: '/assets/tiles/oil_field.png',
  fog: '/assets/tiles/fog_tile.png',
  lake: '/assets/tiles/lake_hex.png',
  pirate_lair: '/assets/tiles/pirate_lair.png',
  spice_hex: '/assets/tiles/spice_hex.png',
};

export const TERRAIN_FALLBACK_COLORS: Record<TerrainType, string> = {
  forest: '#4e9442',
  hills: '#d04e34',
  pasture: '#7ac258',
  fields: '#ecae2a',
  mountains: '#70809c',
  desert: '#e8bc6c',
  sea: '#2a7ea8',
  gold_field: '#f4c02a',
  oil_field: '#5c4d3e',
  fog: '#b0ced8',
  lake: '#60bcda',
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
    '/assets/pieces/dice_1.png',
    '/assets/pieces/dice_2.png',
    '/assets/pieces/dice_3.png',
    '/assets/pieces/dice_4.png',
    '/assets/pieces/dice_5.png',
    '/assets/pieces/dice_6.png',
  ];
  let loaded = 0;
  for (const p of paths) {
    const img = loadImage(p, () => {
      loaded++;
      if (loaded >= paths.length || loaded % 4 === 0) onReady();
    });
    if (img) loaded++;
  }
  if (loaded >= paths.length) onReady();
}
