import type { GameAction } from './actions.js';
import type { BoardState } from './hex.js';
import type { DiceRollResult, GameState, PlayerGameView } from './game.js';
import type { AddonId, GameConfig, PrimaryModeId } from './lobby.js';
import type { BotDifficulty } from './resources.js';

export interface DeterministicRng {
  /** Returns float in [0, 1) */
  next(): number;
  /** Returns int in [min, max] inclusive */
  int(min: number, max: number): number;
  /** Fisher-Yates in-place shuffle returning same array */
  shuffle<T>(items: T[]): T[];
}

export interface ScoredBotAction {
  action: GameAction;
  score: number;
  reason?: string;
}

/**
 * Unified plugin contract implemented by every Catan expansion, extension, variant, and scenario.
 */
export interface ExpansionModule {
  readonly id: PrimaryModeId | AddonId;
  readonly name: string;
  readonly priority: number;

  /** Modify board topology/hexes/harbors during match creation */
  setupBoard?(board: BoardState, config: GameConfig, rng: DeterministicRng): void;

  /** Initialize expansion-specific state, supplies, decks, and starting pieces */
  setupState?(state: GameState, config: GameConfig, rng: DeterministicRng): void;

  /** React to dice roll or event deck draw */
  onDiceOrEventRoll?(state: GameState, roll: DiceRollResult, rng: DeterministicRng): void;

  /** Modify or augment resource/commodity/fish/oil/gold production */
  onResourceProduction?(state: GameState, roll: DiceRollResult, rng: DeterministicRng): void;

  /** Return additional legal actions contributed by this module */
  getLegalActions?(state: GameState, playerId: string): GameAction[];

  /**
   * Attempt to handle a module-specific action.
   * Return true if the module handled the action (mutating state), false otherwise.
   */
  applyAction?(state: GameState, action: GameAction, rng: DeterministicRng): boolean;

  /** Run at the end of a player's turn (before advancing active player) */
  onTurnEnd?(state: GameState, rng: DeterministicRng): void;

  /** Return additional visible and hidden VP contributed by this module for playerId */
  computeVictoryPoints?(
    state: GameState,
    playerId: string
  ): { visible: number; hidden: number };

  /** Sanitize expansion-specific hidden information before sending view to a client */
  sanitizeView?(state: GameState, view: PlayerGameView, viewerId: string): void;

  /** Score candidate actions for Bot AI */
  scoreBotActions?(
    state: GameState,
    botId: string,
    difficulty: BotDifficulty,
    actions: GameAction[]
  ): ScoredBotAction[];
}
