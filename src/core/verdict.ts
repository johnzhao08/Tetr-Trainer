// Compares a placement with the best line the search finds and names what
// makes the better line better.
import { cells, HEIGHT, TYPES, WIDTH } from "./board";
import type { Piece, Tetromino } from "./board";
import { BOARD_FEATURES, boardFeatures } from "./features";
import { columnHeights, FULL_ROW, lockFast, stackHeight } from "./fastBoard";
import type { FastBoard } from "./fastBoard";
import { canSpawn, fastMoves, footprint } from "./fastMoves";
import type { Placement } from "./game";
import { toSearch } from "./playerView";
import type { PlayerView, Seen } from "./playerView";
import { DEFAULT_OPTIONS, pushedIn, scoreMove, searchLines } from "./search";
import type { Line, LineMove, SearchOptions } from "./search";

export type Fact =
  /** The better plan is sure to last at least as long: `alive` pieces. */
  | { kind: "topOut"; pieces: number; alive: number }
  /** The better plan reaches the goal of the run at move `at`; mine is not done by then. */
  | { kind: "finish"; at: number }
  | { kind: "payoff"; at: number; attack: number; mine: number }
  | { kind: "tanked"; lines: number; cancelled: number }
  | { kind: "brokeB2b"; chain: number }
  /** `kept` means that very T waits in hold for the spin, or for later. */
  | { kind: "wastedT"; at: number | null; kept: boolean }
  /**
   * About the garbage row that was on top before the move. `added` is false
   * when its hole was already covered that deep. `cleared` is the garbage rows
   * the better move clears when that row is one of them, or else 0.
   */
  | {
      kind: "buriedHole";
      rows: number;
      best: number;
      added: boolean;
      cleared: number;
    }
  | { kind: "smallClear"; lines: number; attack: number }
  | { kind: "hole"; cells: number }
  | { kind: "noFit"; types: Tetromino[] }
  | { kind: "moreAttack"; attack: number; mine: number };

/** What a landing needs besides its columns to be found on the board. */
export type Spot = {
  /** It lies under other blocks, so it cannot be dropped in. */
  tucked: boolean;
  /** Its lowest row, 1 at the floor, when a twin landing differs in height only. */
  row: number | null;
};

/** `tucked` and `row` are about the better landing, `yours` about the player's. */
export type Verdict = Spot & {
  index: number;
  yours: Spot;
  /** Only the moves that go as planned whatever garbage rises meanwhile. */
  best: Line;
  /** The first moves that are as good as the best one, itself first. */
  good: LineMove[];
  /** The last of those is a quad that may clear new garbage too, for more. */
  more: boolean;
  mine: Line;
  loss: number;
  facts: Fact[];
};

/** A line scoring below this has topped out. */
const DEAD_BELOW = -1e5;
/** Only lines that reach the goal of the run score more. */
const DONE_ABOVE = 500;
/**
 * How many pieces ahead a finish is looked for. My own move is searched `WIDE`
 * then, since a line that is passed over would be a wrong claim against it.
 */
const FINISH_SOON = 4;
const WIDE = 200;
/** A loss up to this is as good as the best move; the rest is noise. */
export const AS_GOOD = 0.5;
/** Less visible facts need a wider gap in score. */
const [MEDIUM_GAP, LARGE_GAP] = [1, 2];
/** One clear worth this much (a quad or a T-spin double) is a real payoff. */
const PAYOFF_ATTACK = 4;
/** A payoff further off than this piece index is too vague to plan for. */
const PAYOFF_SOON = 3;
/** Fewer lines of difference than this could come from timing alone. */
const ATTACK_GAP = 3;
/** One risen line is routine; two or more is worth holding back. */
const TANKED = 2;
/** A clear that sends more than this is not a small one. */
const SMALL_ATTACK = 2;
/** One type without a clean spot is normal, since S and Z often lack one. */
const NO_FIT = 2;
/** A wider, longer search that a fact has to survive. */
const DEEP = { width: 24, moves: 24 };

const feature = (board: FastBoard, name: keyof typeof BOARD_FEATURES) =>
  boardFeatures(board, 0, null, -1)[Object.keys(BOARD_FEATURES).indexOf(name)];

