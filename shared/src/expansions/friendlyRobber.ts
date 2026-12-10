import type { ExpansionModule } from '../types/expansion.js';

/**
 * Friendly Robber enforcement is checked directly in `isRobberTargetLegal` in engine.ts;
 * this module registers it cleanly in the plugin registry for introspection and HUD badges.
 */
export const friendlyRobberModule: ExpansionModule = {
  id: 'friendly_robber',
  name: 'Friendly Robber',
  priority: 50,
};
