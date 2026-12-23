import { expect, it } from "vitest";
import { TYPES } from "../src/core/board";
import type { Tetromino } from "../src/core/board";
import { DEFAULT_WEIGHTS, SITUATIONS, situationOf } from "../src/core/evaluate";
import { toFast } from "../src/core/fastBoard";
import {
  BOARD_FEATURES,
  boardFeatures,
  MOVE_FEATURES,
} from "../src/core/features";
import { boardFromRows } from "../src/core/position";
import { searchLines } from "../src/core/search";
import { FLAT_RAMP } from "../src/core/incoming";
import type { SearchState } from "../src/core/search";
// Reference scores for real TETRA LEAGUE matches, X+ rank, December 2026.
import cases from "./fixtures/trained-scores.json";

type Case = (typeof cases)[number];

const stateOf = (c: Case): SearchState => ({
  board: toFast(boardFromRows(c.rows)),
  current: c.current as Tetromino,
  hold: c.hold as Tetromino | null,
  canHold: true,
  queue: [...c.queue] as Tetromino[],
  unseen: TYPES,
  b2b: c.b2b,
  combo: c.combo,
  incoming: c.incoming,
  lockAt: 300,
  msPerPiece: 300,
  pieces: c.pieces,
  openerPhase: 14,
  garbageCap: 8,
  ramp: { ...FLAT_RAMP, garbageMultiplier: c.multiplier },
});

const close = (actual: ArrayLike<number>, expected: number[], what: string) => {
  expect(actual.length, what).toBe(expected.length);
  expected.forEach((value, i) =>
    expect(Math.abs(actual[i] - value), `${what} ${i}`).toBeLessThan(1e-3),
  );
};

it("reproduces the situation and features of real positions", () => {
  for (const [i, c] of cases.entries()) {
    const s = stateOf(c);
    expect(situationOf(s), `case ${i}`).toEqual(c.situation);
    const pending = c.incoming.reduce((sum, e) => sum + e.lines, 0);
    const found = boardFeatures(s.board, 0, s.hold, s.b2b, pending);
    close(found, c.features, `case ${i} feature`);
  }
});

it("reproduces the scores and best first move of real positions", () => {
  for (const [i, c] of cases.entries()) {
    const { lines } = searchLines(stateOf(c), { width: 6, moves: 8 });
    const scores = lines.slice(0, 3).map((line) => line.score);
    close(scores, c.scores, `case ${i} score`);
    // Lines that tie for best may come in either order.
    const firsts = lines
      .filter((line) => line.score > c.scores[0] - 1e-3)
      .map(({ moves: [{ piece, held, spin }] }) => ({ ...piece, held, spin }));
    expect(firsts, `case ${i}`).toContainEqual(c.first);
  }
}, 120000);

/** The named board features of a small board, rows given top down. */
function read(rows: string[], hold: Tetromino | null = null) {
  const board = toFast(boardFromRows(rows));
  const values = boardFeatures(board, 0, hold, -1);
  return Object.fromEntries(
    Object.keys(BOARD_FEATURES).map((name, i) => [name, values[i]]),
  );
}

it("counts holes and the cells covering them", () => {
  const f = read(["JJ........", "J.........", ".J........"]);
  expect([f.holes, f.covered, f.height]).toEqual([2, 3, 3]);
});

it("counts wells beyond the one kept for clearing", () => {
  const f = read(Array<string>(4).fill("J.JJ.JJJJJ"));
  expect([f.extraWells, f.readyLines]).toEqual([4, 0]);
  const one = read(Array<string>(4).fill("JJJJJJJJJ."));
  expect([one.extraWells, one.readyLines]).toEqual([0, 4]);
});

it("tells an open garbage hole from a covered one", () => {
  const open = read(Array<string>(2).fill("XXXX.XXXXX"));
  expect([open.holeOpen, open.overHole, open.ownRows]).toEqual([1, 0, 0]);
  const shut = read(["....J.....", "XXXX.XXXXX"]);
  expect([shut.holeOpen, shut.overHole, shut.ownRows]).toEqual([0, 2, 0.25]);
});

it("sees a T-spin double slot and a triple slot", () => {
  const double = read(["JJJJ......", "JJJ...JJJJ", "JJJJ.JJJJJ"]);
  expect([double.tSlot, double.tripleSlot]).toEqual([1, 0]);
  const triple = read(["JJ.JJJJJJJ", "JJ..JJJJJJ", "JJ.JJJJJJJ"]);
  expect(triple.tripleSlot).toBe(1);
});

it("has a finite weight for every feature and a whole network", () => {
  const names = [...Object.keys(MOVE_FEATURES), ...Object.keys(BOARD_FEATURES)];
  for (const set of ["base", ...SITUATIONS] as const) {
    const weights: Record<string, number> = DEFAULT_WEIGHTS[set];
    expect(Object.keys(weights).sort(), set).toEqual([...names].sort());
    expect(Object.values(weights).every(Number.isFinite), set).toBe(true);
  }
  // 32 units, each with 44 inputs and a bias, then 32 output weights.
  expect(DEFAULT_WEIGHTS.net).toHaveLength(45 * 32 + 32);
  expect(DEFAULT_WEIGHTS.net.every(Number.isFinite)).toBe(true);
});

it("fears a tall stack in every situation", () => {
  for (let mix = 0; mix < 2 ** SITUATIONS.length; mix++) {
    const danger = SITUATIONS.reduce(
      (sum, set, i) =>
        mix & (1 << i) ? sum + DEFAULT_WEIGHTS[set].danger : sum,
      DEFAULT_WEIGHTS.base.danger,
    );
    expect(danger, `situations ${mix}`).toBeLessThanOrEqual(-2);
  }
});
