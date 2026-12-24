import { expect, it } from "vitest";
import { emptyBoard, spawn } from "../src/core/board";
import { besideRank, headline, lineBoards, summarize, coachable } from "../src/core/coachSummary";
import { findDrill } from "../src/core/drillLookup";
import { Game } from "../src/core/game";
import { defaultOptions } from "../src/core/incoming";
import { playerView, toSearch } from "../src/core/playerView";
import { searchLines } from "../src/core/search";
import type { LineMove } from "../src/core/search";
import type { Fact, Verdict } from "../src/core/verdict";

const FACTS: Partial<Record<Fact["kind"], Fact>> = {
  wastedT: { kind: "wastedT", at: 1, kept: false },
  hole: { kind: "hole", cells: 1 },
  payoff: { kind: "payoff", at: 1, attack: 6, mine: 1 },
  moreAttack: { kind: "moreAttack", attack: 5, mine: 2 },
  topOut: { kind: "topOut", pieces: 2, alive: 2 },
  buriedHole: { kind: "buriedHole", rows: 2, before: 1, best: 1, cleared: 0 },
  smallClear: { kind: "smallClear", lines: 1, attack: 0, at: 1 },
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
  // Nor is it a leak, or a moment to show.
  expect(summarize([late(0, -3), v(9, 2, "hole")])).toMatchObject(
    { attackMissed: 0, leaks: [{ kind: "hole", count: 1 }], moments: [{ index: 9 }] });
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
  expect(summarize([])).toEqual({ judged: 0, asGood: 0, leaks: [], attackMissed: 0, moments: [] });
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
  expect(headline(summarize([v(0, 2)]), 1)[1]).toBe("What made the others worse is not clear.");
  expect(headline(summarize([]), 0)).toEqual(["No pieces to review."]);
  expect(headline(summarize([null, null]), 2)).toEqual(["None of the 2 pieces could be checked."]);
  expect(headline(summarize([null]), 1)).toEqual(["The 1 piece could not be checked."]);
});

it("sets the run beside the next rank's matches", () => {
  // 50 pieces: 30 as good as the best, 5 covered garbage holes far apart.
  const list = Array.from({ length: 50 }, (_, i) =>
    i % 10 === 0 ? v(i, 2, "buriedHole") : v(i, i < 34 ? 0 : 1));
  const beside = besideRank(summarize(list), "A");
  expect(beside.asGood).toBe(
    "In real matches, S rank players do that on about 60 of 100 pieces. You: 60 of 100.");
  expect(beside.leaks).toEqual({
    buriedHole: "S rank players: about 3 per 100 pieces. You: 10." });
});

it("compares only leaks that tell ranks apart, and only after enough pieces", () => {
  const list = Array.from({ length: 40 }, (_, i) => (i ? v(i, 0) : v(i, 2, "hole")));
  expect(besideRank(summarize(list), "S").leaks).toEqual({});
  // The coach finds about one of these per 100 pieces at every rank.
  const rare = [v(0, 2, "wastedT"), v(10, 2, "smallClear"), ...list.slice(1)];
  expect(besideRank(summarize(rare), "S").leaks).toEqual({});
  const short = besideRank(summarize(list.slice(0, 39)), "S");
  expect(short).toEqual({ asGood: null, leaks: {} });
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
  expect(steps[0].text).toBe("Put the I in columns 1 to 4. Clears a single, worth 1 line of attack.");
  expect(steps[1].board[0].every((c) => c === null)).toBe(true);
  expect(steps[1].text).toContain("columns 1 to 4. New garbage comes in now, with");
  const last = lineBoards(view, { score: 0, moves: [move({ lines: 1, attack: 5, allClear: true })] });
  expect(last[0].text).toContain("a single, worth 5 lines of attack with the all clear.");
  // A dig drill pushes a new row in for the one that cleared, while it has any.
  const dig = (left: number) => lineBoards({ ...view, cheese: { rows: 1, left } },
    { score: 0, moves: [moves[0], up(-1), up(0)] });
  expect([dig(4).length, dig(0).length]).toEqual([1, 3]);
  expect([dig(4)[0].text, steps[0].text].map((t) => t.includes("garbage"))).toEqual([true, false]);
});

it("leaves out only the drills whose rules forbid what it would advise", () => {
  const def = (id: string) => findDrill(id)!.drill;
  const ids = ["quads-40l", "no-hold-40l", "mini-keeper", "clean-100"];
  expect(ids.map((id) => coachable(def(id)))).toEqual([false, true, false, true]);
});
