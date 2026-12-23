import { expect, it } from "vitest";
import { emptyBoard, spawn, TYPES } from "../src/core/board";
import { headline, lineBoards, summarize, coachable } from "../src/core/coachSummary";
import { findDrill } from "../src/core/drillLookup";
import { Game } from "../src/core/game";
import type { Placement } from "../src/core/game";
import { defaultOptions, FLAT_RAMP } from "../src/core/incoming";
import { playerView, toSearch } from "../src/core/playerView";
import type { PlayerView } from "../src/core/playerView";
import { boardFromRows } from "../src/core/position";
import { searchLines } from "../src/core/search";
import type { LineMove } from "../src/core/search";
import { judge } from "../src/core/verdict";
import type { Fact, Verdict } from "../src/core/verdict";

const FACTS: Partial<Record<Fact["kind"], Fact>> = {
  wastedT: { kind: "wastedT", at: 1, kept: false },
  hole: { kind: "hole", cells: 1 },
  payoff: { kind: "payoff", at: 1, attack: 6, mine: 1 },
  moreAttack: { kind: "moreAttack", attack: 5, mine: 2 },
  topOut: { kind: "topOut", pieces: 2, alive: 2 },
};
const v = (index: number, loss: number, ...kinds: (keyof typeof FACTS)[]) =>
  ({ index, loss, facts: kinds.map((k) => FACTS[k]!), missed: 9,
    best: { score: 0, moves: Array(6).fill(null) } }) as Verdict;

it("shares out the pieces that were as good as the best", () => {
  const s = summarize([v(0, 0), v(1, 0.5), v(2, 0.6), null, v(4, 3, "hole")]);
  expect(s.judged).toBe(4);
  expect(s.asGood).toBe(0.5);
});

it("counts one leak once within 3 pieces, first fact only, most common first", () => {
  const s = summarize([
    v(0, 2, "hole"), v(1, 2, "wastedT", "hole"), v(3, 2, "hole"),
    v(4, 2, "wastedT"), v(6, 2, "wastedT"), v(9, 2, "wastedT"),
  ]);
  // Pieces 1 and 6 are counted; 4 and 9 are within 3 of the last counted one.
  expect(s.leaks).toEqual([{ kind: "wastedT", count: 2 }, { kind: "hole", count: 1 }]);
});

it("adds up the attack of the counted chances", () => {
  const s = summarize([v(0, 2, "payoff"), v(2, 2, "payoff"), v(8, 2, "moreAttack")]);
  expect(s.attackMissed).toBe(8);
  // The first plan runs over pieces 1 to 6, so the chance at piece 5 is part of it.
  const same = summarize([v(0, 2, "moreAttack"), v(4, 2, "payoff"), v(8, 2, "payoff")]);
  expect(same.attackMissed).toBe(3 + 5);
});

it("counts only attack that my plan does not make up for later", () => {
  const late = (index: number, missed: number) => ({ ...v(index, 2, "payoff"), missed });
  expect(summarize([late(0, 2)]).attackMissed).toBe(2);
  // Nothing was lost at piece 1, so the chance at piece 2 is not part of it.
  expect(summarize([late(0, 0), v(1, 2, "payoff")]).attackMissed).toBe(5);
  expect(summarize([late(0, -3)]).attackMissed).toBe(0);
  // A real match-survive position: my J only puts off the same Surge.
  const seen: PlayerView = { board: boardFromRows([".J........", ".J.I......", "JJZI......",
    "IZZI.SSZZ.", "IZ.ISSOOZZ", "ILLL..OO.I", "OOSS....JI", ...Array<string>(3).fill("XX.XXXXXXX"),
    ...Array<string>(6).fill("XXXXXXX.XX")]), current: "J", hold: "O", unseen: TYPES,
    queue: ["L", "I", "T", "Z", "O"], b2b: 6, combo: -1, incoming: [], lockedAt: 600, pieces: 8,
    openerPhase: 0, garbageCap: 8, ramp: FLAT_RAMP, canHold: true };
  const landing = { type: "J", x: 7, y: 13, rotation: 0 } as const;
  const verdict = judge(seen, { index: 8, landing, held: false, spin: null } as Placement, 600)!;
  expect(verdict.facts).toEqual([{ kind: "payoff", at: 1, attack: 7, mine: 0 }]);
  expect([verdict.missed, summarize([verdict]).attackMissed]).toEqual([0, 0]);
});

it("names the leak that cost the most when two came up as often", () => {
  const first = (...list: Verdict[]) => summarize(list).leaks[0];
  expect(first(v(0, 1, "hole"), v(9, 4, "payoff"))).toEqual({ kind: "payoff", count: 1 });
  expect(first(v(0, 4, "hole"), v(9, 1, "payoff"))).toEqual({ kind: "hole", count: 1 });
  expect(first(v(0, 1, "hole"), v(9, 9, "payoff"), v(20, 1, "hole"))).toEqual({ kind: "hole", count: 2 });
});

