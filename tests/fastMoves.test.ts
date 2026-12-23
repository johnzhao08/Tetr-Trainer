import { describe, expect, it } from "vitest";
import { emptyBoard, HEIGHT, lock, TYPES } from "../src/core/board";
import type { Board, Tetromino } from "../src/core/board";
import { FULL_ROW, hashBoard, lockFast, stackHeight, toFast } from "../src/core/fastBoard";
import type { FastBoard } from "../src/core/fastBoard";
import { fastMoves, footprint } from "../src/core/fastMoves";
import { boardFromRows } from "../src/core/position";
import { nextRandom } from "../src/core/rng";
import { findPlacements, findSpins } from "../src/core/spins";
import { boardOf, STRUCTURES } from "../src/core/structures";
// 277 placements from one real TETRA LEAGUE match (X+ rank, December 2026).
import match from "./fixtures/real-match.json";

/** Seeded columns of random heights with holes, as in spins.test.ts. */
function messy(seed: number, rows: number, gaps = 0.25): Board {
  const rng = { rng: seed };
  const board = emptyBoard();
  for (let x = 0; x < 10; x++) {
    const h = 3 + Math.floor(nextRandom(rng) * (rows - 3));
    for (let y = 0; y < h; y++)
      if (nextRandom(rng) > gaps) board[y][x] = y % 3 ? "X" : "J";
  }
  return board;
}

// Tall boards cover the search that starts at spawn instead of above the stack.
const BOARDS: Board[] = [
  emptyBoard(),
  boardFromRows(Array<string>(4).fill("XXXXXXXXX.")), // an I clears it all
  ...match.map((m) => boardFromRows(m.rows)),
  ...STRUCTURES.map(boardOf),
  ...[10, 14, 18, 22].flatMap((rows) =>
    Array.from({ length: 12 }, (_, i) => messy(100 + i, rows)),
  ),
];

describe("fastMoves", () => {
  it("lists the landings and spins of spins.ts, and locks like board.ts", () => {
    let cleared = 0;
    let garbage = 0;
    let allClears = 0;
    for (const [i, board] of BOARDS.entries())
      for (const type of TYPES) {
        const spins = findSpins(board, type, { includeZero: true });
        const expected: string[] = [];
        for (const p of findPlacements(board, type)) {
          const id = footprint(p.piece);
          const here = spins.filter((s) => footprint(s.piece) === id);
          if (p.plain || !here.length) expected.push(`${id} null ${p.lines}`);
          for (const s of here) expected.push(`${id} ${s.spin} ${s.lines}`);
        }
        const fast = toFast(board);
        const got = fastMoves(fast, type).map(({ piece, spin }) => {
          const want = lock(board, piece);
          const locked = lockFast(fast, piece);
          expect(locked.board).toEqual(toFast(want.board));
          const empty = want.board.every((row) => row.every((c) => !c));
          expect([locked.lines, locked.garbage, locked.allClear]).toEqual([
            want.cleared,
            want.garbage,
            want.cleared > 0 && empty,
          ]);
          allClears += Number(locked.allClear);
          cleared += locked.lines;
          garbage += locked.garbage;
          return `${footprint(piece)} ${spin} ${locked.lines}`;
        });
        expect(got.sort(), `board ${i} ${type}`).toEqual(expected.sort());
        expect(fast).toEqual(toFast(board)); // Locking left the input alone.
      }
    expect(cleared).toBeGreaterThan(100);
    expect(garbage).toBeGreaterThan(10);
    expect(allClears).toBeGreaterThan(0);
  }, 30000);

  it("moves as if garbage that has risen lay under the board", () => {
    const list = (fast: FastBoard, type: Tetromino, rise: number, up: number) =>
      fastMoves(fast, type, rise)
        .map(({ piece, spin }) => {
          const y = piece.y + up;
          return `${footprint({ ...piece, y })} ${spin}`;
        })
        .sort();
    // Loose stacks up to the ceiling let pieces climb all the way to it.
    const loose = Array.from({ length: 40 }, (_, i) => messy(i, 23, 0.75));
    for (const [i, board] of [...BOARDS, ...loose].entries())
      for (const rise of [3, 8, 18]) {
        const fast = toFast(board);
        if (stackHeight(fast) + rise > HEIGHT) continue;
        const raised = toFast(board);
        raised.rows.copyWithin(rise, 0);
        raised.rows.fill(FULL_ROW, 0, rise);
        for (const type of TYPES)
          expect(list(fast, type, rise, rise), `${i} ${type} ${rise}`).toEqual(
            list(raised, type, 0, 0),
          );
      }
  }, 30000);

  it("hashes board cells and extra values apart", () => {
    const row = toFast(boardFromRows(["JJJJ......"]));
    expect(row.rows[0]).toBe(15);
    expect(hashBoard(toFast(emptyBoard()), [15, 1])).not.toBe(
      hashBoard(row, [1]),
    );
  });
});
