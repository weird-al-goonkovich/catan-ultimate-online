import type { MapDefinition, MapId } from '../types/hex.js';

export interface MapSummary {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  recommendedPlayers: [number, number];
  defaultVpTarget: number;
}

export const MAP_SUMMARIES: Record<MapId, MapSummary> = {
  classic_island: {
    id: 'classic_island',
    name: 'Classic Island',
    subtitle: '3–4 Players • 19 Land Hexes',
    description: 'The iconic hexagonal Catan island ringed by 9 harbors.',
    recommendedPlayers: [3, 4],
    defaultVpTarget: 10,
  },
  grand_island: {
    id: 'grand_island',
    name: 'Grand Island',
    subtitle: '5–6 Players • 30 Land Hexes',
    description: 'Expanded mainland with 30 terrain hexes and 11 coastal harbors.',
    recommendedPlayers: [5, 6],
    defaultVpTarget: 10,
  },
  heading_for_new_shores: {
    id: 'heading_for_new_shores',
    name: 'Heading for New Shores',
    subtitle: 'Seafarers • 3–4 Players',
    description: 'Main island surrounded by deep sea channels and outer Gold Field treasure islands.',
    recommendedPlayers: [3, 4],
    defaultVpTarget: 13,
  },
  four_islands: {
    id: 'four_islands',
    name: 'The Four Islands',
    subtitle: 'Seafarers • 3–4 Players',
    description: 'Four resource-specialized islands separated by navigable straits.',
    recommendedPlayers: [3, 4],
    defaultVpTarget: 12,
  },
  fog_archipelago: {
    id: 'fog_archipelago',
    name: 'The Fog Archipelago',
    subtitle: 'Seafarers • 3–4 Players',
    description: 'Starter peninsula ringed by unexplored Fog Hexes hiding rich lands and gold.',
    recommendedPlayers: [3, 4],
    defaultVpTarget: 12,
  },
  twin_continents: {
    id: 'twin_continents',
    name: 'The Twin Continents',
    subtitle: '3–6 Players • Strategic Strait',
    description: 'Two land masses divided by a contested sea channel—ideal for Seafarers, C&K, or Oil Springs.',
    recommendedPlayers: [3, 6],
    defaultVpTarget: 12,
  },
  uncharted_sea: {
    id: 'uncharted_sea',
    name: 'The Uncharted Sea',
    subtitle: 'Explorers & Pirates • 3–4 Players',
    description: 'Home Council Island flanked by uncharted Fog seas hiding Pirate Lairs, Spice Islands & Fish Shoals.',
    recommendedPlayers: [3, 4],
    defaultVpTarget: 15,
  },
  historical_frontier: {
    id: 'historical_frontier',
    name: 'Nile & Northern Frontier',
    subtitle: 'Historical Pack • 3–4 Players',
    description: 'Auto-configures for the Valley of the Nile (Cheops) or the fortified Northern Frontier (Great Wall).',
    recommendedPlayers: [3, 4],
    defaultVpTarget: 12,
  },
  new_energies_peninsula: {
    id: 'new_energies_peninsula',
    name: 'New Energies Peninsula',
    subtitle: 'New Energies • 3–4 Players',
    description: 'Modern energy grid balancing coastal industrial hubs with clean wind and solar highlands.',
    recommendedPlayers: [3, 4],
    defaultVpTarget: 10,
  },
};

export const MAP_REGISTRY: Partial<Record<MapId, MapDefinition>> = {};

export function registerMap(def: MapDefinition): void {
  MAP_REGISTRY[def.id] = def;
}

export function getMapDefinition(id: MapId): MapDefinition {
  const def = MAP_REGISTRY[id];
  if (!def) {
    throw new Error(`Map "${id}" is not registered yet.`);
  }
  return def;
}