/** The cells of `piece` in row `y`, one bit per column. */
const bitsIn = (piece: Piece, y: number) =>
  cells(piece).reduce((bits, [x, cy]) => (cy === y ? bits | (1 << x) : bits), 0);

/** The row of the topmost garbage on `board`, or -1 without garbage. */
const topGarbage = ({ garbage }: FastBoard) => garbage.lastIndexOf(1);

/** Whether that row has one hole. With more, "the hole" could be any of them. */
function oneHole(board: FastBoard) {
  const open = FULL_ROW & ~(board.rows[topGarbage(board)] ?? 0);
  return open !== 0 && (open & (open - 1)) === 0;
}

/** Whether that row is still there after `piece`. */
function keepsTopGarbage(board: FastBoard, piece: Piece) {
  const top = topGarbage(board);
  return top >= 0 && (board.rows[top] | bitsIn(piece, top)) !== FULL_ROW;
}

/**
 * Buried gaps once `tanked` lines have risen under `board`: one more for each,
 * as long as every column has a block. With an open column it depends on where
 * the new hole is, which nobody knows yet, so then null.
 */
function gaps(board: FastBoard, tanked: number): number | null {
  if (tanked && columnHeights(board).includes(0)) return null;
  return feature(board, "holes") + tanked;
}

/**
 * Piece types with a landing on `board` that buries no cell open from above,
 * once `rise` lines of garbage have pushed it closer to where pieces enter.
 */
export function cleanFits(board: FastBoard, rise = 0): Tetromino[] {
  const heights = columnHeights(board);
  const clean = (piece: Piece) => {
    const spots = cells(piece);
    return spots.every(([x, y]) => {
      // A row that clears covers nothing.
      if ((board.rows[y] | bitsIn(piece, y)) === FULL_ROW) return true;
      const own = spots.filter(([cx, cy]) => cx === x && cy < y).length;
      return y - heights[x] <= own;
    });
  };
  return TYPES.filter((type) =>
    fastMoves(board, type, rise).some(({ piece }) => clean(piece)),
  );
}

/**
 * Whether a hole in new garbage right under `board` could change this move: a
 * piece standing on one cell of the floor could sink into it, and next to a
 * T lying on the floor it could open a corner.
 */
function dependsOnHole({ rows }: FastBoard, piece: Piece, spin: LineMove["spin"]) {
  const spots = cells(piece);
  const floor = spots.filter(([, y]) => y === 0).length;
  if (floor !== 1) return floor === 3 && spin !== null;
  return !spots.some(([x, y]) => y > 0 && (rows[y - 1] >> x) & 1);
}

/** Whether the run has reached its goal with `board` left after `lines` lines. */
function reached({ cheese, ends }: Seen, board: FastBoard, lines: number) {
  if (!ends || pushedIn(cheese, board)) return false;
  return (
    lines >= (ends.lines ?? Infinity) ||
    (!!ends.garbage && !board.garbage.includes(1)) ||
    (!!ends.clean && !feature(board, "holes"))
  );
}

/** Pieces the run still has room for, this one included. */
function piecesLeft({ ends, msPerPiece }: Seen) {
  const { pieces = Infinity, ms = Infinity } = ends ?? {};
  return Math.max(1, Math.min(pieces, 1 + Math.floor(ms / msPerPiece)));
}

/**
 * How many of `moves` go as planned wherever the holes of the garbage that
 * rises meanwhile are. `more` when the last of them is a quad whose I may sink
 * into the new rows: it still clears four, but with garbage among them. `done`
 * when the last of them reaches the goal, which ends the run.
 */
function certain(state: Seen, moves: readonly LineMove[]) {
  const { cheese } = state;
  let { board } = state;
  const sure = (count: number, end = {}) => ({ count, more: false, done: false, ...end });
  let lines = 0;
  let risen = 0;
  for (const [i, move] of moves.entries()) {
    // The search counts risen garbage in `y`, but this board leaves it out.
    const piece = { ...move.piece, y: move.piece.y - risen };
    if (risen && dependsOnHole(board, piece, move.spin))
      return move.lines === 4 ? sure(i + 1, { more: true }) : sure(i);
    board = lockFast(board, piece).board;
    risen += move.tanked;
    lines += move.lines;
    // The search knows nothing of the rows a dig drill pushes in.
    if (pushedIn(cheese, board, risen)) return sure(i + 1);
    if (!risen && reached(state, board, lines)) return sure(i + 1, { done: true });
  }
  return sure(moves.length);
}

