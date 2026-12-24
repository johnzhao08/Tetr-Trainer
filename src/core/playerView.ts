import { TYPES } from "./board";
import type { Board, Tetromino } from "./board";
import { toFast } from "./fastBoard";
import type { GameState, Placement } from "./game";
import type { GameOptions, GarbageRamp, Incoming } from "./incoming";
import type { SearchState } from "./search";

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
  cheese?: SearchState["cheese"];
  /** What is left until the run ends, when a drill says how it does. */
  ends?: {
    /** Pieces to place, this one included. */
    pieces?: number;
    lines?: number;
    /** From the lock of this piece. */
    ms?: number;
    /** The longest chain so far, where that is the score. */
    longest?: number;
    /** Pieces whose attack still counts, where that of the first ones is the score; then 0. */
    first?: number;
  } & Pick<RunEnd, "garbage" | "clean" | "scores">;
};

/** What ends a run, as `DrillDef.end` has it but with `timeMs` in game time. */
export type RunEnd = {
  pieces?: number;
  lines?: number;
  timeMs?: number;
  garbage?: true;
  clean?: true;
  /**
   * What the run is scored on, when that is not attack or reaching the goal:
   * new gaps, only those that last, the longest chain, lines cancelled, T-spin
   * doubles or the attack of the first `SCORED_FIRST` pieces. "other" is for what the coach has no view on, and "rules"
   * for drills that forbid clears it would advise.
   */
  scores?: "holes" | "lasting" | "chain" | "cancel" | "tsd" | "first" | "other" | "rules";
};

/** Pieces that count in a run scored on how it starts. */
export const SCORED_FIRST = 7;

function leftOf(end: RunEnd, state: GameState, now: number): PlayerView["ends"] {
  const { pieces, lines, stats } = state;
  const { garbage, clean, timeMs } = end;
  const { scores } = end;
  return {
    ...(end.pieces !== undefined && { pieces: end.pieces - pieces }),
    ...(end.lines !== undefined && { lines: end.lines - lines }),
    ...(timeMs !== undefined && { ms: timeMs - now }),
    ...(garbage && { garbage }),
    ...(clean && { clean }),
    ...(scores && { scores }),
    ...(scores === "chain" && { longest: stats.maxB2b }),
    ...(scores === "first" && { first: Math.max(0, SCORED_FIRST - pieces) }),
  };
}

type Placed = readonly Pick<Placement, "type" | "held">[];

/** The pieces in the order they were dealt; `ahead` follows the last one placed. */
function dealtOrder(placed: Placed, hold: Tetromino | null, ahead: Tetromino[]) {
  const order: Tetromino[] = [];
  let heldAt = -1; // Where the piece now in hold was dealt.
  for (const { type, held } of placed) {
    if (!held) {
      order.push(type);
      continue;
    }
    // The log names the piece that came out. The one that went in is named
    // when it comes out itself, so until then `type` only keeps its place.
    const out = heldAt;
    heldAt = order.length;
    order.push(type);
    if (out < 0) order.push(type);
    else order[out] = type;
  }
  if (heldAt >= 0) order[heldAt] = hold!;
  return [...order, ...ahead];
}

/**
 * What is left of the current 7-bag, counted from the pieces seen so far alone.
 * All seven types at a bag boundary, or once any bag had a piece twice: from
 * then on the player cannot count.
 */
function leftInBag(order: readonly Tetromino[]): readonly Tetromino[] {
  let bag: readonly Tetromino[] = [];
  for (let i = 0; i < order.length; i += TYPES.length) {
    bag = order.slice(i, i + TYPES.length);
    if (new Set(bag).size < bag.length) return TYPES;
  }
  return bag.length < TYPES.length ? TYPES.filter((t) => !bag.includes(t)) : TYPES;
}

/**
 * What the bag can still deal, as the player could count it at the start of a
 * turn: `placed` lists the pieces locked so far, `previews` those shown next.
 */
export const unseenAfter = (
  placed: Placed,
  current: Tetromino,
  hold: Tetromino | null,
  previews: Tetromino[],
  held = false,
) => leftInBag(dealtOrder([...placed, { type: current, held }], hold, previews));

/** What the game's mode shows and allows. */
type Mode = { noHold: boolean; previews: number; runEnd?: RunEnd };

/**
 * `state` just before a lock, at game time `ms`, with this turn's hold undone.
 * `placed` lists the pieces locked so far.
 */
export function playerView(
  state: GameState,
  placed: Placed,
  ms: number,
  options: GameOptions,
  mode: Mode,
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
  const canHold = !mode.noHold && (state.canHold || state.usedHold);
  const turn = { current, hold, queue, canHold, held: false };
  return viewOf(state, placed, ms, options, mode, turn);
}

/** `state` as it stands mid-turn, with any hold this turn left in place. */
export function liveView(
  state: GameState,
  placed: Placed,
  ms: number,
  options: GameOptions,
  mode: Mode,
): PlayerView {
  const { hold, queue, usedHold: held } = state;
  const canHold = !mode.noHold && state.canHold;
  const turn = { current: state.active!.type, hold, queue, canHold, held };
  const view = viewOf(state, placed, ms, options, mode, turn);
  return held && !mode.noHold ? { ...view, noHold: false } : view;
}

/** `held`: the current piece came out of hold this turn. */
function viewOf(
  state: GameState,
  placed: Placed,
  ms: number,
  options: GameOptions,
  mode: Mode,
  { held, ...turn }: Pick<PlayerView, "current" | "hold" | "queue" | "canHold"> & { held: boolean },
): PlayerView {
  const { current, hold, queue } = turn;
  const previews = queue.slice(0, mode.previews);
  // Pieces added by hand break the bags, so then nothing can be counted.
  const total = placed.length + 1 + (hold ? 1 : 0) + queue.length;
  const { board, b2b, combo, pieces } = state;
  const { openerPhase, garbageCap } = options;
  const { garbageMultiplier, garbageIncrease, garbageMarginMs } = options;
  const { cheese: spec } = options;
  return {
    ...turn,
    ...{ board, b2b, combo, pieces, openerPhase, garbageCap },
    queue: previews,
    unseen: total === state.dealt ? unseenAfter(placed, current, hold, previews, held) : TYPES,
    incoming: state.incoming.map((entry) => ({ ...entry })),
    lockedAt: ms,
    ramp: { garbageMultiplier, garbageIncrease, garbageMarginMs },
    ...(spec && state.cheese && {
      cheese: { rows: spec.rows, left: spec.total - state.cheese.dealt },
    }),
    ...(mode.runEnd && { ends: leftOf(mode.runEnd, state, ms) }),
  };
}

/** What the search needs, plus how the run ends. */
export type Seen = SearchState & Pick<PlayerView, "ends">;

/** A search from this view whose first lock lands at the real lock time. */
export const toSearch = (
  { board, lockedAt: lockAt, ...view }: PlayerView,
  msPerPiece: number,
): Seen => ({
  ...view,
  board: toFast(board),
  noHold: view.noHold ?? !view.canHold,
  lockAt,
  msPerPiece,
});
