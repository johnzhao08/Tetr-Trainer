// Compares a placement with the best line the search finds and names what
// makes the better line better.
import { cells, HEIGHT, TYPES, WIDTH } from "./board";
import type { Piece, Tetromino } from "./board";
import { DEFAULT_WEIGHTS } from "./evaluate";
import type { Weights } from "./evaluate";
import { BOARD_FEATURES, boardFeatures } from "./features";
import { columnHeights, FULL_ROW, lockFast, stackHeight } from "./fastBoard";
import type { FastBoard } from "./fastBoard";
import { canSpawn, fastMoves, footprint } from "./fastMoves";
import type { Placement } from "./game";
import { HOLE_WINDOW } from "./playStats";
import { toSearch } from "./playerView";
import type { PlayerView, Seen } from "./playerView";
import { DEFAULT_OPTIONS, linesAfter, pushedIn, scoreMove, searchLines } from "./search";
import type { Line, LineMove, SearchOptions } from "./search";

export type Fact =
  /** The better plan is sure to last at least as long: `alive` pieces. */
  | { kind: "topOut"; pieces: number; alive: number }
  /** The better plan reaches the goal of the run at move `at`; mine is not done by then. */
  | { kind: "finish"; at: number }
  /** Both plans up to the piece after `at`, or up to piece `within` when no later one counts. */
  | { kind: "payoff"; at: number; attack: number; mine: number; within?: number }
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
  /** The first moves that are as good as the best one, itself first. */
  good: LineMove[];
  /** The last of those is a quad that may clear new garbage too, for more. */
  more: boolean;
  mine: Line;
  loss: number;
  /** Attack the whole better plan makes more than mine, sure or not. */
  missed: number;
  /** What mine adds to the score of the drill, if it has one; null if it tops out. */
  own: number | null;
  facts: Fact[];
};

/** A line scoring below this has topped out. */
const DEAD_BELOW = -1e5;
/** Only lines that reach the goal of the run score more. */
const DONE_ABOVE = 500;
/**
 * How many pieces ahead a finish is looked for. For three, a search as wide as
 * `WIDE` misses next to nothing; for a fourth it is not enough.
 */
const FINISH_SOON = 3;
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
const { base } = DEFAULT_WEIGHTS;
/**
 * The search plays to win a match, so in a run about the garbage or the gaps
 * those have to count for more. Playing its plans then took 9 pieces instead of
 * 18 to dig 60 real match boards, 19 instead of 49 for ten rows of cheese and
 * 5.5 instead of 7.4 to repair a stack. It left 2.6 new gaps in 100 pieces, not 5.1.
 */
const DIG_WEIGHTS: Weights = { ...DEFAULT_WEIGHTS,
  base: { ...base, garbageRows: base.garbageRows + 4, overHole: base.overHole - 0.5 } };
