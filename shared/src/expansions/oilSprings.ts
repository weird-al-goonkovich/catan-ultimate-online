import type { ExpansionModule } from '../types/expansion.js';
import type { GameAction } from '../types/actions.js';
import type { GameState } from '../types/game.js';
import { ALL_RESOURCES } from '../types/resources.js';
import { isLandTerrain, reclassifyBoardTopology } from '../engine/board.js';
import { appendLog, getActivePlayer, getPlayer, giveResourceFromBank, hasGoods, payGoodsToBank } from '../engine/helpers.js';
import type { DeterministicRng } from '../types/expansion.js';

function updateChampionOfEnvironment(state: GameState): void {
  let best = 2; // minimum 3 required
  let champion: string | null = null;
  let tied = false;

  for (const p of state.players) {
    if (p.sequesteredOil > best) {
      best = p.sequesteredOil;
      champion = p.id;
      tied = false;
    } else if (p.sequesteredOil === best && best >= 3) {
      tied = true;
    }
  }
  state.expansions.championOfEnvironmentId = tied ? state.expansions.championOfEnvironmentId : champion;
}

function advanceOilDisaster(state: GameState, amount: number, rng: DeterministicRng): void {
  const prevStep = Math.floor(state.expansions.oilDisasterTrack / 5);
  state.expansions.oilDisasterTrack += amount;
  const newStep = Math.floor(state.expansions.oilDisasterTrack / 5);

  for (let s = prevStep; s < newStep; s++) {
    // Trigger Coastal Flood on a random unflooded coastal land hex
    const coastalHexes = Object.values(state.board.hexes).filter((h) => {
      if (!isLandTerrain(h.terrain) || h.flooded) return false;
      return Object.values(state.board.vertices).some((v) => v.hexIds.includes(h.id) && v.isCoastal);
    });

    if (coastalHexes.length > 0) {
      const target = coastalHexes[rng.int(0, coastalHexes.length - 1)];
      target.flooded = true;
      target.terrain = 'sea';
      target.numberToken = null;
      state.expansions.floodCount += 1;

      // Destroy adjacent coastal settlements/cities on vertices that are no longer land
      reclassifyBoardTopology(state.board.hexes, state.board.vertices, state.board.edges);
      for (const v of Object.values(state.board.vertices)) {
        if (v.hexIds.includes(target.id) && v.building && !v.isLand) {
          const owner = getPlayer(state, v.building.ownerId);
          if (v.building.kind === 'city') owner.citiesRemaining += 1;
          else owner.settlementsRemaining += 1;
          v.building = null;
          appendLog(state, `Coastal Flood submerged ${owner.name}'s coastal building!`, 'expansion', owner.id);
        }
      }
      appendLog(
        state,
        `OIL DISASTER #${state.expansions.floodCount}: A coastal hex flooded into the sea!`,
        'expansion'
      );

      // 4+ floods ends game immediately: Champion of the Environment wins!
      if (state.expansions.floodCount >= 4) {
        updateChampionOfEnvironment(state);
        const winner =
          (state.expansions.championOfEnvironmentId
            ? getPlayer(state, state.expansions.championOfEnvironmentId)
            : null) ??
          [...state.players].sort((a, b) => b.sequesteredOil - a.sequesteredOil)[0];
        state.winnerId = winner.id;
        state.winReason = `Climate Collapse (4 Coastal Floods)! ${winner.name} wins as Champion of the Environment!`;
        state.phase = 'game_over';
        return;
      }
    }
  }
}

export const oilSpringsModule: ExpansionModule = {
  id: 'oil_springs',
  name: 'Oil Springs',
  priority: 25,

  setupBoard(board, _config, rng) {
    // Convert 2 interior land hexes (not desert) into Oil Fields
    const candidates = Object.values(board.hexes).filter(
      (h) => isLandTerrain(h.terrain) && h.terrain !== 'desert' && h.terrain !== 'oil_field'
    );
    rng.shuffle(candidates);
    const chosen = candidates.slice(0, 2);
    for (const h of chosen) {
      h.terrain = 'oil_field';
      if (h.numberToken === null) h.numberToken = 6;
    }
  },

  getLegalActions(state, playerId) {
    if (state.phase !== 'main' || getActivePlayer(state).id !== playerId) return [];
    const player = getPlayer(state, playerId);
    const actions: GameAction[] = [];

    if (player.oilTokens >= 1) {
      actions.push({ type: 'SEQUESTER_OIL', playerId });
      for (const r of ALL_RESOURCES) {
        if (state.bank[r] > 0) {
          actions.push({ type: 'BURN_OIL_FOR_RESOURCES', playerId, resources: [r, r] });
        }
      }
    }
    if (player.oilTokens >= 3 && hasGoods(player, { grain: 2 })) {
      for (const v of Object.values(state.board.vertices)) {
        if (v.building?.ownerId === playerId && v.building.kind === 'city' && !v.building.metropolis) {
          actions.push({ type: 'BURN_OIL_FOR_METROPOLIS', playerId, vertexId: v.id });
        }
      }
    }
    return actions;
  },

  applyAction(state, action, rng) {
    if (action.type === 'SEQUESTER_OIL') {
      const player = getPlayer(state, action.playerId);
      if (player.oilTokens < 1) throw new Error('No Oil tokens to sequester.');
      player.oilTokens -= 1;
      player.sequesteredOil += 1;
      updateChampionOfEnvironment(state);
      appendLog(state, `${player.name} sequestered 1 Oil token (Total: ${player.sequesteredOil}).`, 'expansion', player.id);
      return true;
    }

    if (action.type === 'BURN_OIL_FOR_RESOURCES') {
      const player = getPlayer(state, action.playerId);
      if (player.oilTokens < 1) throw new Error('No Oil tokens to burn.');
      player.oilTokens -= 1;
      giveResourceFromBank(state, player, action.resources[0], 1);
      giveResourceFromBank(state, player, action.resources[1], 1);
      appendLog(state, `${player.name} burned 1 Oil for ${action.resources.join(' + ')}.`, 'expansion', player.id);
      advanceOilDisaster(state, 1, rng);
      return true;
    }

    if (action.type === 'BURN_OIL_FOR_METROPOLIS') {
      const player = getPlayer(state, action.playerId);
      if (player.oilTokens < 3 || !hasGoods(player, { grain: 2 })) {
        throw new Error('Requires 3 Oil + 2 Grain.');
      }
      const v = state.board.vertices[action.vertexId];
      if (!v || v.building?.ownerId !== player.id || v.building.kind !== 'city' || v.building.metropolis) {
        throw new Error('Must target your own non-Metropolis City.');
      }
      player.oilTokens -= 3;
      payGoodsToBank(state, player, { grain: 2 });
      v.building.metropolis = 'oil';
      appendLog(state, `${player.name} burned 3 Oil to upgrade a City into an Oil Metropolis (+1 VP)!`, 'expansion', player.id);
      advanceOilDisaster(state, 3, rng);
      return true;
    }

    return false;
  },

  computeVictoryPoints(state, playerId) {
    updateChampionOfEnvironment(state);
    return {
      visible: state.expansions.championOfEnvironmentId === playerId ? 1 : 0,
      hidden: 0,
    };
  },
};
