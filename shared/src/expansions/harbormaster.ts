import type { ExpansionModule } from '../types/expansion.js';
import type { GameState } from '../types/game.js';

function computeHarborPoints(state: GameState, playerId: string): number {
  let pts = 0;
  for (const v of Object.values(state.board.vertices)) {
    if (v.building?.ownerId !== playerId || !v.harbor) continue;
    pts += v.building.kind === 'settlement' ? 1 : 2;
  }
  return pts;
}

export function updateHarbormaster(state: GameState): void {
  let bestPts = state.harbormasterPoints;
  let owner = state.harbormasterOwnerId;

  // Verify current holder still has >= 3
  if (owner) {
    const curPts = computeHarborPoints(state, owner);
    if (curPts < 3) {
      owner = null;
      bestPts = 0;
    } else {
      bestPts = curPts;
    }
  }

  for (const p of state.players) {
    const pts = computeHarborPoints(state, p.id);
    if (pts >= 3 && pts > bestPts) {
      bestPts = pts;
      owner = p.id;
    }
  }

  state.harbormasterOwnerId = owner;
  state.harbormasterPoints = bestPts;
}

export const harbormasterModule: ExpansionModule = {
  id: 'harbormaster',
  name: 'Harbormaster',
  priority: 40,

  computeVictoryPoints(state, playerId) {
    updateHarbormaster(state);
    return {
      visible: state.harbormasterOwnerId === playerId ? 2 : 0,
      hidden: 0,
    };
  },
};
