import { TYPES } from "./board";
import type { Board, Tetromino } from "./board";
import { toFast } from "./fastBoard";
import type { GameState } from "./game";
import { garbageMultiplierAt } from "./incoming";
import type { GameOptions, Incoming } from "./incoming";
import type { SearchState } from "./search";

export const PREVIEWS = 5;

/** What the player could see and know when a turn began. */
export type PlayerView = {
  board: Board;
  current: Tetromino;
  hold: Tetromino | null;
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
  multiplier: number;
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
  // The queue is filled in whole bags, so its end is always a bag boundary.
  const left = (queue.length - PREVIEWS) % TYPES.length;
  const bag = queue.slice(PREVIEWS, PREVIEWS + (left || TYPES.length));
  const { board, b2b, combo, pieces } = state;
  const { openerPhase, garbageCap } = options;
  return {
    ...{ board, current, hold, b2b, combo, pieces, openerPhase, garbageCap },
    queue: queue.slice(0, PREVIEWS),
    // A new bag starts after the previews when nothing is left of this one.
    unseen: left ? TYPES.filter((type) => bag.includes(type)) : TYPES,
    incoming: state.incoming.map((entry) => ({ ...entry })),
    lockedAt: ms,
    multiplier: garbageMultiplierAt(options, ms),
  };
}

/** A search from this view whose first lock lands at the real lock time. */
export const toSearch = (
  { board, lockedAt, ...view }: PlayerView,
  msPerPiece: number,
): SearchState => ({
  ...view,
  board: toFast(board),
  canHold: true,
  now: lockedAt - msPerPiece,
  msPerPiece,
});
