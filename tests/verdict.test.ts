import { expect, it } from "vitest";
import { cells, TYPES } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import { BOARD_FEATURES, boardFeatures } from "../src/core/features";
import { lockFast, toFast } from "../src/core/fastBoard";
import type { FastBoard } from "../src/core/fastBoard";
import { fastMoves } from "../src/core/fastMoves";
import type { Placement } from "../src/core/game";
import type { PlayerView } from "../src/core/playerView";
import { toSearch } from "../src/core/playerView";
import { boardFromRows } from "../src/core/position";
import type { Line, LineMove } from "../src/core/search";
import { cleanFits, factsFor, judge } from "../src/core/verdict";
import type { Verdict } from "../src/core/verdict";
// 277 placements from one real TETRA LEAGUE match (X+ rank, December 2026).
import match from "./fixtures/real-match.json";

const view = (rows: string[], over: Partial<PlayerView> = {}): PlayerView => ({
  board: boardFromRows(rows),
  current: "T",
  hold: null,
  queue: ["L", "J", "S", "Z", "I"],
  unseen: TYPES,
  b2b: -1,
  combo: -1,
  incoming: [],
  lockedAt: 500,
  pieces: 100,
  openerPhase: 14,
  garbageCap: 8,
  multiplier: 1,
  ...over,
});

const put = (piece: Piece, held = false, spin: LineMove["spin"] = null) =>
  ({ index: 3, landing: piece, held, spin }) as Placement;

const piece = (
  type: Tetromino,
  x: number,
  y: number,
  rotation: Piece["rotation"] = 0,
): Piece => ({ type, x, y, rotation });

const move = (p: Piece, over: Partial<LineMove> = {}): LineMove => ({
  piece: p,
  held: false,
  spin: null,
  lines: 0,
  garbage: 0,
  attack: 0,
  sent: 0,
  cancelled: 0,
  surge: 0,
  b2b: -1,
  combo: -1,
  tanked: 0,
  ...over,
});

// Pieces for the made-up lines, on an empty board unless a test says so.
const FLAT_I = piece("I", 1, 0, 2);
const LEFT_I = piece("I", -1, 1, 1);
const O = piece("O", 0, 0);
const T = piece("T", 4, 0);

const line = (score: number, ...moves: LineMove[]): Line => ({ score, moves });
const facts = (mine: Line, best: Line, rows: string[] = [], over = {}) =>
  factsFor(toSearch(view(rows, over), 500), mine, best);
const kinds = (...args: Parameters<typeof facts>) =>
  facts(...args).map((f) => f.kind);

it("reports a top out only when the better line survives", () => {
  const mine = line(-1e6, move(O), move(FLAT_I));
  expect(facts(mine, line(0, move(FLAT_I)))).toEqual([
    { kind: "topOut", pieces: 2 },
  ]);
  expect(kinds(mine, line(-999000, move(FLAT_I)))).toEqual([]);
});

const quadAt = (at: number) =>
  line(3, ...[0, 1, 2, 3, 4].map((i) =>
    move(FLAT_I, i === at ? { attack: 4, lines: 4 } : {})));

it("reports a payoff missed within the next pieces", () => {
  const mine = line(0, move(FLAT_I), move(FLAT_I, { attack: 1, lines: 2 }));
  expect(facts(mine, quadAt(2))).toEqual([
    { kind: "payoff", at: 2, attack: 4, mine: 1 },
  ]);
  // Too late, too small a gap, too small a loss, or I get my own soon after.
  expect(kinds(mine, quadAt(4))).toEqual([]);
  const close = line(0, move(FLAT_I, { attack: 2, lines: 3 }));
  expect(kinds(close, quadAt(2))).toEqual([]);
  expect(kinds({ ...mine, score: 2 }, quadAt(2))).toEqual([]);
  const later = line(0, ...quadAt(3).moves);
  expect(kinds(later, quadAt(2))).toEqual([]);
});

it("reports garbage that rose when it could have been held back", () => {
  const mine = (tanked: number) => line(0, move(O, { tanked }));
  const best = line(1, move(FLAT_I, { cancelled: 2, lines: 2 }));
  expect(facts(mine(3), best)).toEqual([
    { kind: "tanked", lines: 3, cancelled: 2 },
  ]);
  expect(kinds(mine(1), best)).toEqual([]);
  expect(kinds(mine(3), line(1, move(FLAT_I, { tanked: 1 })))).toEqual([]);
  expect(kinds(mine(3), { ...best, score: 0.5 })).toEqual([]);
});

