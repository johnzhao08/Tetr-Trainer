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
import { linesAfter, pushedIn, scoreMove, searchLines } from "./search";
import type { Line, LineMove, SearchOptions } from "./search";

export type Fact =
  /** The better plan is sure to last at least as long: `alive` pieces. */
  | { kind: "topOut"; pieces: number; alive: number }
  | { kind: "payoff"; at: number; attack: number; mine: number }
  | { kind: "tanked"; lines: number; cancelled: number }
  /** Move `at` of the better plan is its first clear, if it has one. */
  | { kind: "brokeB2b"; chain: number; at: number | null }
  /** Move `at` spins a T; `kept` means that very T waits in hold for it. */
  | { kind: "wastedT"; at: number; kept: boolean }
  /**
   * About the garbage row that was on top before the move, whose hole had
   * `before` rows on it then. `cleared` is the garbage rows the better move
   * clears when that row is one of them, or else 0.
   */
  | {
      kind: "buriedHole";
      rows: number;
      before: number;
      best: number;
      cleared: number;
    }
  /** Move `at` of the better plan is the bigger clear. */
  | { kind: "smallClear"; lines: number; attack: number; at: number }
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
  /** The last of those is a quad that may clear new garbage too, for more. */
  more: boolean;
  mine: Line;
  loss: number;
  facts: Fact[];
};

/** A line scoring below this has topped out. */
const DEAD_BELOW = -1e5;
/** Score gaps under these are noise; less visible facts need a wider one. */
const [SMALL_GAP, MEDIUM_GAP, LARGE_GAP] = [0.5, 1, 2];
/** One clear worth this much (a quad or a T-spin double) is a real payoff. */
const PAYOFF_ATTACK = 4;
/** A payoff further off than this piece index is too vague to plan for. */
const PAYOFF_SOON = 3;
/** Fewer lines of difference than this could come from timing alone. */
const ATTACK_GAP = 3;
/** A clear is only worth waiting for when it sends this much more. */
const LEAD = 2;
/** One risen line is routine; two or more is worth holding back. */
const TANKED = 2;
/** A clear that sends more than this is not a small one. */
const SMALL_ATTACK = 2;
/** One type without a clean spot is normal, since S and Z often lack one. */
const NO_FIT = 2;
/** A wider search that a fact has to survive. */
const DEEP = { width: 24, moves: 24 };
/** My own move is searched wider still: a plan passed over is a wrong claim against it. */
const WIDE = 200;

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

type After = { board: FastBoard; risen: number };

/** The board after each of `moves`, and the garbage risen under it by then. */
function boardsAfter(board: FastBoard, moves: readonly LineMove[]): After[] {
  let risen = 0;
  return moves.map((move) => {
    board = lockFast(board, { ...move.piece, y: move.piece.y - risen }).board;
    risen += move.tanked;
    return { board, risen };
  });
}

/**
 * Whether an open column stands on risen garbage. What is under it then depends
 * on the new hole, which nobody knows yet, so the counts below are NaN: neither
 * more nor less than any other.
 */
const unknown = ({ board, risen }: After) => risen > 0 && columnHeights(board).includes(0);

/** Buried gaps with the `risen` lines under `board`: one more for each. */
const gaps = (after: After) =>
  unknown(after) ? NaN : feature(after.board, "holes") + after.risen;

/**
 * Whether the better plan spares me something bad, counted after each piece of
 * both plans. It is no reason when that plan has more of it later, or as much
 * as mine from the second piece on.
 */
const spares = (mine: readonly number[], best: readonly number[]) =>
  best.every((bad, i) => bad <= mine[i]) && (best.length < 2 || best[1] < mine[1]);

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

/**
 * How many of `moves` go as planned wherever the holes of the garbage that
 * rises meanwhile are. `more` when the last of them is a quad whose I may sink
 * into the new rows: it still clears four, but with garbage among them.
 */
function certain({ board, cheese }: Seen, moves: readonly LineMove[]) {
  let risen = 0;
  for (const [i, move] of moves.entries()) {
    // The search counts risen garbage in `y`, but this board leaves it out.
    const piece = { ...move.piece, y: move.piece.y - risen };
    if (risen && dependsOnHole(board, piece, move.spin))
      return move.lines === 4 ? { count: i + 1, more: true } : { count: i, more: false };
    board = lockFast(board, piece).board;
    risen += move.tanked;
    // The search knows nothing of the rows a dig drill pushes in.
    if (pushedIn(cheese, board, risen)) return { count: i + 1, more: false };
  }
  return { count: moves.length, more: false };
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
  return count < plan.count ? { count, more: false } : plan;
}

const total = (moves: readonly LineMove[]) =>
  moves.reduce((sum, move) => sum + move.attack, 0);
const risenIn = (moves: readonly LineMove[]) =>
  moves.reduce((sum, move) => sum + move.tanked, 0);
