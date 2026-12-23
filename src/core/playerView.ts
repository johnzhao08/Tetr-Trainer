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

/** `state` just before a lock, at game time `ms`, with this turn's hold undone. */
export function playerView(
  state: GameState,
  ms: number,
  options: GameOptions,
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
  // In whole bags the end of the queue is a bag boundary, so what follows the
  // previews can be counted. A queue set by hand cannot be: say nothing of it.
  const { pieces } = state;
  const seen = pieces + 1 + (hold ? 1 : 0) + queue.length;
  const left = seen === state.dealt ? (queue.length - PREVIEWS) % TYPES.length : 0;
  const bag = queue.slice(PREVIEWS, PREVIEWS + (left || TYPES.length));
  const { board, b2b, combo } = state;
  const { openerPhase, garbageCap } = options;
  const { garbageMultiplier, garbageIncrease, garbageMarginMs } = options;
  return {
    ...{ board, current, hold, b2b, combo, pieces, openerPhase, garbageCap },
    queue: queue.slice(0, PREVIEWS),
    canHold: state.canHold || state.usedHold,
    // A new bag starts after the previews when nothing is left of this one.
    unseen: left ? TYPES.filter((type) => bag.includes(type)) : TYPES,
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
  noHold: !view.canHold,
  lockAt,
  msPerPiece,
});