it("reports a back-to-back chain my clear ended", () => {
  const mine = line(0, move(O, { lines: 3 }));
  const best = line(1, move(FLAT_I));
  expect(facts(mine, best, [], { b2b: 1 })).toEqual([
    { kind: "brokeB2b", chain: 1 },
  ]);
  expect(kinds(mine, best, [], { b2b: 0 })).toEqual([]);
  const both = line(1, move(FLAT_I, { lines: 3 }));
  expect(kinds(mine, both, [], { b2b: 1 })).toEqual([]);
});

it("reports a T used without a clearing spin", () => {
  const mine = line(0, move(T));
  const tsd = move(T, { spin: "full", lines: 2 });
  const best = line(1, move(FLAT_I), move(O), tsd);
  expect(facts(mine, best)).toEqual([{ kind: "wastedT", at: 2 }]);
  expect(facts(mine, line(1, move(FLAT_I)))).toEqual([
    { kind: "wastedT", at: null },
  ]);
  expect(kinds(line(0, tsd), best)).toEqual([]);
  expect(kinds(mine, line(1, move(T)))).toEqual([]);
});

// Column 10 is the hole of the garbage row.
const DIG = ["XXXXXXXXX."];
const COVER = piece("O", 8, 1);

it("reports a covered garbage hole", () => {
  const mine = line(0, move(COVER));
  const best = line(1, move(piece("O", 0, 1)));
  expect(facts(mine, best, DIG)).toEqual([
    { kind: "buriedHole", rows: 2, best: 0, added: true },
  ]);
  // Both leave the hole covered just as deep.
  const covered = ["........OO", "........OO", ...DIG];
  expect(kinds(line(0, move(piece("O", 0, 1))),
    line(1, move(piece("O", 2, 1))), covered)).toEqual([]);
});

it("reports a small clear that is not a spin", () => {
  const rows = ["JJJJJJJJ.."];
  const single = move(piece("O", 8, 0), { lines: 1 });
  const best = line(1, move(piece("O", 0, 1)));
  expect(facts(line(0, single), best, rows)).toContainEqual(
    { kind: "smallClear", lines: 1, attack: 0 },
  );
  const spun = line(0, { ...single, spin: "mini" });
  expect(kinds(spun, best, rows)).not.toContain("smallClear");
  expect(kinds(line(0, single), line(1, single), rows)).toEqual([]);
});

it("reports extra holes", () => {
  const S = piece("S", 1, 0);
  const mine = line(0, move(S));
  expect(facts(mine, line(2, move(FLAT_I)))).toEqual([
    { kind: "hole", cells: 1 },
  ]);
  expect(kinds(mine, line(1, move(FLAT_I)))).toEqual([]);
});

it("lists the pieces that fit a board without a new hole", () => {
  const fits = (rows: string[]) => cleanFits(toFast(boardFromRows(rows)));
  expect(fits([])).toEqual(["I", "J", "L", "O", "T"]);
  expect(fits(["JJJ......."])).toEqual(TYPES);
});

it("reports two or more piece types left without a home", () => {
  const best = line(2, move(FLAT_I));
  expect(facts(line(0, move(LEFT_I)), best)).toEqual([
    { kind: "noFit", types: ["S", "Z"] },
  ]);
  const one = line(0, move(piece("J", 3, 1, 2)));
  expect(kinds(one, best)).not.toContain("noFit");
});

it("reports more attack only when nothing else explains the loss", () => {
  const mine = line(0, move(FLAT_I, { attack: 1, lines: 2, spin: "mini" }));
  const best = (attack: number, score = 3) =>
    line(score, move(FLAT_I), move(FLAT_I, { attack }));
  expect(facts(mine, best(4))).toEqual([
    { kind: "moreAttack", attack: 4, mine: 1 },
  ]);
  expect(kinds(mine, best(3))).toEqual([]);
  expect(kinds(mine, best(4, 2))).toEqual([]);
  expect(kinds(line(0, move(T)), best(9))).toEqual(["wastedT"]);
});

const SLOT = ["XXXX......", "XXX...XXXX", "XXXX.XXXXX"];
/** An O dropped on the overhang, away from the T-spin slot. */
const WASTE = put(piece("O", 0, 3));

it("judges a placement and keeps the input unchanged", () => {
  const input = view(SLOT, { current: "T" });
  const before = structuredClone(input);
  const flat = put(piece("T", 7, 3));
  const verdict = judge(input, flat, 500)!;
  expect(verdict.index).toBe(3);
  expect(verdict.facts.map((f) => f.kind)).toContain("wastedT");
  expect(verdict.loss).toBeCloseTo(verdict.best.score - verdict.mine.score);
  expect(judge(input, flat, 500)).toEqual(verdict);
  expect(input).toEqual(before);
});

