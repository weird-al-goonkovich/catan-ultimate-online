import type { ExpansionModule } from '../types/expansion.js';
import type { GameAction } from '../types/actions.js';
import type { GameState } from '../types/game.js';
import type { ResourceType } from '../types/resources.js';
import { appendLog, getActivePlayer, getPlayer, payGoodsToBank, pickRandomCardFromPlayer, isCommodity } from '../engine/helpers.js';

const PYRAMID_RESOURCES: readonly ResourceType[] = ['brick', 'ore', 'wood', 'grain'];
const WALL_RESOURCES: readonly ResourceType[] = ['brick', 'ore', 'wood'];

function updateCheopsAwards(state: GameState): void {
  if (state.expansions.pyramidBlocksBuilt === 0) {
    state.expansions.pharaohBlessingOwnerId = null;
    state.expansions.pharaohCurseOwnerId = null;
    return;
  }
  const sorted = [...state.players].sort((a, b) => b.pyramidContributions - a.pyramidContributions);
  const maxC = sorted[0].pyramidContributions;
  const minC = sorted[sorted.length - 1].pyramidContributions;

  const topPlayers = sorted.filter((p) => p.pyramidContributions === maxC);
  const botPlayers = sorted.filter((p) => p.pyramidContributions === minC);

  state.expansions.pharaohBlessingOwnerId = topPlayers.length === 1 && maxC > 0 ? topPlayers[0].id : null;
  state.expansions.pharaohCurseOwnerId = botPlayers.length === 1 && minC < maxC ? botPlayers[0].id : null;
}

export const historicalCheopsModule: ExpansionModule = {
  id: 'historical_cheops',
  name: 'Historical: Great Pyramid of Cheops',
  priority: 22,

  setupState(state) {
    state.expansions.pyramidBlocksBuilt = 0;
    state.expansions.pyramidTotalBlocks = 12;
    state.expansions.pyramidComplete = false;
  },

  getLegalActions(state, playerId) {
    if (state.phase !== 'main' || getActivePlayer(state).id !== playerId) return [];
    if (state.expansions.pyramidComplete) return [];
    const player = getPlayer(state, playerId);
    const actions: GameAction[] = [];
    for (const r of PYRAMID_RESOURCES) {
      if (player.resources[r] > 0) {
        actions.push({ type: 'CONTRIBUTE_PYRAMID', playerId, resource: r });
      }
    }
    return actions;
  },

  applyAction(state, action) {
    if (action.type !== 'CONTRIBUTE_PYRAMID') return false;
    if (state.expansions.pyramidComplete) throw new Error('Great Pyramid is already complete.');
    const player = getPlayer(state, action.playerId);
    if (player.resources[action.resource] <= 0) throw new Error(`No ${action.resource} to contribute.`);

    payGoodsToBank(state, player, { [action.resource]: 1 });
    player.pyramidContributions += 1;
    state.expansions.pyramidBlocksBuilt += 1;
    updateCheopsAwards(state);

    appendLog(
      state,
      `${player.name} contributed 1 ${action.resource} to the Great Pyramid (${state.expansions.pyramidBlocksBuilt}/${state.expansions.pyramidTotalBlocks}).`,
      'expansion',
      player.id
    );

    if (state.expansions.pyramidBlocksBuilt >= state.expansions.pyramidTotalBlocks) {
      state.expansions.pyramidComplete = true;
      appendLog(state, `THE GREAT PYRAMID OF CHEOPS IS COMPLETE! Pharaoh's Blessing & Curse are locked in!`, 'expansion');
    }
    return true;
  },

  computeVictoryPoints(state, playerId) {
    updateCheopsAwards(state);
    let visible = 0;
    if (state.expansions.pharaohBlessingOwnerId === playerId) visible += 3;
    if (state.expansions.pharaohCurseOwnerId === playerId) visible -= 2;
    return { visible, hidden: 0 };
  },
};

function updateTopWallBuilder(state: GameState): void {
  let best = 1; // min 2 contributions
  let owner: string | null = null;
  for (const p of state.players) {
    if (p.wallContributions > best) {
      best = p.wallContributions;
      owner = p.id;
    }
  }
  state.expansions.topWallBuilderId = owner;
}

