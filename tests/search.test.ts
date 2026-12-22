import { expect, it } from "vitest";
import { cells, TYPES } from "../src/core/board";
import type { Tetromino } from "../src/core/board";
import { toFast } from "../src/core/fastBoard";
import { fastMoves } from "../src/core/fastMoves";
import { boardFromRows } from "../src/core/position";
import { scoreMove, searchLines } from "../src/core/search";
import type { Line, SearchState } from "../src/core/search";
import { bestBatchMs } from "./support/timing";
// 277 placements from one real TETRA LEAGUE match (X+ rank, December 2026).
import match from "./fixtures/real-match.json";

function state(rows: string[], over: Partial<SearchState> = {}): SearchState {
  return {
    board: toFast(boardFromRows(rows)),
    current: "O",
    hold: null,
    canHold: true,
    queue: ["L", "J", "S", "Z", "I"],
    b2b: -1,
    combo: -1,
    incoming: 0,
    pieces: 100,
    openerPhase: 14,
    garbageCap: 8,
    multiplier: 1,
    ...over,
  };
}

const fromMatch = (m: (typeof match)[number]) =>
  state(m.rows, {
    current: m.active as Tetromino,
    hold: m.hold as Tetromino | null,
    queue: [...m.next] as Tetromino[],
    b2b: m.b2b,
    combo: m.combo,
  });

function firstMoves(s: SearchState) {
  const held = s.hold ?? s.queue[0];
  return [false, true].flatMap((isHeld) =>
    fastMoves(s.board, isHeld ? held : s.current).map((m) => ({
      ...m,
      held: isHeld,
    })),
  );
}

function usesOwnPieces(s: SearchState, line: Line) {
  const have = [s.current, ...(s.hold ? [s.hold] : []), ...s.queue];
  return line.moves.every((m) => {
    const i = have.indexOf(m.piece.type);
    if (i >= 0) have.splice(i, 1);
    return i >= 0;
  });
}

const cellsOf = (piece: Parameters<typeof cells>[0]) =>
  cells(piece)
    .map(([x, y]) => y * 10 + x)
    .sort((a, b) => a - b)
    .join();

const WELL = Array<string>(4).fill("XXXXXXXXX.");
const TSD = ["XXXX......", "XXX...XXXX", "XXXX.XXXXX"];
const EXHAUSTIVE = { depth: 2, width: 100000 }; // no beam cuts at depth 2
const best = (s: SearchState) => searchLines(s).lines[0];

it("finds all 277 placements with the recorded results", () => {
  for (const [i, m] of match.entries()) {
    const s = fromMatch(m);
    const found = firstMoves(s).find(
      (f) =>
        f.held === m.held &&
        f.spin === m.spin &&
        f.piece.type === m.piece &&
        cellsOf(f.piece) === m.cells.join(),
    );
    expect(found, `placement ${i}`).toBeDefined();
    const [move] = scoreMove(s, found!, { depth: 1 })!.moves;
    expect(
      [move.lines, move.garbage, move.attack, move.b2b, move.combo],
      `placement ${i}`,
    ).toEqual([m.lines, m.garbage, m.attack, m.b2bAfter, m.comboAfter]);
  }
});

const heldFirst = (s: SearchState) =>
  searchLines(s).lines.filter((l) => l.moves[0].held);

it("takes the next queue piece when hold is empty, still six deep", () => {
  const lines = heldFirst(state([], { queue: ["I", "T", "S", "Z", "J"] }));
  expect(lines.length).toBeGreaterThan(0);
  for (const l of lines) {
    expect(l.moves[0].piece.type).toBe("I");
    expect(l.moves).toHaveLength(6);
  }
});

it("is forbidden on the first move only when canHold is false", () => {
  const s = state(WELL, { current: "O", hold: "I", canHold: false });
  expect(heldFirst(s)).toEqual([]);
  expect(best(s).moves.some((m) => m.held)).toBe(true);
  expect(scoreMove(s, firstMoves(s).find((m) => m.held)!)).toBeNull();
});

it("does not list a same-type swap twice", () => {
  expect(heldFirst(state([], { current: "T", hold: "T" }))).toEqual([]);
  expect(heldFirst(state([], { current: "T", queue: ["T", "I"] }))).toEqual(
    [],
  );
});

