// Compares a placement with the best line the search finds and names what
// makes the better line better.
import { cells, TYPES } from "./board";
import type { Piece, Tetromino } from "./board";
import { BOARD_FEATURES, boardFeatures } from "./features";
import { lockFast } from "./fastBoard";
import type { FastBoard } from "./fastBoard";
import { fastMoves } from "./fastMoves";
import type { Placement } from "./game";
import { toSearch } from "./playerView";
import type { PlayerView } from "./playerView";
import { scoreMove, searchLines } from "./search";
import type { Line, LineMove, SearchOptions, SearchState } from "./search";

export type Fact =
  | { kind: "topOut"; pieces: number }
  | { kind: "payoff"; at: number; attack: number; mine: number }
  | { kind: "tanked"; lines: number; cancelled: number }
  | { kind: "brokeB2b"; chain: number }
  | { kind: "wastedT"; at: number | null }
  /**
   * `added` is false when the hole was already covered that deep, `cleared` is
   * the garbage rows the better move clears.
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

export type Verdict = {
  index: number;
  best: Line;
  mine: Line;
  loss: number;
  facts: Fact[];
  /** The better landing lies under other blocks, so it cannot be dropped in. */
  tucked: boolean;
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
/** One risen line is routine; two or more is worth holding back. */
const TANKED = 2;
/** One type without a clean spot is normal, since S and Z often lack one. */
const NO_FIT = 2;
/** A wider, longer search that a fact has to survive. */
const DEEP = { width: 24, moves: 24 };

const feature = (board: FastBoard, name: keyof typeof BOARD_FEATURES) =>
  boardFeatures(board, 0, null, -1)[Object.keys(BOARD_FEATURES).indexOf(name)];

/** Piece types with a landing on `board` that adds no hole. */
export function cleanFits(board: FastBoard): Tetromino[] {
  const holes = feature(board, "holes");
  return TYPES.filter((type) =>
    fastMoves(board, type).some(
      ({ piece }) => feature(lockFast(board, piece).board, "holes") <= holes,
    ),
  );
}

const total = (moves: readonly LineMove[]) =>
  moves.reduce((sum, move) => sum + move.attack, 0);
const broke = (move: LineMove) => move.lines > 0 && move.b2b < 0;
const small = (move: LineMove) => !move.spin && (move.lines === 1 || move.lines === 2);
const spun = (move: LineMove) => !!move.spin && move.lines > 0;
const wasted = (move: LineMove) => move.piece.type === "T" && !spun(move);

/** What the best line does better, most important first. */
export function factsFor(state: SearchState, mine: Line, best: Line): Fact[] {
  const loss = best.score - mine.score;
  const my = mine.moves[0];
  const their = best.moves[0];
  const facts: Fact[] = [];
  if (mine.score < DEAD_BELOW && best.score >= DEAD_BELOW)
    facts.push({ kind: "topOut", pieces: mine.moves.length });

  const at = best.moves.findIndex((move) => move.attack >= PAYOFF_ATTACK);
  if (loss > MEDIUM_GAP && at >= 0 && at <= PAYOFF_SOON) {
    const soon = mine.moves.slice(0, at + 2);
    const attack = total(best.moves.slice(0, at + 2));
    const none = soon.every((move) => move.attack < PAYOFF_ATTACK);
    if (none && attack - total(soon) >= ATTACK_GAP)
      facts.push({ kind: "payoff", at, attack, mine: total(soon) });
  }

  // Everything below compares what the two first moves did.
  if (loss <= SMALL_GAP) return facts;
  if (my.tanked >= TANKED && their.tanked === 0)
    facts.push({ kind: "tanked", lines: my.tanked, cancelled: their.cancelled });
  if (state.b2b >= 1 && broke(my) && !broke(their))
    facts.push({ kind: "brokeB2b", chain: state.b2b });
  if (wasted(my) && !wasted(their)) {
    const t = best.moves.findIndex((m) => m.piece.type === "T" && spun(m));
    facts.push({ kind: "wastedT", at: t < 0 ? null : t });
  }
  const mineBoard = lockFast(state.board, my.piece).board;
  const bestBoard = lockFast(state.board, their.piece).board;
  // `overHole` is one more than the rows on top of the hole, or 0 when open.
  const above = (b: FastBoard) => Math.max(0, feature(b, "overHole") - 1);
  const rows = above(mineBoard);
  const less = above(bestBoard);
  if (rows > 0 && less < rows) {
    const added = rows > above(state.board);
    const cleared = their.garbage;
    facts.push({ kind: "buriedHole", rows, best: less, added, cleared });
  }
  if (small(my) && !small(their))
    facts.push({ kind: "smallClear", lines: my.lines, attack: my.attack });

  if (loss > MEDIUM_GAP) {
    const cells = feature(mineBoard, "holes") - feature(bestBoard, "holes");
    if (cells > 0) facts.push({ kind: "hole", cells });
    const left = cleanFits(mineBoard);
    const open = cleanFits(bestBoard);
    const types = open.filter((type) => !left.includes(type));
    if (open.length - left.length >= NO_FIT)
      facts.push({ kind: "noFit", types });
  }
  if (loss > LARGE_GAP && !facts.length) {
    const attack = total(best.moves);
    if (attack - total(mine.moves) >= ATTACK_GAP)
      facts.push({ kind: "moreAttack", attack, mine: total(mine.moves) });
  }
  return facts;
}

const underBlocks = ({ rows }: FastBoard, piece: Piece) =>
  cells(piece).some(([x, y]) => rows.some((row, i) => i > y && (row >> x) & 1));

/** Null when the move cannot be scored or every line tops out. */
function compare(
  state: SearchState,
  { landing: piece, held, spin, index }: Placement,
  opts: Partial<SearchOptions>,
): Verdict | null {
  const mine = scoreMove(state, { piece, held, spin }, opts);
  if (!mine) return null;
  const top = searchLines(state, opts).lines[0];
  const best = top && top.score > mine.score ? top : mine;
  if (best.score < DEAD_BELOW) return null;
  const facts = factsFor(state, mine, best);
  const tucked = underBlocks(state.board, best.moves[0].piece);
  return { index, best, mine, loss: best.score - mine.score, facts, tucked };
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
  if (!first?.facts.length) return first;
  // Blame only what a deeper search still sees, so noise is not criticised.
  const deep = compare(state, placement, { ...opts, ...DEEP });
  if (!deep) return null;
  const kinds = new Set(first.facts.map((fact) => fact.kind));
  return { ...deep, facts: deep.facts.filter((f) => kinds.has(f.kind)) };
}
