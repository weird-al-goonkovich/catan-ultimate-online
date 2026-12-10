import type { DeterministicRng } from '../types/expansion.js';

export interface StatefulRng extends DeterministicRng {
  getState(): number;
}

/**
 * Mulberry32 deterministic PRNG so GameState is 100% reproducible and JSON-serializable.
 */
export function createRng(initialSeed: number): StatefulRng {
  let state = (initialSeed >>> 0) || 0x9e3779b9;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    if (max <= min) return min;
    return min + Math.floor(next() * (max - min + 1));
  };

  const shuffle = <T>(items: T[]): T[] => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  };

  return {
    next,
    int,
    shuffle,
    getState: () => state,
  };
}
