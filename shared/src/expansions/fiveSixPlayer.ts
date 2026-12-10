import type { ExpansionModule } from '../types/expansion.js';
import { createBaseDevDeck } from '../engine/engine.js';
import { isCitiesAndKnights } from './compatibility.js';
import { createRng } from '../engine/rng.js';

export const fiveSixPlayerModule: ExpansionModule = {
  id: 'five_six_player',
  name: '5–6 Player Extension',
  priority: 10,

  setupState(state, config, rng) {
    state.bank = { wood: 24, brick: 24, wool: 24, grain: 24, ore: 24 };
    if (!isCitiesAndKnights(config)) {
      state.devDeck = createBaseDevDeck(createRng(Math.floor(rng.next() * 2 ** 31)), true);
    }
  },
};