it("never places a piece it does not have, or one twice", () => {
  for (const [i, m] of match.entries()) {
    if (i % 12) continue;
    const s = fromMatch(m);
    s.queue = s.queue.slice(0, 1 + (i % 5));
    for (const line of searchLines(s, { depth: 8, width: 20 }).lines)
      expect(usesOwnPieces(s, line), `placement ${i}`).toBe(true);
  }
}, 30000);

const quad = (over: Partial<SearchState>) => {
  // Plain cells and a leftover row: no garbage bonus and no all clear.
  const rows = ["J........."].concat(Array(4).fill("JJJJJJJJJ."));
  const s = state(rows, { current: "I", ...over });
  const move = firstMoves(s)
    .map((m) => scoreMove(s, m, { depth: 1 })!.moves[0])
    .find((m) => m.lines === 4)!;
  return [move.attack, move.cancelled, move.sent];
};

it("cancels pending lines, doubled in the opener phase when behind", () => {
  expect(quad({ incoming: 6 })).toEqual([4, 4, 0]);
  expect(quad({ incoming: 3 })).toEqual([4, 3, 1]);
  expect(quad({ incoming: 30, pieces: 2 })).toEqual([4, 8, 0]);
});

it("takes up to the cap on a move that clears nothing", () => {
  const s = state([], { incoming: 10 });
  expect(searchLines(s, { depth: 1 }).lines[0].moves[0].tanked).toBe(8);
});

it("cancels rather than top out", () => {
  const tall = Array<string>(15).fill("XXXXXXXXX.");
  const s = state(tall, { hold: "I", incoming: 8 });
  expect(best(s).moves[0].lines).toBe(4);
});

it("takes a ready T-spin double and scores burying it lower", () => {
  const s = state(TSD, { hold: "T" });
  const tsd = best(s).moves.find(
    (m) => m.piece.type === "T" && m.spin === "full" && m.lines === 2,
  );
  expect(tsd?.attack).toBeGreaterThanOrEqual(4);
  const bury = firstMoves(s).find(
    (m) => !m.held && cellsOf(m.piece) === "14,15,24,25",
  )!;
  expect(scoreMove(s, bury)!.score).toBeLessThan(best(s).score);
});

it("takes the quad from a ready well", () => {
  const { moves } = best(state(WELL, { current: "I" }));
  expect(moves.some((m) => m.lines === 4)).toBe(true);
});

const sample = () =>
  [TSD, WELL].map((rows) => state(rows, { current: "T" })).concat(
    [0, 50, 100, 150].map((i) => fromMatch(match[i])),
  );

it("agrees with scoreMove, and no first move beats the best line", () => {
  for (const s of sample()) {
    const best = searchLines(s, EXHAUSTIVE).lines[0];
    expect(scoreMove(s, best.moves[0], EXHAUSTIVE)!.score).toBe(best.score);
    const scores = firstMoves(s).map(
      (m) => scoreMove(s, m, EXHAUSTIVE)!.score,
    );
    expect(Math.max(...scores)).toBeLessThanOrEqual(best.score + 1e-9);
  }
}, 30000);

it("gives a first move the same score listed or asked for alone", () => {
  for (const [i, m] of match.entries()) {
    if (i % 40) continue;
    const s = fromMatch(m);
    const { lines } = searchLines(s);
    expect(lines.length, `placement ${i}`).toBeGreaterThan(1);
    for (const line of lines)
      expect(scoreMove(s, line.moves[0]), `placement ${i}`).toEqual(line);
  }
}, 30000);

it("is deterministic and never mutates its input", () => {
  for (const s of sample()) {
    const before = structuredClone(s);
    expect(searchLines(s)).toEqual(searchLines(s));
    expect(s).toEqual(before);
  }
});

it("yields no lines on a blocked spawn", () => {
  const s = state(Array<string>(23).fill("XXXXXXXXX."));
  for (const type of TYPES) {
    s.current = type;
    expect(searchLines(s).lines).toEqual([]);
  }
});

it("is fast enough on a mid-game board", () => {
  const s = fromMatch(match[150]);
  searchLines(s);
  const ms = bestBatchMs(() => searchLines(s), 5);
  console.log(`searchLines: ${ms.toFixed(1)} ms`);
  expect(ms).toBeLessThan(400);
});