it("gives null when the move cannot be scored or every line tops out", () => {
  const floating = put(piece("T", 4, 10));
  expect(judge(view([]), floating, 500)).toBeNull();
  const full = Array<string>(23).fill("XXXXXXXXX.");
  expect(judge(view(full), WASTE, 500)).toBeNull();
});

const cellsOf = (p: Piece) =>
  cells(p)
    .map(([x, y]) => y * 10 + x)
    .sort((a, b) => a - b)
    .join();

function fromMatch(i: number) {
  const m = match[i];
  const input = view(m.rows, {
    current: m.active as Tetromino,
    hold: m.hold as Tetromino | null,
    queue: [...m.next].slice(0, 5) as Tetromino[],
    b2b: m.b2b,
    combo: m.combo,
    pieces: i,
  });
  const type = m.piece as Tetromino;
  const found = fastMoves(toFast(input.board), type).find(
    (f) => f.spin === m.spin && cellsOf(f.piece) === m.cells.join(),
  )!;
  return { input, placement: put(found.piece, m.held, found.spin) };
}

const feature = (board: FastBoard, name: keyof typeof BOARD_FEATURES) =>
  boardFeatures(board, 0, null, -1)[Object.keys(BOARD_FEATURES).indexOf(name)];

/** Each fact read back from the two lines, without the code under test. */
function holds(input: PlayerView, v: Verdict) {
  const board = toFast(input.board);
  const mine = v.mine.moves[0];
  const best = v.best.moves[0];
  const after = (m: LineMove) => lockFast(board, m.piece).board;
  const total = (moves: LineMove[]) => moves.reduce((a, m) => a + m.attack, 0);
  const small = (m: LineMove) => !m.spin && (m.lines === 1 || m.lines === 2);
  const broke = (m: LineMove) => m.lines > 0 && m.b2b < 0;
  const waste = (m: LineMove) =>
    m.piece.type === "T" && !(m.spin && m.lines > 0);
  for (const f of v.facts) {
    if (f.kind === "topOut") {
      expect(v.mine.score).toBeLessThan(-1e5);
      expect(v.best.score).toBeGreaterThan(-1e5);
    } else if (f.kind === "payoff") {
      expect(f.at).toBeLessThanOrEqual(3);
      expect(v.best.moves[f.at].attack).toBeGreaterThanOrEqual(4);
      expect(f.mine).toBe(total(v.mine.moves.slice(0, f.at + 2)));
      expect(f.attack - f.mine).toBeGreaterThanOrEqual(3);
    } else if (f.kind === "tanked") {
      expect([mine.tanked, best.tanked]).toEqual([f.lines, 0]);
    } else if (f.kind === "brokeB2b") {
      expect([broke(mine), broke(best)]).toEqual([true, false]);
    } else if (f.kind === "wastedT") {
      expect([waste(mine), waste(best)]).toEqual([true, false]);
    } else if (f.kind === "buriedHole") {
      expect(feature(after(mine), "overHole")).toBe(f.rows);
      expect(feature(after(best), "overHole")).toBe(f.best);
      expect(f.best).toBeLessThan(f.rows);
    } else if (f.kind === "smallClear") {
      expect([small(mine), small(best)]).toEqual([true, false]);
    } else if (f.kind === "hole") {
      const extra =
        feature(after(mine), "holes") - feature(after(best), "holes");
      expect([f.cells > 0, extra]).toEqual([true, f.cells]);
    } else if (f.kind === "noFit") {
      const left = cleanFits(after(mine));
      const open = cleanFits(after(best));
      expect(open.length - left.length).toBeGreaterThanOrEqual(2);
      expect(f.types).toEqual(open.filter((t) => !left.includes(t)));
    } else {
      expect(v.facts).toHaveLength(1);
      expect(total(v.best.moves) - total(v.mine.moves)).toBeGreaterThanOrEqual(3);
    }
    expect(v.loss).toBeGreaterThan(0.5);
  }
}

it("holds up on a real match", () => {
  let found = 0;
  for (let i = 0; i < match.length; i += 10) {
    const { input, placement } = fromMatch(i);
    const v = judge(input, placement, 500)!;
    expect(v.loss, `placement ${i}`).toBeGreaterThanOrEqual(0);
    holds(input, v);
    found += v.facts.length;
    const best = v.best.moves[0];
    const again = judge(input, put(best.piece, best.held, best.spin), 500)!;
    expect([again.loss, again.facts], `placement ${i}`).toEqual([0, []]);
  }
  expect(found).toBeGreaterThan(0);
}, 30000);