const hasGoal = ({ lines, garbage, clean }: NonNullable<Seen["ends"]>) =>
  lines !== undefined || !!garbage || !!clean;

/**
 * Whether a fact still matters when the run ends with the last of `pieces`.
 * `gain` is how much more attack the better plan makes until then.
 */
function counts({ kind }: Fact, ends: NonNullable<Seen["ends"]>, pieces: number, gain: number) {
  if (kind === "topOut") return true;
  if (kind === "hole" && ends.scores === "holes") return true;
  if (kind === "brokeB2b" && ends.scores === "chain") return true;
  // A goal reached by then ends the run, and one still out of reach fails it.
  if (hasGoal(ends)) return false;
  // The shape of the stack only matters to the pieces that come after.
  const shape = ["tanked", "buriedHole", "hole", "noFit"].includes(kind);
  return gain > 0 && !(shape && pieces === 1);
}

/** After how many of `moves` the game goes on, whatever pieces the bag deals. */
function survived(state: Seen, moves: readonly LineMove[]) {
  const { queue, unseen, cheese } = state;
  let { board } = state;
  let risen = 0;
  let stored = state.hold !== null;
  let next = 0; // In the queue, the piece that comes after the active one.
  for (const [i, move] of moves.entries()) {
    board = lockFast(board, { ...move.piece, y: move.piece.y - risen }).board;
    risen += move.tanked;
    const rise = risen + pushedIn(cheese, board, risen);
    // Out of an empty hold comes the next piece, so that turn takes two.
    next += move.held && !stored ? 2 : 1;
    stored ||= move.held;
    // After the previews the bag deals from what is left in it, then anything.
    const [active] = queue.slice(next - 1, next);
    const drawn = next - 1 === queue.length ? unseen : TYPES;
    const enters = (active ? [active] : drawn).every((type) => canSpawn(board, type, rise));
    if (!enters || stackHeight(board) + rise > HEIGHT) return i;
  }
  return moves.length;
}

/** How much of the plan `moves` can be promised, whatever holes and pieces come. */
function sureOf(state: Seen, moves: readonly LineMove[]) {
  const plan = certain(state, moves);
  // The move after which the game may be over still goes as planned.
  const count = survived(state, moves.slice(0, plan.count)) + 1;
  return count < plan.count ? { count, more: false, done: false } : plan;
}

const total = (moves: readonly LineMove[]) =>
  moves.reduce((sum, move) => sum + move.attack, 0);
const broke = (move: LineMove) => move.lines > 0 && move.b2b < 0;
const small = (move: LineMove) => !move.spin && (move.lines === 1 || move.lines === 2);
const spun = (move: LineMove) => !!move.spin && move.lines > 0;
const wasted = (move: LineMove) => move.piece.type === "T" && !spun(move);

/** Whether the T that `my` played waits in hold in `moves`, until `at` if given. */
function keepsT(
  hold: Tetromino | null,
  my: LineMove,
  moves: readonly LineMove[],
  at: number | null,
) {
  const stored = my.held ? hold === "T" && !moves[0].held : moves[0].held;
  const waits = moves.slice(1, at ?? moves.length).every((move) => !move.held);
  return stored && waits && (at === null || moves[at].held);
}

