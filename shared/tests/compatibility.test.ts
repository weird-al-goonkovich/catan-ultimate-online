import { describe, it, expect } from 'vitest';
import {
  PRIMARY_MODES,
  ADDON_METADATA,
  MAP_SUMMARIES,
  getAddonCompatibility,
  sanitizeAddonsForMode,
  getRecommendedVpTarget,
  getRecommendedMapForConfig,
} from '../src/index.js';

describe('Phase 1: Lobby Compatibility Matrix & Mode Presets', () => {
  it('defines all 8 primary modes, 7 stackable addons, and 9 built-in maps', () => {
    expect(Object.keys(PRIMARY_MODES)).toHaveLength(8);
    expect(Object.keys(ADDON_METADATA)).toHaveLength(7);
    expect(Object.keys(MAP_SUMMARIES)).toHaveLength(9);
  });

  it('blocks Balanced Event Deck when Cities & Knights is active', () => {
    const ckRes = getAddonCompatibility('cities_and_knights', [], 'balanced_event_deck');
    expect(ckRes.compatible).toBe(false);
    expect(ckRes.reason).toContain('Event Die');

    const sfCkRes = getAddonCompatibility('seafarers_ck', [], 'balanced_event_deck');
    expect(sfCkRes.compatible).toBe(false);
  });

  it('sanitizes incompatible addons when switching modes', () => {
    const cleaned = sanitizeAddonsForMode('explorers_and_pirates', [
      'five_six_player',
      'fishermen',
      'oil_springs',
      'frenemies',
      'friendly_robber',
    ]);
    expect(cleaned).toEqual(['frenemies', 'friendly_robber']);
  });

  it('computes recommended VP targets and maps accurately', () => {
    expect(getRecommendedVpTarget('classic', [])).toBe(10);
    expect(getRecommendedVpTarget('classic', ['harbormaster'])).toBe(11);
    expect(getRecommendedVpTarget('cities_and_knights', [])).toBe(13);
    expect(getRecommendedVpTarget('explorers_and_pirates', [])).toBe(15);

    expect(getRecommendedMapForConfig('classic', [], 4)).toBe('classic_island');
    expect(getRecommendedMapForConfig('classic', ['five_six_player'], 6)).toBe('grand_island');
    expect(getRecommendedMapForConfig('new_energies', [], 4)).toBe('new_energies_peninsula');
  });
});