export const historicalGreatWallModule: ExpansionModule = {
  id: 'historical_great_wall',
  name: 'Historical: The Great Wall',
  priority: 22,

  setupBoard(board) {
    // Mark northernmost land edges into 4 Great Wall sections (0..3)
    const northernEdges = Object.values(board.edges)
      .filter((e) => e.isLand && e.isCoastal)
      .sort((a, b) => {
        const ya = (board.vertices[a.v1].y + board.vertices[a.v2].y) / 2;
        const yb = (board.vertices[b.v1].y + board.vertices[b.v2].y) / 2;
        return ya - yb;
      })
      .slice(0, 8);
    northernEdges.forEach((e, idx) => {
      e.wallSectionIndex = Math.min(3, Math.floor(idx / 2));
    });
  },

  setupState(state) {
    state.expansions.wallSections = [1, 1, 1, 1];
    state.expansions.steppeRaiderTrack = 0;
  },

  onDiceOrEventRoll(state, roll, rng) {
    if (roll.sum === 7 || roll.sum === 12 || roll.sum === 2) {
      state.expansions.steppeRaiderTrack += 1;
      appendLog(
        state,
        `Steppe Raiders advance along the Northern Frontier (${state.expansions.steppeRaiderTrack}/6).`,
        'expansion'
      );
      if (state.expansions.steppeRaiderTrack >= 6) {
        state.expansions.steppeRaiderTrack = 0;
        const breached = state.expansions.wallSections.filter((s) => s < 2).length;
        if (breached > 0) {
          for (const p of state.players) {
            const lost = pickRandomCardFromPlayer(p, rng.next);
            if (lost) {
              if (isCommodity(lost)) { p.commodities[lost] -= 1; state.commodityBank[lost] += 1; }
              else { p.resources[lost] -= 1; state.bank[lost] += 1; }
            }
          }
          appendLog(
            state,
            `STEPPE RAIDERS BREACHED ${breached} WALL SECTION(S)! Every player lost 1 resource.`,
            'expansion'
          );
        } else {
          appendLog(state, `THE GREAT WALL HELD! All 4 fortified sections repelled the Steppe Raiders!`, 'expansion');
        }
        // Wear down walls by 1
        state.expansions.wallSections = state.expansions.wallSections.map((s) => Math.max(0, s - 1));
      }
    }
  },

  getLegalActions(state, playerId) {
    if (state.phase !== 'main' || getActivePlayer(state).id !== playerId) return [];
    const player = getPlayer(state, playerId);
    const actions: GameAction[] = [];
    for (let s = 0; s < 4; s++) {
      if (state.expansions.wallSections[s] >= 3) continue;
      for (const r of WALL_RESOURCES) {
        if (player.resources[r] > 0) {
          actions.push({ type: 'REINFORCE_GREAT_WALL', playerId, sectionIndex: s, resource: r });
          break;
        }
      }
    }
    return actions;
  },

  applyAction(state, action) {
    if (action.type !== 'REINFORCE_GREAT_WALL') return false;
    const player = getPlayer(state, action.playerId);
    const s = action.sectionIndex;
    if (s < 0 || s > 3 || state.expansions.wallSections[s] >= 3) {
      throw new Error('Wall section is invalid or already at max fortification (3).');
    }
    if (!WALL_RESOURCES.includes(action.resource) || player.resources[action.resource] <= 0) {
      throw new Error('Must spend Brick, Ore, or Wood to reinforce the Great Wall.');
    }
    payGoodsToBank(state, player, { [action.resource]: 1 });
    state.expansions.wallSections[s] += 1;
    player.wallContributions += 1;
    updateTopWallBuilder(state);
    appendLog(
      state,
      `${player.name} reinforced Great Wall Section ${s + 1} (Level ${state.expansions.wallSections[s]}/3).`,
      'expansion',
      player.id
    );
    return true;
  },

  computeVictoryPoints(state, playerId) {
    updateTopWallBuilder(state);
    const p = getPlayer(state, playerId);
    // +1 VP per 3 wall reinforcements + 2 VP for Top Wall Builder
    let visible = Math.floor(p.wallContributions / 3);
    if (state.expansions.topWallBuilderId === playerId) visible += 2;
    return { visible, hidden: 0 };
  },
};