const GAP_WEIGHTS: Weights = { ...DEFAULT_WEIGHTS, base: { ...base, holes: base.holes - 2 } };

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
export function piecesLeft({ ends, msPerPiece }: Pick<Seen, "ends" | "msPerPiece">) {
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

const tsds = (moves: readonly LineMove[]) =>
  moves.filter((m) => m.piece.type === "T" && m.spin === "full" && m.lines === 2).length;

/** Facts about the stack that is left behind. */
const STACK: readonly Fact["kind"][] = ["buriedHole", "hole", "noFit"];

/** Whether a fact still matters when the run ends within the plan `sure`. */
function counts(
  fact: Fact,
  ends: NonNullable<Seen["ends"]>,
  sure: readonly LineMove[],
  mine: readonly LineMove[],
) {
  const { kind } = fact;
  switch (ends.scores) {
    case "holes":
      return kind === "hole";
    case "lasting":
      return kind === "wastedT";
    case "chain":
      return kind === "brokeB2b" &&
        sure.some((move) => move.b2b > (ends.longest ?? fact.chain));
    case "cancel":
      return !STACK.includes(kind) && total(sure, "cancelled") > total(mine, "cancelled");
    case "tsd":
      return (kind === "payoff" || kind === "wastedT") &&
        tsds([sure[fact.at]]) > 0 && tsds(sure) > tsds(mine);
    case "other":
      return false;
  }
  // A goal reached by then ends the run, and one still out of reach fails it.
  if (hasGoal(ends)) return false;
  // No piece is left to use the stack or the chain, so only attack counts.
  if (kind === "brokeB2b" && fact.at === null) return false;
  return kind !== "tanked" && !STACK.includes(kind) && total(sure) > total(mine);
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

const total = (moves: readonly LineMove[], of: "attack" | "cancelled" | "garbage" = "attack") =>
  moves.reduce((sum, move) => sum + move[of], 0);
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

/** Whether one of `moves` ends a chain, which is the score of some drills. */
const endsChain = (b2b: number, moves: readonly LineMove[]) =>
  moves.some((move, i) => broke(move) && (i ? moves[i - 1].b2b : b2b) >= 1);

/** How many moves from here have attack that counts: all, unless that of the first pieces is the score. */
const windowOf = ({ ends }: Seen) => (ends?.scores === "first" ? ends.first! : Infinity);
const inTime = (state: Seen, moves: readonly LineMove[]) => moves.slice(0, windowOf(state));

/** What a line adds to the score of the drill, higher is better; 0 when it cannot be said. */
function scored(state: Seen, { moves }: Line) {
  const { ends, board } = state;
  const holes = (after: After) => feature(after.board, "holes");
  const left = () => [{ board, risen: 0 }, ...boardsAfter(board, moves)].map(holes);
  switch (ends?.scores) {
    // Every new one counts, even when a later piece opens it again. The drill's
    // own count leaves out those a piece can still slide into.
    case "holes":
      return left().reduce((sum, n, i, all) => sum - Math.max(0, n - (all[i - 1] ?? n)), 0);
    case "lasting":
      return -left().at(-1)!;
    case "chain":
      return Math.max(...moves.map((move) => move.b2b));
    case "cancel":
      return total(moves, "cancelled");
    case "tsd":
      return tsds(moves);
    case "first":
      return total(inTime(state, moves));
    case undefined: // Then it is the pieces it takes to reach the goal, if any.
      return ends?.garbage ? total(moves, "garbage") : ends?.clean ? -left().at(-1)! : 0;
  }
  return 0;
}

/** Facts about attack that is made or kept for later. */
const ATTACK: readonly Fact["kind"][] = ["payoff", "wastedT", "smallClear", "brokeB2b", "moreAttack"];

/** Whether more attack is any use to the score, unless attack itself is. */
function pays(state: Seen, mine: Line, best: Line) {
  const { ends } = state;
  if (ends?.scores === "first") return scored(state, best) > scored(state, mine);
  if (!ends || ends.scores || !hasGoal(ends)) return true;
  if (!ends.garbage) return false;
  // Digging comes first: as much garbage as with mine after every piece, or more in all.
  const dug = ({ moves }: Line, pieces?: number) => total(moves.slice(0, pieces), "garbage");
  return dug(best) > dug(mine) || mine.moves.every((_, i) => dug(best, i + 1) >= dug(mine, i + 1));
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
  const window = windowOf(state);
  // Only used for attack, so what comes after the window is left out.
  const always: Always = (pieces, so) => {
    const timely = Math.min(pieces, window);
    return so(mine.moves.slice(0, timely)) && others(timely).every(so);
  };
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

  // A Surge is not missed while my plan holds on to the chain for one as big,
  // but it has to come out while attack still counts.
  const kept = Math.min(piecesLeft(state), window) > mine.moves.length;
  const loaded = ({ surge }: LineMove) => surge > 0 && (kept
    ? mine.moves.every((move) => !broke(move) || move.surge >= surge)
    : inTime(state, mine.moves).some((move) => move.surge >= surge));
  const { count: mineSure, done, more } = certain(state, mine.moves);
  const { ends } = state;
  // The goal ends the run, so nothing else counts once a plan reaches it, but
  // for what the drill is scored on.
  const near = plan.done && plan.count <= FINISH_SOON;
  if (near && !ends?.scores) {
    if (!done || plan.count < mineSure) facts.push({ kind: "finish", at: plan.count - 1 });
    return facts;
  }
  // How much more the better plan sends in all.
  const gain = (moves: readonly LineMove[]) =>
    total(inTime(state, best.moves)) - total(inTime(state, moves));
  const at = sure.findIndex((move) => move.attack >= PAYOFF_ATTACK);
  const within = Math.min(at + 2, window);
  const soon = mine.moves.slice(0, within);
  if (loss > MEDIUM_GAP && at >= 0 && at <= PAYOFF_SOON && mineSure >= soon.length) {
    const attack = total(sure.slice(0, within));
    const without = (moves: readonly LineMove[]) =>
      moves.every((move) => move.attack < PAYOFF_ATTACK) && attack - total(moves) >= ATTACK_GAP;
    // What comes a few pieces later is late, not missed.
    const missed = always(mine.moves.length, (moves) => gain(moves) >= ATTACK_GAP);
    if (missed && !loaded(sure[at]) && always(within, without))
      facts.push({ kind: "payoff", at, attack, mine: total(soon), ...(within < at + 2 && { within }) });
  }

  // Everything below compares what the two first moves did.
  if (loss <= AS_GOOD) return facts;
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
    // cashed in its Surge, send more in all and do not play for the chain.
    const used = at < 0 || !broke(sure[at]) || (!!sure[at].surge && ahead(sure, always, at));
    if (used && (!my.surge || gain(mine.moves) >= 0 || state.keepChain))
      facts.push({ kind: "brokeB2b", chain: state.b2b, at: at < 0 ? null : at });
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
  const late = ends?.scores === "lasting" ? HOLE_WINDOW : best.moves.length;
  // A plan that ends a long chain ends what a run for the longest one is about.
  const cashes = ends?.scores === "chain" && endsChain(state.b2b, best.moves);
  const over = near || (done && mineSure <= FINISH_SOON) || piecesLeft(state) <= late;
  const last = ends && (over || cashes);
  // A plan that does worse than mine on the score is not better in such a drill.
  const worse = scored(state, best) < scored(state, mine);
  const attacks = pays(state, mine, best);
  // An attack has to come while it counts, and a sum of them to stop there.
  const inside = (fact: Fact) => window >= Math.max(best.moves.length, mine.moves.length) ||
    ("at" in fact && fact.at !== null && fact.at < window);
  const matters = (fact: Fact) => fact.kind === "topOut" ||
    (!worse && (!ATTACK.includes(fact.kind) || (attacks && inside(fact))) &&
      (!last || counts(fact, ends, sure, mine.moves)));
  const left = facts.filter(matters);
  const known = sure.length === best.moves.length && mineSure === mine.moves.length;
  const all: Fact = { kind: "moreAttack", attack: total(sure), mine: total(mine.moves) };
  const short = (moves: readonly LineMove[]) => all.attack - total(moves) >= ATTACK_GAP;
  const plain = loss > LARGE_GAP && !left.length && known && !more && matters(all);
  if (plain && !best.moves.some(loaded) && short(mine.moves) &&
    others(best.moves.length).every(short)) left.push(all);
  return left;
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

/**
 * After how many pieces `line` surely reaches the goal of the run, if it does.
 * With another score that says nothing, but for the move that ends it now.
 */
function goalAt(state: Seen, { moves }: Line) {
  const { done, count } = certain(state, moves);
  return done && (!state.ends?.scores || count === 1) ? count : Infinity;
}

/** My plan next to the best one. Null when the move cannot be scored or every line tops out. */
function besides(
  state: Seen,
  { landing: piece, held, spin }: Placement,
  opts: Partial<SearchOptions>,
  mineOpts = opts,
  plans = searchLines(state, opts).lines,
) {
  const move = { piece, held, spin };
  const mine = scoreMove(state, move, mineOpts);
  if (!mine) return null;
  // In a drill with a score of its own, only a plan that does as well on it is
  // better. Anything beats a top out, though.
  const [own, alive] = [scored(state, mine), mine.score >= DEAD_BELOW];
  const lines = plans.filter((line) => !alive || scored(state, line) >= own);
  const top = lines[0] ?? mine;
  const first = goalAt(state, mine);
  const asSoon = first < Infinity && first <= goalAt(state, top);
  const best = top.score > mine.score && !asSoon ? top : mine;
  if (best.score < DEAD_BELOW) return null;
  // When only the best line reaches the goal soon, the loss is in pieces: up to
  // where mine does, or at least one more than was searched.
  const later = best.score > DONE_ABOVE && Math.abs(mine.score) < DONE_ABOVE;
  const until = first < Infinity ? first : mine.moves.length + 1;
  const loss = later ? until - best.moves.length : best.score - mine.score;
  return { move, mine, best, lines, loss, own: alive ? own : null };
}

function compare(
  state: Seen,
  placement: Placement,
  opts: Partial<SearchOptions>,
  mineOpts?: Partial<SearchOptions>,
  plans?: Line[],
): Verdict | null {
  const found = besides(state, placement, opts, mineOpts, plans);
  if (!found) return null;
  const { move, mine, best, lines, loss, own } = found;
  const mineAs = mineOpts ?? opts;
  const longest = mineAs.depth ?? DEFAULT_OPTIONS.depth;
  const others = (pieces: number) =>
    linesAfter(state, move, { ...mineAs, depth: Math.min(pieces, longest) })
      .filter((line) => line.score >= DEAD_BELOW)
      .map((line) => line.moves);
  const facts = factsFor(state, mine, best, others);
  // The text says where the player's piece went, not which clear it made.
  const yours = spot(state.board, { ...mine.moves[0], spin: null });
  const theirs = spot(state.board, best.moves[0]);
  const { count, more } = sureOf(state, best.moves);
  const shown = { ...best, moves: best.moves.slice(0, count) };
  const good = [best, ...lines.filter((line) => line !== best)]
    .filter((line) => best.score - line.score <= AS_GOOD)
    .map((line) => line.moves[0]);
  const missed = total(inTime(state, best.moves)) - total(inTime(state, mine.moves));
  const result = { best: shown, good, more, mine, loss, missed, own, facts };
  return { ...theirs, yours, index: placement.index, ...result };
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
  // Every piece can add one to the chain, so past this the longest one stands.
  state.keepChain = ends?.scores === "chain" && state.b2b + left > (ends.longest ?? 0);
  const gapless = ends?.clean || ends?.scores === "holes" || ends?.scores === "lasting";
  const weights = ends?.garbage ? DIG_WEIGHTS : gapless ? GAP_WEIGHTS : DEFAULT_WEIGHTS;
  const within = { weights, ...opts, depth };
  if (!ends || ends.scores) return { state, opts: within };
  if (hasGoal(ends)) state.reached = (board, lines, pieces) =>
      pieces <= FINISH_SOON && reached(state, board, lines);
  else if (left === depth) state.finalPieces = left;
  return { state, opts: within };
}

/** The first move of the best line, what it takes to describe it, and what the line is worth. */
export type Best = Spot & { move: LineMove; score: number };

/** Null when nothing can be placed. */
export function bestFrom(
  view: PlayerView,
  msPerPiece: number,
  opts: Partial<SearchOptions> = {},
): Best | null {
  const { state, opts: within } = untilEnd(view, msPerPiece, opts);
  const [line] = searchLines(state, within).lines;
  if (!line) return null;
  const [move] = line.moves;
  return { ...spot(state.board, move), move, score: line.score };
}

/** How `placement` compares with the best line found from the same view. */
export function judge(
  view: PlayerView,
  placement: Placement,
  msPerPiece: number,
  opts: Partial<SearchOptions> = {},
): Verdict | null {
  if (view.ends?.scores === "rules") return null;
  const { state, opts: within } = untilEnd(view, msPerPiece, opts);
  const { lines: plans } = searchLines(state, within);
  const first = compare(state, placement, within, within, plans);
  if (!first || first.loss <= AS_GOOD) return first;
  const wide = { ...within, width: WIDE };
  if (!first.facts.length) {
    const fair = compare(state, placement, within, wide, plans);
    return fair && { ...fair, facts: [] };
  }
  // Blame only what a deeper search still sees, so noise is not criticised.
  const deep = compare(state, placement, { ...within, ...DEEP }, { ...wide, moves: DEEP.moves });
  if (!deep) return null;
  const kinds = new Set(first.facts.map((fact) => fact.kind));
  return { ...deep, facts: deep.facts.filter((f) => kinds.has(f.kind)) };
}

/** What to beat with another move from the same view: `best` and `own` of a verdict. */
export type Mark = { best: number; own: number | null };

/**
 * Whether the coach finds a move as good as the best one: next to the plan it
 * beat the mistake with, or in the search that `judge` starts with. Its wider
 * ones take too long to wait for, so only a move that does better in the drill
 * gets them: fewer plans are left that could beat it.
 */
export function isAsGood(view: PlayerView, placement: Placement, msPerPiece: number, mark: Mark) {
  const { state, opts } = untilEnd(view, msPerPiece, {});
  const { landing: piece, held, spin } = placement;
  const line = scoreMove(state, { piece, held, spin }, { ...opts, width: WIDE });
  if (!line) return false;
  const [score, own] = [scored(state, line), mark.own ?? -Infinity];
  if (score < own) return false;
  const near = (loss = Infinity) => loss <= AS_GOOD;
  return near(mark.best - line.score) || near(besides(state, placement, opts)?.loss) ||
    (score > own && near(judge(view, placement, msPerPiece)?.loss));
}
