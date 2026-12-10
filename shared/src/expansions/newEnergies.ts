import type { ExpansionModule } from '../types/expansion.js';
import type { GameAction } from '../types/actions.js';
import type { GameState } from '../types/game.js';
import { BUILD_COSTS } from '../engine/engine.js';
import {
  appendLog,
  getActivePlayer,
  getPlayer,
  hasGoods,
  isCommodity,
  payGoodsToBank,
  pickRandomCardFromPlayer,
} from '../engine/helpers.js';

function updateCleanEnergyLeader(state: GameState): void {
  let best = 1; // minimum 2 renewable plants
  let leader: string | null = null;
  for (const p of state.players) {
    if (p.renewablePlantsBuilt > best) {
      best = p.renewablePlantsBuilt;
      leader = p.id;
    }
  }
  state.expansions.cleanEnergyLeaderId = leader;
}

export const newEnergiesModule: ExpansionModule = {
  id: 'new_energies',
  name: 'Catan: New Energies',
  priority: 21,

  setupState(state) {
    state.expansions.globalPollution = 10;
    state.expansions.cleanEnergyLeaderId = null;
  },

  onDiceOrEventRoll(state, roll, rng) {
    // Periodic smog/storm penalty when pollution >= 50 and roll is 7 or 11
    if (state.expansions.globalPollution >= 50 && (roll.sum === 7 || roll.sum === 11)) {
      const maxFossil = Math.max(...state.players.map((p) => p.fossilPlantsBuilt));
      if (maxFossil > 0) {
        for (const p of state.players) {
          if (p.fossilPlantsBuilt === maxFossil) {
            const lost = pickRandomCardFromPlayer(p, rng.next);
            if (lost) {
              if (isCommodity(lost)) { p.commodities[lost] -= 1; state.commodityBank[lost] += 1; }
              else { p.resources[lost] -= 1; state.bank[lost] += 1; }
              appendLog(state, `Pollution Storm penalized ${p.name} (heavy fossil footprint)!`, 'expansion', p.id);
            }
          }
        }
      }
    }
  },

  getLegalActions(state, playerId) {
    if (state.phase !== 'main' || getActivePlayer(state).id !== playerId) return [];
    const player = getPlayer(state, playerId);
    const actions: GameAction[] = [];

    const eligibleVertices = Object.values(state.board.vertices).filter(
      (v) => v.building?.ownerId === playerId && !v.powerPlant
    );

    if (hasGoods(player, BUILD_COSTS.fossil_plant)) {
      for (const v of eligibleVertices) {
        actions.push({ type: 'BUILD_POWER_PLANT', playerId, vertexId: v.id, kind: 'fossil' });
      }
    }
    if (hasGoods(player, BUILD_COSTS.renewable_plant)) {
      for (const v of eligibleVertices) {
        actions.push({ type: 'BUILD_POWER_PLANT', playerId, vertexId: v.id, kind: 'renewable' });
      }
    }
    return actions;
  },

  applyAction(state, action) {
    if (action.type !== 'BUILD_POWER_PLANT') return false;
    const player = getPlayer(state, action.playerId);
    const v = state.board.vertices[action.vertexId];
    if (!v || v.building?.ownerId !== player.id || v.powerPlant) {
      throw new Error('Must build a Power Plant on one of your unpowered Settlements/Cities.');
    }

    const cost = action.kind === 'fossil' ? BUILD_COSTS.fossil_plant : BUILD_COSTS.renewable_plant;
    if (!hasGoods(player, cost)) throw new Error(`Insufficient resources for ${action.kind} Power Plant.`);
    payGoodsToBank(state, player, cost);

    v.powerPlant = { ownerId: player.id, kind: action.kind };

    if (action.kind === 'fossil') {
      player.fossilPlantsBuilt += 1;
      state.expansions.globalPollution = Math.min(100, state.expansions.globalPollution + 14);
      appendLog(
        state,
        `${player.name} built a Fossil Power Plant (Global Pollution: ${state.expansions.globalPollution}%).`,
        'build',
        player.id
      );

      // Climate collapse at 100%: player with lowest fossil footprint (and most renewables) wins!
      if (state.expansions.globalPollution >= 100) {
        const winner = [...state.players].sort((a, b) => {
          if (a.fossilPlantsBuilt !== b.fossilPlantsBuilt) return a.fossilPlantsBuilt - b.fossilPlantsBuilt;
          if (b.renewablePlantsBuilt !== a.renewablePlantsBuilt) return b.renewablePlantsBuilt - a.renewablePlantsBuilt;
          return b.totalVp - a.totalVp;
        })[0];
        state.winnerId = winner.id;
        state.winReason = `Global Pollution reached 100%! ${winner.name} wins with the cleanest energy grid!`;
        state.phase = 'game_over';
      }
    } else {
      player.renewablePlantsBuilt += 1;
      player.cleanEnergyResearchVp += 1;
      state.expansions.globalPollution = Math.max(0, state.expansions.globalPollution - 4);
      updateCleanEnergyLeader(state);
      appendLog(
        state,
        `${player.name} built a Renewable Power Plant (+1 Research VP, Pollution: ${state.expansions.globalPollution}%).`,
        'build',
        player.id
      );
    }

    return true;
  },

  computeVictoryPoints(state, playerId) {
    updateCleanEnergyLeader(state);
    const p = getPlayer(state, playerId);
    let visible = p.cleanEnergyResearchVp;
    if (state.expansions.cleanEnergyLeaderId === playerId) visible += 1;
    return { visible, hidden: 0 };
  },
};