const broke = (move: LineMove) => move.lines > 0 && move.b2b < 0;
const small = (move: LineMove) => !move.spin && (move.lines === 1 || move.lines === 2);
const spun = (move: LineMove) => !!move.spin && move.lines > 0;
const wasted = (move: LineMove) => move.piece.type === "T" && !spun(move);

/** Whether the T that `my` played waits in hold in `moves` until move `at`. */
function keepsT(
  hold: Tetromino | null,
  my: LineMove,
  moves: readonly LineMove[],
  at: number,
) {
  const stored = my.held ? hold === "T" && !moves[0].held : moves[0].held;
  const waits = moves.slice(1, at).every((move) => !move.held);
  return stored && waits && moves[at].held;
}

/** Whether something is so however my first move goes on for that many pieces. */
type Always = (pieces: number, so: (moves: readonly LineMove[]) => boolean) => boolean;

/** Whether move `at` of `best` alone sends clearly more than I can by then. */
const ahead = (best: readonly LineMove[], always: Always, at: number) =>
  always(at + 1, (mine) => best[at].attack >= total(mine) + LEAD);

/** Rows on top of the hole in the top garbage row, 0 when it is open. */
const above = (board: FastBoard) => Math.max(0, feature(board, "overHole") - 1);

/** The same after each of `moves` for the row that is on top now, 0 once cleared. */
function depths(board: FastBoard, moves: readonly LineMove[]) {
  let there = true;
  let risen = 0;
  return moves.map((move) => {
    const piece = { ...move.piece, y: move.piece.y - risen };
    there &&= keepsTopGarbage(board, piece);
    board = lockFast(board, piece).board;
    risen += move.tanked;
    return there ? above(board) : 0;
  });
}

/**
 * What the best line does better, most important first. `others` are the ways my
 * move can go on besides `mine`: what one of those gets as well is not missed.
 */
