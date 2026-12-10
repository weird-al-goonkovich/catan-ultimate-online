import type { ExpansionModule } from '../types/expansion.js';
import type { AddonId, GameConfig, PrimaryModeId } from '../types/lobby.js';

const moduleRegistry = new Map<PrimaryModeId | AddonId, ExpansionModule>();

export function registerExpansionModule(mod: ExpansionModule): void {
  moduleRegistry.set(mod.id, mod);
}

export function getRegisteredExpansion(id: PrimaryModeId | AddonId): ExpansionModule | undefined {
  return moduleRegistry.get(id);
}

export function getActiveExpansionModules(config: GameConfig): ExpansionModule[] {
  const ids: Array<PrimaryModeId | AddonId> = [];
  if (config.mode === 'seafarers_ck') {
    ids.push('seafarers', 'cities_and_knights');
  } else if (config.mode !== 'classic') {
    ids.push(config.mode);
  }
  for (const addon of config.addons) {
    ids.push(addon);
  }
  const modules: ExpansionModule[] = [];
  for (const id of ids) {
    const mod = moduleRegistry.get(id);
    if (mod) modules.push(mod);
  }
  return modules.sort((a, b) => a.priority - b.priority);
}