/** What the best line does better, most important first. */
export function factsFor(state: Seen, mine: Line, best: Line): Fact[] {
  const loss = best.score - mine.score;
  const my = mine.moves[0];
  const their = best.moves[0];
  const facts: Fact[] = [];
  const plan = sureOf(state, best.moves);
  const sure = best.moves.slice(0, plan.count);
  if (mine.score < DEAD_BELOW && best.score >= DEAD_BELOW) {
    const [pieces, alive] = [mine.moves.length, survived(state, sure)];
    if (alive >= pieces) facts.push({ kind: "topOut", pieces, alive });
  }

  const { count: mineSure, done, more } = certain(state, mine.moves);
  const { ends } = state;
  // The goal ends the run, so nothing else counts once a plan reaches it, but
  // for what the drill is scored on.
  const near = plan.done && plan.count <= FINISH_SOON;
  if (near && !ends?.scores) {
    if (!done || plan.count < mineSure) facts.push({ kind: "finish", at: plan.count - 1 });
    return facts;
  }
  const at = sure.findIndex((move) => move.attack >= PAYOFF_ATTACK);
  const soon = mine.moves.slice(0, at + 2);
  if (loss > MEDIUM_GAP && at >= 0 && at <= PAYOFF_SOON && mineSure >= soon.length) {
    const attack = total(sure.slice(0, at + 2));
    const none = soon.every((move) => move.attack < PAYOFF_ATTACK);
    if (none && attack - total(soon) >= ATTACK_GAP)
      facts.push({ kind: "payoff", at, attack, mine: total(soon) });
  }

  // Everything below compares what the two first moves did.
  if (loss <= AS_GOOD) return facts;
  if (my.tanked >= TANKED && their.tanked === 0)
    facts.push({ kind: "tanked", lines: my.tanked, cancelled: their.cancelled });
  if (state.b2b >= 1 && broke(my) && !broke(their))
    facts.push({ kind: "brokeB2b", chain: state.b2b });
  if (wasted(my) && !wasted(their)) {
    const t = sure.findIndex((m) => m.piece.type === "T" && spun(m));
    const at = t < 0 ? null : t;
    const kept = keepsT(state.hold, my, best.moves, at);
    facts.push({ kind: "wastedT", at, kept });
  }
  const mineBoard = lockFast(state.board, my.piece).board;
  const bestBoard = lockFast(state.board, their.piece).board;
  // `overHole` is one more than the rows on top of the hole, or 0 when open.
  const above = (b: FastBoard) => Math.max(0, feature(b, "overHole") - 1);
  const rows = oneHole(state.board) ? above(mineBoard) : 0;
  const less = above(bestBoard);
  // Compare one and the same hole: a clear can bring up another garbage row.
  const dug = !keepsTopGarbage(state.board, their.piece);
  if (rows > 0 && keepsTopGarbage(state.board, my.piece) && (dug || less < rows)) {
    const added = rows > above(state.board);
    const [best, cleared] = dug ? [0, their.garbage] : [less, 0];
    facts.push({ kind: "buriedHole", rows, best, added, cleared });
  }
  if (small(my) && my.attack <= SMALL_ATTACK && !small(their))
    facts.push({ kind: "smallClear", lines: my.lines, attack: my.attack });

  const mineGaps = gaps(mineBoard, my.tanked);
  const bestGaps = gaps(bestBoard, their.tanked);
  const pushed = [mineBoard, bestBoard].some((b) => pushedIn(state.cheese, b));
  if (loss > MEDIUM_GAP && !pushed && mineGaps !== null && bestGaps !== null) {
    const cells = mineGaps - bestGaps;
    if (cells > 0) facts.push({ kind: "hole", cells });
    const left = cleanFits(mineBoard, my.tanked);
    const open = cleanFits(bestBoard, their.tanked);
    const types = open.filter((type) => !left.includes(type));
    if (open.length - left.length >= NO_FIT)
      facts.push({ kind: "noFit", types });
  }
  const last = ends && (near || piecesLeft(state) <= best.moves.length);
  const gain = total(sure) - total(mine.moves);
  const kept = last ? facts.filter((f) => counts(f, ends, best.moves.length, gain)) : facts;
  const known = sure.length === best.moves.length && mineSure === mine.moves.length;
  if (loss > LARGE_GAP && !kept.length && known && !more && gain >= ATTACK_GAP)
    kept.push({ kind: "moreAttack", attack: total(sure), mine: total(mine.moves) });
  return kept;
}

const underBlocks = ({ rows }: FastBoard, piece: Piece) =>
  cells(piece).some(([x, y]) => rows.some((row, i) => i > y && (row >> x) & 1));
const lowest = (piece: Piece) => Math.min(...cells(piece).map(([, y]) => y));
/** The same for two landings that differ in height only. */
const stance = (piece: Piece) =>
  cells(piece).map(([x, y]) => (y - lowest(piece)) * WIDTH + x).sort().join();

