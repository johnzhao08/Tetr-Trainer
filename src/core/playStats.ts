// Numbers measured from the kept placements of a run, so undone placements
// never count. See rankGoals.ts for what each rank reaches.
import type { Spin } from "./attack";
import type { Board, Tetromino } from "./board";
import { toFast } from "./fastBoard";
import { BOARD_FEATURES, boardFeatures } from "./features";
import type { MetricId } from "./progress";

export type PlayPiece = {
  before: Board;
  /** Right after the lock and line clears, before any garbage rises. */
  after: Board;
  type: Tetromino;
  spin: Spin;
  cleared: number;
  garbageCleared: number;
  attack: number;
  /** Drill time when the piece locked. */
  atMs: number;
  keys: number;
  optimalKeys: number;
};

/** A rise in the number of holes counts when it lasts for this many pieces. */
export const HOLE_WINDOW = 14;
const HOLES = Object.keys(BOARD_FEATURES).indexOf("holes");

const holes = (board: Board) => boardFeatures(toFast(board), 0, null, -1)[HOLES];
const sameBoard = (a: Board, b: Board) =>
  a.every((row, y) => row.every((cell, x) => cell === b[y][x]));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** How far pieces raised the hole count for HOLE_WINDOW pieces, per 100 pieces. */
function lastingHoles(pieces: readonly PlayPiece[]): number | undefined {
  const after = pieces.map((p) => holes(p.after));
  // Board changed between two locks: garbage rose, which is not a misplay.
  const rose = pieces.map(
    (p, j) => j + 1 < pieces.length && !sameBoard(p.after, pieces[j + 1].before),
  );
  let total = 0;
  let counted = 0;
  for (let i = 0; i + HOLE_WINDOW < pieces.length; i++) {
    if (rose.slice(i, i + HOLE_WINDOW).includes(true)) continue;
    counted++;
    const start = holes(pieces[i].before);
    if (after[i] > start)
      // Starts at this piece's own board, so later holes are not counted here.
      total += Math.max(
        0,
        Math.min(...after.slice(i, i + HOLE_WINDOW + 1)) - start,
      );
  }
  return counted ? (total * 100) / counted : undefined;
}

/** A stat is left out when the run has nothing to measure it on. */
export function playStats(pieces: readonly PlayPiece[]) {
  const out: Partial<Record<MetricId, number>> = {};
  const n = pieces.length;
  if (!n) return out;
  const ts = pieces.filter((p) => p.type === "T");
  if (ts.length)
    out.wastedT =
      ts.filter((p) => p.spin === null || p.cleared === 0).length / ts.length;
  const clears = pieces.filter((p) => p.cleared > 0);
  if (clears.length)
    out.plainClears =
      clears.filter((p) => p.spin === null && p.cleared < 4).length /
      clears.length;
  const holesLeft = lastingHoles(pieces);
  if (holesLeft !== undefined) out.lastingHoles = holesLeft;
  if (n >= 7)
    out.best7 = Math.max(
      ...pieces.map((_, i) => sum(pieces.slice(i, i + 7).map((p) => p.attack))),
    );
  out.digPerPiece = sum(pieces.map((p) => p.garbageCleared)) / n;
  // The first piece's time runs from the start of the drill.
  if (n >= 10)
    out.slow10Ms = Math.max(
      ...pieces.slice(9).map((p, i) => p.atMs - (i ? pieces[i - 1].atMs : 0)),
    );
  out.wastedKeys = sum(pieces.map((p) => Math.max(0, p.keys - p.optimalKeys)));
  return out;
}