export function factsFor(
  state: Seen,
  mine: Line,
  best: Line,
  others: (pieces: number) => LineMove[][] = () => [],
): Fact[] {
  const always: Always = (pieces, so) =>
    so(mine.moves.slice(0, pieces)) && others(pieces).every(so);
  const loss = best.score - mine.score;
  const my = mine.moves[0];
  const their = best.moves[0];
  const facts: Fact[] = [];
  const sure = best.moves.slice(0, sureOf(state, best.moves).count);
  if (mine.score < DEAD_BELOW && best.score >= DEAD_BELOW) {
    const [pieces, alive] = [mine.moves.length, survived(state, sure)];
    if (alive >= pieces) facts.push({ kind: "topOut", pieces, alive });
  }

  // A Surge is not missed while my plan holds on to the chain for one as big.
  const loaded = ({ surge }: LineMove) =>
    surge > 0 && mine.moves.every((move) => !broke(move) || move.surge >= surge);
  const { count: mineSure, more } = certain(state, mine.moves);
  // How much more the better plan sends in all.
  const gain = (moves: readonly LineMove[]) => total(best.moves) - total(moves);
  const at = sure.findIndex((move) => move.attack >= PAYOFF_ATTACK);
  const soon = mine.moves.slice(0, at + 2);
  if (loss > MEDIUM_GAP && at >= 0 && at <= PAYOFF_SOON && mineSure >= soon.length) {
    const attack = total(sure.slice(0, at + 2));
    const without = (moves: readonly LineMove[]) =>
      moves.every((move) => move.attack < PAYOFF_ATTACK) && attack - total(moves) >= ATTACK_GAP;
    // What comes a few pieces later is late, not missed.
    const missed = always(mine.moves.length, (moves) => gain(moves) >= ATTACK_GAP);
    if (missed && !loaded(sure[at]) && always(at + 2, without))
      facts.push({ kind: "payoff", at, attack, mine: total(soon) });
  }

  // Everything below compares what the two first moves did.
  if (loss <= SMALL_GAP) return facts;
  // The two plans next to each other, for as long as both are sure.
  const both = Math.min(sure.length, mineSure);
  const [ours, theirs] = [mine.moves.slice(0, both), sure.slice(0, both)];
  // What rises is sure even when the hole in it changes the move after that.
  const later = risenIn(sure.slice(0, Math.max(both, 2)));
  if (my.tanked >= TANKED && their.tanked === 0 && later < risenIn(ours))
    facts.push({ kind: "tanked", lines: my.tanked, cancelled: their.cancelled });
  if (state.b2b >= 1 && broke(my) && !broke(their)) {
    const at = sure.findIndex((move) => move.lines > 0);
    // Keeping it is worth something unless the plan ends it for no more, or I
    // cashed in its Surge and send more in all.
    const used = at < 0 || !broke(sure[at]) || (!!sure[at].surge && ahead(sure, always, at));
    if (used && (!my.surge || gain(mine.moves) >= 0)) facts.push({ kind: "brokeB2b", chain: state.b2b, at: at < 0 ? null : at });
  }
  if (wasted(my) && !wasted(their)) {
    const spins = (m: LineMove, i: number) =>
      m.piece.type === "T" && spun(m) && ahead(sure, always, i);
    const at = sure.findIndex(spins);
    if (at >= 0 && !sure.slice(0, at).some(wasted))
      facts.push({ kind: "wastedT", at, kept: keepsT(state.hold, my, best.moves, at) });
  }
  const mineBoard = lockFast(state.board, my.piece).board;
  const bestBoard = lockFast(state.board, their.piece).board;
  const rows = oneHole(state.board) ? above(mineBoard) : 0;
  const less = above(bestBoard);
  // Compare one and the same hole: a clear can bring up another garbage row.
  const dug = !keepsTopGarbage(state.board, their.piece);
  if (rows > 0 && keepsTopGarbage(state.board, my.piece) && (dug || less < rows)) {
    const before = above(state.board);
    const [best, cleared] = dug ? [0, their.garbage] : [less, 0];
    const [mineOn, bestOn] = [ours, theirs].map((moves) => depths(state.board, moves));
    if (spares(mineOn, bestOn))
      facts.push({ kind: "buriedHole", rows, before, best, cleared });
  }
  if (small(my) && my.attack <= SMALL_ATTACK && !small(their)) {
    const at = sure.findIndex((_, i) => ahead(sure, always, i));
    if (at >= 0 && !sure.slice(0, at).some(small))
      facts.push({ kind: "smallClear", lines: my.lines, attack: my.attack, at });
  }

  const pushed = [mineBoard, bestBoard].some((b) => pushedIn(state.cheese, b));
  if (loss > MEDIUM_GAP && !pushed) {
    const [mineOn, bestOn] = [ours, theirs].map((moves) => boardsAfter(state.board, moves));
    // How much less the better move leaves, as long as the rest of its plan keeps to that.
    const less = (count: (after: After) => number) => {
      const [mine, best] = [mineOn.map(count), bestOn.map(count)];
      return spares(mine, best) ? mine[0] - best[0] : 0;
    };
    const cells = less(gaps);
    // Risen garbage adds to the gaps, but my piece has to leave some itself.
    if (cells > 0 && less(({ board }) => feature(board, "holes")) > 0)
      facts.push({ kind: "hole", cells });
    const clean = ({ board, risen }: After) => cleanFits(board, risen);
    const homeless = (after: After) =>
      unknown(after) ? NaN : TYPES.length - clean(after).length;
    if (less(homeless) >= NO_FIT) {
      const left = clean(mineOn[0]);
      const types = clean(bestOn[0]).filter((type) => !left.includes(type));
      facts.push({ kind: "noFit", types });
    }
  }
  const known = sure.length === best.moves.length && mineSure === mine.moves.length;
  if (loss > LARGE_GAP && !facts.length && known && !more) {
    const attack = total(best.moves);
    const short = (moves: readonly LineMove[]) => attack - total(moves) >= ATTACK_GAP;
    if (!best.moves.some(loaded) && short(mine.moves) && others(best.moves.length).every(short))
      facts.push({ kind: "moreAttack", attack, mine: total(mine.moves) });
  }
  return facts;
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

/** Null when the move cannot be scored or every line tops out. */
function compare(
  state: Seen,
  { landing: piece, held, spin, index }: Placement,
  opts: Partial<SearchOptions>,
  mineOpts = opts,
): Verdict | null {
  const move = { piece, held, spin };
  const mine = scoreMove(state, move, mineOpts);
  if (!mine) return null;
  const top = searchLines(state, opts).lines[0];
  const best = top && top.score > mine.score ? top : mine;
  if (best.score < DEAD_BELOW) return null;
  const others = (depth: number) =>
    linesAfter(state, move, { ...mineOpts, depth })
      .filter((line) => line.score >= DEAD_BELOW)
      .map((line) => line.moves);
  const facts = factsFor(state, mine, best, others);
  const loss = best.score - mine.score;
  // The text says where the player's piece went, not which clear it made.
  const yours = spot(state.board, { ...mine.moves[0], spin: null });
  const theirs = spot(state.board, best.moves[0]);
  const { count, more } = sureOf(state, best.moves);
  const shown = { ...best, moves: best.moves.slice(0, count) };
  return { ...theirs, yours, index, best: shown, more, mine, loss, facts };
}

/** How `placement` compares with the best line found from the same view. */
export function judge(
  view: PlayerView,
  placement: Placement,
  msPerPiece: number,
  opts: Partial<SearchOptions> = {},
): Verdict | null {
  const state = toSearch(view, msPerPiece);
  const first = compare(state, placement, opts);
  if (!first || first.loss <= SMALL_GAP) return first;
  const again = (more: Partial<SearchOptions>) =>
    compare(state, placement, more, { ...more, width: WIDE });
  if (!first.facts.length) {
    const fair = again(opts);
    return fair && { ...fair, facts: [] };
  }
  // Blame only what a deeper search still sees, so noise is not criticised.
  const deep = again({ ...opts, ...DEEP });
  if (!deep) return null;
  const kinds = new Set(first.facts.map((fact) => fact.kind));
  return { ...deep, facts: deep.facts.filter((f) => kinds.has(f.kind)) };
}
