import { TYPES } from "./board";
import type { Board, Tetromino } from "./board";
import { toFast } from "./fastBoard";
import type { GameState } from "./game";
import type { GameOptions, GarbageRamp, Incoming } from "./incoming";
import type { SearchState } from "./search";

export const PREVIEWS = 5;

/**
 * What the player could see and know when a turn began. `incoming` is the
 * garbage waiting at the lock, the last moment they could still react to it.
 */
export type PlayerView = {
  board: Board;
  current: Tetromino;
  hold: Tetromino | null;
  /** False only when the rules forbid hold; a turn starts with it ready. */
  canHold: boolean;
  /** Set only mid-turn after a hold: `canHold` is then false for this turn alone. */
  noHold?: boolean;
  queue: Tetromino[];
  /** What the 7-bag can still deal after the previews, in TYPES order. */
  unseen: readonly Tetromino[];
  b2b: number;
  combo: number;
  incoming: Incoming[];
  /** Game time of the lock that ended the turn. */
  lockedAt: number;
  pieces: number;
  openerPhase: number;
  garbageCap: number;
  ramp: GarbageRamp;
};

/**
 * What is left of the current 7-bag, counted from the pieces seen so far alone.
 * All seven types at a bag boundary, or when the pieces cannot be whole bags.
 */
function leftInBag(seen: readonly Tetromino[]): readonly Tetromino[] {
  const bags = Math.floor(seen.length / TYPES.length);
  const extra = TYPES.map((type) => seen.filter((t) => t === type).length - bags);
  const whole = extra.every((n) => n === 0 || n === 1);
  return whole ? TYPES.filter((_, i) => extra[i] === 0) : TYPES;
}

/**
 * `state` just before a lock, at game time `ms`, with this turn's hold undone.
 * `placed` lists the pieces locked so far.
 */
export function playerView(
  state: GameState,
  placed: readonly Tetromino[],
  ms: number,
  options: GameOptions,
  noHold: boolean,
): PlayerView {
  const active = state.active!.type;
  let { hold, queue } = state;
  let current = active;
  if (state.usedHold) {
    current = state.hold!;
    hold = state.holdBefore;
    // From an empty hold, the piece that came out was the next preview.
    if (hold === null) queue = [active, ...queue];
  }
  const canHold = !noHold && (state.canHold || state.usedHold);
  const turn = { current, hold, queue, canHold };
  return viewOf(state, placed, ms, options, turn);
}

/** `state` as it stands mid-turn, with any hold this turn left in place. */
export function liveView(
  state: GameState,
  placed: readonly Tetromino[],
  ms: number,
  options: GameOptions,
  noHold: boolean,
): PlayerView {
  const { hold, queue, usedHold } = state;
  const canHold = !noHold && state.canHold;
  const turn = { current: state.active!.type, hold, queue, canHold };
  const view = viewOf(state, placed, ms, options, turn);
  return usedHold && !noHold ? { ...view, noHold: false } : view;
}

function viewOf(
  state: GameState,
  placed: readonly Tetromino[],
  ms: number,
  options: GameOptions,
  { current, hold, queue, canHold }: Pick<PlayerView, "current" | "hold" | "queue" | "canHold">,
): PlayerView {
  const previews = queue.slice(0, PREVIEWS);
  const seen = [...placed, current, ...(hold ? [hold] : []), ...previews];
  // Pieces added by hand break the bags, so then nothing can be counted.
  const counted = seen.length + queue.length - previews.length === state.dealt;
  const { board, b2b, combo, pieces } = state;
  const { openerPhase, garbageCap } = options;
  const { garbageMultiplier, garbageIncrease, garbageMarginMs } = options;
  return {
    ...{ board, current, hold, b2b, combo, pieces, openerPhase, garbageCap },
    queue: previews,
    canHold,
    unseen: counted ? leftInBag(seen) : TYPES,
    incoming: state.incoming.map((entry) => ({ ...entry })),
    lockedAt: ms,
    ramp: { garbageMultiplier, garbageIncrease, garbageMarginMs },
  };
}

/** A search from this view whose first lock lands at the real lock time. */
export const toSearch = (
  { board, lockedAt: lockAt, ...view }: PlayerView,
  msPerPiece: number,
): SearchState => ({
  ...view,
  board: toFast(board),
  noHold: view.noHold ?? !view.canHold,
  lockAt,
  msPerPiece,
});