it("picks up to five moments, worst first, apart, then in piece order", () => {
  const worst = [v(2, 1, "hole"), v(4, 9, "hole"), v(10, 2, "hole"), v(20, 0.1, "topOut"),
    v(30, 3, "hole"), v(40, 4, "hole"), v(50, 5, "hole"), v(60, 1, "hole"), v(70, 8)];
  expect(summarize(worst).moments.map((m) => m.index)).toEqual([4, 20, 30, 40, 50]);
});

it("is empty for no verdicts", () => {
  expect(summarize([])).toEqual(
    { judged: 0, asGood: 0, leaks: [], attackMissed: 0, moments: [] });
});

it("words the headline for many", () => {
  const list = Array.from({ length: 100 }, (_, i) =>
    i < 39 ? v(i, 2, "wastedT") : v(i, 0));
  list[50] = v(50, 0, "payoff");
  expect(headline({ ...summarize(list), attackMissed: 24 }, 100)).toEqual([
    "You played the best move, or one just as good, on 61 of 100 pieces.",
    "Your biggest leak: T pieces used without a clearing spin, 10 times.",
    "The missed chances add up to about 24 lines of attack.",
  ]);
});

it("words the headline for one, none, and pieces not checked", () => {
  const one = summarize([v(0, 2, "payoff")]);
  expect(headline({ ...one, attackMissed: 1 }, 1)).toEqual([
    "You played the best move, or one just as good, on 0 of 1 piece.",
    "Your biggest leak: big attacks missed, 1 time.",
    "The missed chances add up to about 1 line of attack.",
  ]);
  expect(headline(summarize([v(0, 0), null]), 2)).toEqual([
    "You played the best move, or one just as good, on 1 of the 1 piece checked.",
    "No clear mistakes in this run.",
  ]);
  expect(headline(summarize([]), 0)).toEqual(["No pieces to review."]);
  expect(headline(summarize([null, null]), 2)).toEqual([
    "None of the 2 pieces could be checked."]);
  expect(headline(summarize([null]), 1)).toEqual(["The 1 piece could not be checked."]);
});

it("steps through a line exactly as the game plays it", () => {
  const game = new Game(7);
  const view = playerView(game.state, [], 0, defaultOptions(), game);
  const line = searchLines(toSearch(view, 500), { depth: 4, width: 4, moves: 4 }).lines[0];
  const steps = lineBoards(view, line);
  expect(steps).toHaveLength(line.moves.length);
  line.moves.forEach((move, i) => {
    expect(steps[i].board).toEqual(game.state.board);
    expect(steps[i].piece).toEqual(move.piece);
    expect(steps[i].text).toMatch(/^(Put|Spin|Hold)/);
    expect(game.placeAt(move.piece, move.held, move.spin)).toBe(true);
  });
});

it("names a clear and its attack, and stops after garbage rises", () => {
  const game = new Game(1);
  const view = playerView(game.state, [], 0, defaultOptions(), game);
  view.board = emptyBoard();
  view.board[0].fill("X", 4);
  const move = (over: Partial<LineMove>) => ({ piece: { ...spawn("I"), x: 1, y: -1 },
    held: false, spin: null, lines: 0, attack: 0, tanked: 0, ...over }) as LineMove;
  const up = (y: number, over: Partial<LineMove> = {}) =>
    move({ piece: { ...spawn("I"), x: 1, y }, ...over });
  const moves = [move({ lines: 1, attack: 1 }), up(-1, { tanked: 2 }), up(0)];
  const steps = lineBoards(view, { score: 0, moves });
  expect(steps).toHaveLength(2);
  expect(steps[0].text).toBe(
    "Put the I in columns 1 to 4. Clears a single, worth 1 line of attack.");
  expect(steps[1].board[0].every((c) => c === null)).toBe(true);
  // A dig drill pushes a new row in for the one that cleared, while it has any.
  const dig = (left: number) => lineBoards({ ...view, cheese: { rows: 1, left } },
    { score: 0, moves: [moves[0], up(-1), up(0)] });
  expect([dig(4).length, dig(0).length]).toEqual([1, 3]);
});

it("leaves out drills whose rules forbid the advice", () => {
  const def = (id: string) => findDrill(id)!.drill;
  expect(coachable(def("quads-40l"))).toBe(false);
  expect(coachable(def("no-hold-40l"))).toBe(false);
  expect(coachable(def("clean-100"))).toBe(true);
});