export function spot(board: FastBoard, { piece, spin, lines }: LineMove): Spot {
  const tucked = underBlocks(board, piece);
  const twin = fastMoves(board, piece.type).some((other) => {
    if (stance(other.piece) !== stance(piece)) return false;
    if (footprint(other.piece) === footprint(piece)) return false;
    // Only what the advice would describe in the same words can be mixed up.
    if (!spin || !lines) return underBlocks(board, other.piece) === tucked;
    return other.spin && lockFast(board, other.piece).lines === lines;
  });
  return { tucked, row: twin ? lowest(piece) + 1 : null };
}

/** After how many pieces `line` surely reaches the goal of the run, if it does. */
function goalAt(state: Seen, { moves }: Line) {
  const { done, count } = certain(state, moves);
  return done && !state.ends?.scores ? count : Infinity;
}

/** Null when the move cannot be scored or every line tops out. */
function compare(
  state: Seen,
  { landing: piece, held, spin, index }: Placement,
  opts: Partial<SearchOptions>,
): Verdict | null {
  const move = { piece, held, spin };
  let mine = scoreMove(state, move, opts);
  if (!mine) return null;
  const { lines } = searchLines(state, opts);
  const top = lines[0];
  const depth = top.moves.length;
  if (top.score > DONE_ABOVE && goalAt(state, mine) > depth) {
    const wide = scoreMove(state, move, { ...opts, depth, width: WIDE });
    if (wide && wide.score > DONE_ABOVE) mine = wide;
  }
  const first = goalAt(state, mine);
  const asSoon = first < Infinity && first <= goalAt(state, top);
  const best = top.score > mine.score && !asSoon ? top : mine;
  if (best.score < DEAD_BELOW) return null;
  const facts = factsFor(state, mine, best);
  // When only the best line is seen to reach the goal, mine takes a piece more
  // than was searched, at least.
  const later = best.score > DONE_ABOVE && Math.abs(mine.score) < DONE_ABOVE;
  const loss = later
    ? mine.moves.length + 1 - best.moves.length
    : best.score - mine.score;
  // The text says where the player's piece went, not which clear it made.
  const yours = spot(state.board, { ...mine.moves[0], spin: null });
  const theirs = spot(state.board, best.moves[0]);
  const { count, more } = sureOf(state, best.moves);
  const shown = { ...best, moves: best.moves.slice(0, count) };
  const good = [best, ...lines.filter((line) => line !== best)]
    .filter((line) => best.score - line.score <= AS_GOOD)
    .map((line) => line.moves[0]);
  return { ...theirs, yours, index, best: shown, good, more, mine, loss, facts };
}

/**
 * What to search for what is left of a run: no deeper than its end and, when
 * nothing but attack counts any more, for that alone.
 */
function untilEnd(view: PlayerView, msPerPiece: number, opts: Partial<SearchOptions>) {
  const state: Seen = toSearch(view, msPerPiece);
  const left = piecesLeft(state);
  const depth = Math.min(opts.depth ?? DEFAULT_OPTIONS.depth, left);
  const { ends } = state;
  if (!ends || ends.scores) return { state, opts: { ...opts, depth } };
  if (hasGoal(ends)) state.reached = (board, lines, pieces) =>
      pieces <= FINISH_SOON && reached(state, board, lines);
  else if (left === depth) state.finalPieces = left;
  return { state, opts: { ...opts, depth } };
}

/** The first move of the best line, and what it takes to describe it. */
export type Best = Spot & { move: LineMove };

/** Null when nothing can be placed. */
export function bestFrom(
  view: PlayerView,
  msPerPiece: number,
  opts: Partial<SearchOptions> = {},
): Best | null {
  const { state, opts: within } = untilEnd(view, msPerPiece, opts);
  const move = searchLines(state, within).lines[0]?.moves[0];
  return move ? { ...spot(state.board, move), move } : null;
}

/** How `placement` compares with the best line found from the same view. */
export function judge(
  view: PlayerView,
  placement: Placement,
  msPerPiece: number,
  opts: Partial<SearchOptions> = {},
): Verdict | null {
  const { state, opts: within } = untilEnd(view, msPerPiece, opts);
  const first = compare(state, placement, within);
  if (!first?.facts.length) return first;
  // Blame only what a deeper search still sees, so noise is not criticised.
  const deep = compare(state, placement, { ...within, ...DEEP });
  if (!deep) return null;
  const kinds = new Set(first.facts.map((fact) => fact.kind));
  return { ...deep, facts: deep.facts.filter((f) => kinds.has(f.kind)) };
}
