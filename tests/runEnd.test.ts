// The coach only counts on pieces the run still has room for.
import { expect, it } from "vitest";
import { TYPES } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import type { DrillDef } from "../src/core/drill";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { lockFast, toFast } from "../src/core/fastBoard";
import { fastMoves } from "../src/core/fastMoves";
import { BOARD_FEATURES, boardFeatures } from "../src/core/features";
import { Game } from "../src/core/game";
import type { Placement } from "../src/core/game";
import { FLAT_RAMP } from "../src/core/incoming";
import { STARTS } from "../src/core/matchStarts";
import { toSearch } from "../src/core/playerView";
import type { PlayerView } from "../src/core/playerView";
import { boardFromRows } from "../src/core/position";
import { searchLines } from "../src/core/search";
import type { Line, LineMove } from "../src/core/search";
import { defaultSettings } from "../src/core/settings";
import { bestFrom, factsFor, judge } from "../src/core/verdict";

type Seen = { view: PlayerView; placement: Placement };
/** A drill that also lists what every lock saw. */
function watch(id: string, end?: DrillDef["end"], seed = 1) {
  const { drill } = findDrill(id)!;
  const session = new DrillSession({ ...drill, ...(end && { end }) }, seed, defaultSettings());
  const seen: Seen[] = [];
  const grade = session.game.onLock;
  session.game.listenToLocks((info) => {
    seen[info.placement.index] = info;
    grade?.(info);
  });
  const drop = () => {
    session.keyDown("hardDrop");
    session.keyUp("hardDrop");
  };
  return { session, seen, drop };
}

it("counts the pieces and lines a run has left", () => {
  const spike = watch("match-spike");
  spike.drop();
  spike.drop();
  expect(spike.seen.map((s) => s.view.ends)).toEqual([{ pieces: 7 }, { pieces: 6 }]);
  expect(toSearch(spike.seen[1].view, 500).ends).toEqual({ pieces: 6 });
  const lines = watch("clean-100", { lines: 40 });
  lines.session.game.state.lines = 38;
  lines.drop();
  expect(lines.seen[0].view.ends).toMatchObject({ lines: 2 });
  const dig = watch("match-dig");
  dig.drop();
  expect(dig.seen[0].view.ends).toMatchObject({ garbage: true });
  const free = new Game(1);
  let ends: PlayerView["ends"] | null = null;
  free.listenToLocks(({ view }) => { ends = view.ends; });
  free.keyDown("hardDrop");
  expect(ends).toBeUndefined();
});

it("counts the time left on the drill's own clock, also after a retry", () => {
  const { session, seen, drop } = watch("clean-100", { timeMs: 5000 });
  const left = () => seen.map((s) => Math.round(s.view.ends!.ms!));
  session.tick(1000);
  drop();
  session.tick(600);
  drop();
  expect(left()).toEqual([4000, 3400]);
  session.retryFrom(1);
  session.tick(100);
  drop();
  expect(left()).toEqual([4000, 3900]);
  expect(Math.round(session.lockTimes[1])).toBe(1100);
  session.restart(2);
  session.tick(300);
  drop();
  expect(left()[0]).toBe(4700);
});

const view = (rows: string[], over: Partial<PlayerView> = {}): PlayerView => ({
  board: boardFromRows(rows), current: "O", hold: "Z", unseen: TYPES,
  queue: ["I", "J", "L", "S", "T"], b2b: -1, combo: -1, incoming: [],
  lockedAt: 500, pieces: 100, openerPhase: 14, garbageCap: 8, ramp: FLAT_RAMP,
  canHold: true, ...over,
});
const piece = (type: Tetromino, x: number, y: number, rotation: Piece["rotation"] = 0): Piece =>
  ({ type, x, y, rotation });
const put = (landing: Piece, held = false) =>
  ({ index: 3, landing, held, spin: null }) as Placement;
const READY = Array<string>(4).fill("JJJJJJJJJ.");

it("plans no further than the last piece", () => {
  // The I that clears a quad is the next piece.
  const judged = (ends?: PlayerView["ends"]) =>
    judge(view(READY, { ends }), put(piece("O", 8, 4)), 500)!;
  const kinds = (v: ReturnType<typeof judged>) => v.facts.map((f) => f.kind);
  // With all six pieces my own T-spin double makes up for it, which leaves the gaps.
  expect(kinds(judged())).toEqual(["hole"]);
  expect(judged().best.moves).toHaveLength(6);
  const two = judged({ pieces: 2 });
  expect([two.best.moves.length, two.mine.moves.length, kinds(two)[0]]).toEqual([2, 2, "payoff"]);
  const last = judged({ pieces: 1 });
  expect([last.best.moves.length, kinds(last)]).toEqual([1, []]);
  // With 500 ms a piece, a second one only fits in the last half second.
  expect(judged({ ms: 500 }).best.moves).toHaveLength(2);
  expect(judged({ ms: 499 }).best.moves).toHaveLength(1);
});

it("keeps to the seven pieces of a spike drill", () => {
  for (const seed of [0, 1, 2]) {
    const { session, seen, drop } = watch("match-spike", undefined, seed);
    while (session.status === "playing") drop();
    for (const { view, placement } of seen.slice(-3)) {
      const v = judge(view, placement, 500);
      if (v) expect(v.best.moves.length).toBeLessThanOrEqual(7 - placement.index);
    }
  }
});

const move = (p: Piece, over: Partial<LineMove> = {}): LineMove => ({
  piece: p, held: false, spin: null, lines: 0, garbage: 0, attack: 0,
  sent: 0, cancelled: 0, surge: 0, b2b: -1, combo: -1, tanked: 0, ...over,
});
const line = (score: number, ...moves: LineMove[]): Line => ({ score, moves });
const FLAT = piece("I", 1, 4, 2);
const facts = (mine: Line, best: Line, rows: string[], over: Partial<PlayerView>) =>
  factsFor(toSearch(view(rows, over), 500), mine, best).map((f) => f.kind);

it("counts nothing after the move that reaches the goal", () => {
  const big = move(piece("I", 1, 0, 2), { attack: 5, lines: 1 });
  const none = line(0, move(FLAT), move(FLAT));
  const first = (p: Piece, lines: number) => line(3, move(p, { lines }), big);
  const well = piece("I", 8, 1, 1);
  const rows = ["JJJJJJJJJ.", "XXXXXXXXX."];
  const get = (over: Partial<PlayerView>) => facts(none, first(well, 2), rows, over);
  expect(get({})[0]).toBe("payoff");
  expect(get({ ends: { lines: 4 } })).not.toContain("finish");
  expect(get({ ends: { lines: 2 } })).toEqual(["finish"]);
  expect(get({ ends: { garbage: true } })).toEqual(["finish"]);
  // Rows a dig drill still pushes in, and garbage on its way, keep it going.
  const rises = line(3, move(well, { lines: 2, tanked: 1 }), big);
  expect(facts(none, rises, rows, { ends: { garbage: true } })[0]).toBe("payoff");
  // Clearing the cover opens the last buried cell, or only the one above another.
  const opens = (y: number) => line(3, move(piece("I", -1, y, 1), { lines: 1 }), big);
  const buried = [".JJJJJJJJJ", "J.JJJJJJJJ"];
  const clean = { ends: { clean: true } } as const;
  expect(facts(none, opens(2), buried, {})[0]).toBe("payoff");
  expect(facts(none, opens(2), buried, clean)).toEqual(["finish"]);
  const deep = line(3, opens(3).moves[0], move(FLAT));
  expect(facts(none, deep, [...buried, ".JJJJJJJJJ"], clean)).not.toContain("finish");
});

it("says when the better plan finishes the run and mine does not", () => {
  const rows = ["XXXXXXXXX."];
  const well = move(piece("I", 8, 1, 1), { lines: 1, garbage: 1 });
  const dig = { ends: { garbage: true } } as const;
  const get = (mine: Line, best: Line) =>
    factsFor(toSearch(view(rows, dig), 500), mine, best);
  const late = line(3, move(piece("O", 0, 1)), move(piece("O", 2, 1)), well);
  expect(get(line(0, move(FLAT), move(FLAT)), late)).toEqual([{ kind: "finish", at: 2 }]);
  // Mine gets there as soon, or sooner, whatever else the other plan is worth.
  expect(get(line(0, move(FLAT), well), late)).toEqual([]);
  expect(get(line(0, move(FLAT), move(FLAT), well), late)).toEqual([]);
  // The T-spin double through the last garbage is there right now.
  const slot = view(["...J......", "XXX...XXXX", "XXXX.XXXXX"],
    { current: "L", hold: "T", ...dig });
  const v = judge(slot, put(piece("L", 8, 2)), 500)!;
  expect(v.facts).toEqual([{ kind: "finish", at: 0 }]);
  expect(v.best.moves).toMatchObject([{ held: true, spin: "full", lines: 2 }]);
  expect(v.loss).toBeGreaterThanOrEqual(1);
  // Finishing on the next piece is as good when nothing gets there faster.
  const next = view(rows, { current: "O", hold: "Z", queue: ["I", "J", "L", "S", "T"], ...dig });
  expect(judge(next, put(piece("O", 0, 1)), 500)).toMatchObject({ loss: 0, facts: [] });
});

it("claims a quicker finish only when it can be trusted", () => {
  // A real match-repair position. My J opens the last gap on the fourth piece
  // as well, in a way that a narrow search passes over.
  const seen = view(["S.........", "SS......Z.", "ISI....ZZZ", "I.I.OOTZZZ", "I.IJOOTTZL",
    "I.IJJJTLLL"], { current: "O", hold: "J", queue: ["T", "L", "S", "Z", "S"], pieces: 0,
    ends: { pieces: 18, clean: true } });
  const v = judge(seen, put(piece("J", 3, 4), true), 500)!;
  expect(v.facts).toEqual([]);
  expect(v.loss).toBeLessThan(0.5);
  // Further ahead than that the search is no proof, so other facts count again.
  const well = move(piece("I", 8, 1, 1), { lines: 1, garbage: 1 });
  const wait = [0, 1, 2, 3, 4].map((x) => move(piece("I", 1, 1 + x, 2)));
  const get = (n: number, score = 3) =>
    facts(line(0, move(piece("S", 1, 1)), ...wait.slice(2)), line(score, ...wait.slice(0, n - 1), well),
      ["XXXXXXXXX."], { ends: { garbage: true } });
  expect(get(3)).toEqual(["finish"]);
  expect(get(4)).toContain("hole");
  expect(get(4)).not.toContain("finish");
});

it("measures the loss of a later finish in pieces", () => {
  // Laid flat, the I leaves the well to the next one, four pieces later.
  const rows = Array<string>(4).fill("XXXXXXXXX.");
  const seen = view(rows, { current: "I", hold: null, queue: ["S", "Z", "O", "T", "I"],
    ends: { garbage: true } });
  const v = judge(seen, put(piece("I", 1, 4, 2)), 500)!;
  expect([v.best.moves.length, v.facts]).toEqual([1, [{ kind: "finish", at: 0 }]]);
  expect(v.mine.moves.findIndex((m) => m.lines === 4)).toBe(4);
  expect(v.loss).toBe(4);
});

it("wants attack from the last pieces, not a chain or a stack for later", () => {
  // Two lines now release a Surge of 8, or an I keeps the chain for later.
  const rows = ["J.........", "JJJJJJJJ..", "JJJJJJJJ.."];
  const seen = (ends?: PlayerView["ends"]) =>
    view(rows, { current: "O", hold: "I", b2b: 8, ends });
  const surge = put(piece("O", 8, 0));
  expect(judge(seen({ pieces: 1 }), surge, 500)).toMatchObject({ loss: 0, facts: [] });
  const kept = judge(seen({ pieces: 1 }), put(piece("I", 5, 2, 2), true), 500)!;
  expect(kept.best.moves[0].surge).toBe(8);
  expect(kept.facts.map((f) => f.kind)).toEqual(["payoff"]);
  // Loss is the attack that was missed.
  expect(kept.loss).toBeCloseTo(kept.best.moves[0].attack, 0);
  // The plan for the rest of a run is the one with the most attack in it.
  const three = judge(view(READY, { ends: { pieces: 3 } }), put(piece("O", 8, 4)), 500)!;
  const sum = (l: Line) => l.moves.reduce((a, m) => a + m.attack, 0);
  expect(Math.round(three.loss)).toBe(sum(three.best) - sum(three.mine));
});

it("still counts what the drill is scored on at the very end", () => {
  const ends = (over: PlayerView["ends"]) => ({ ends: { pieces: 1, ...over }, b2b: 2 });
  const S = piece("S", 1, 0);
  const holes = [line(0, move(S)), line(3, move(piece("O", 0, 0)))] as const;
  expect(facts(...holes, [], ends({}))).toEqual([]);
  expect(facts(...holes, [], ends({ scores: "holes" }))).toEqual(["hole"]);
  const breaks = [line(0, move(FLAT, { lines: 3 })), line(3, move(FLAT))] as const;
  expect(facts(...breaks, [], ends({}))).toEqual([]);
  // The longest chain of the run is what it is, unless the plan still beats it.
  const chain = (longest: number) => ends({ scores: "chain", longest });
  expect(facts(...breaks, [], chain(2))).toEqual([]);
  const longer = line(3, move(FLAT, { lines: 1, spin: "mini", b2b: 3 }));
  expect(facts(breaks[0], longer, [], chain(2))).toEqual(["brokeB2b"]);
  expect(facts(breaks[0], longer, [], chain(12))).toEqual([]);
  // Attack with nothing left to cancel adds nothing to a score of cancelled lines.
  const cancel = ends({ scores: "cancel" });
  const quad = { lines: 4, attack: 5 };
  expect(facts(line(0, move(S)), line(9, move(FLAT, quad)), [], ends({}))).toEqual(["payoff"]);
  expect(facts(line(0, move(S)), line(9, move(FLAT, quad)), [], cancel)).toEqual([]);
  expect(facts(line(0, move(S)), line(9, move(FLAT, { ...quad, cancelled: 5 })), [], cancel))
    .toEqual(["payoff"]);
  const scores = (id: string) => {
    const { seen, drop } = watch(id);
    drop();
    return seen[0].view.ends!.scores;
  };
  expect(["clean-100", "flat-stack", "b2b-chain", "tsd-hunt", "cheese-clean", "app-100", "cancel-or-send", "td-run"].map(scores))
    .toEqual(["holes", "lasting", "chain", "tsd", "other", undefined, "cancel", "other"]);
  expect(scores("match-survive")).toBe("first");
});

it("blames no new gap that comes too late to be a lasting one", () => {
  const gap = [line(0, move(piece("S", 1, 0))), line(3, move(piece("O", 0, 0)))] as const;
  const left = (pieces: number) => facts(...gap, [], { ends: { pieces, scores: "lasting" } });
  // It has to stay for 14 pieces after this one to count.
  expect([left(15), left(14)]).toEqual([["hole"], []]);
  // A T still counts among the wasted ones, right to the end.
  const T = piece("T", 4, 0);
  const spin = move(T, { spin: "full", lines: 2, attack: 4 });
  expect(facts(line(0, move(T)), line(9, spin), [], { ends: { pieces: 1, scores: "lasting" } }))
    .toEqual(["wastedT"]);
});

it("has nothing to say where a drill forbids clears it would advise", () => {
  // Three rows are ready, but anything smaller than a quad is a violation.
  const rows = Array<string>(3).fill("JJJJJJJJJ.");
  const seen = (ends: PlayerView["ends"]) => view(rows, { current: "I", hold: "O", ends });
  const flat = put(piece("I", 1, 3, 2));
  expect(judge(seen({ lines: 2 }), flat, 500)!.facts).toEqual([{ kind: "finish", at: 0 }]);
  expect(judge(seen({ lines: 2, scores: "rules" }), flat, 500)).toBeNull();
  // In one drill only quads are allowed, in the other the chain may not end.
  for (const id of ["quads-40l", "mini-keeper"]) {
    const { seen: locks, drop } = watch(id);
    drop();
    expect(locks[0].view.ends!.scores, id).toBe("rules");
  }
});

it("knows the longest chain of the run so far", () => {
  const { session, seen, drop } = watch("b2b-chain");
  session.game.state.stats.maxB2b = 12;
  drop();
  expect(seen[0].view.ends).toMatchObject({ scores: "chain", longest: 12 });
});

it("never advises ending a long chain where the longest chain is the score", () => {
  // 92 pieces into a run of 150, with a chain of 13.
  const rows = [".J.......J", "JJJ......J", "JJJ...JJJJ", "JJJJ..JJJJ", "JJJJ.JJJJJ", "JJJJ.JJJJJ", "JJJJ.JJJJJ"];
  const v = (ends: PlayerView["ends"], mine = put(piece("I", -1, 7, 1))) =>
    judge(view(rows, { current: "I", hold: "T", queue: [..."OLSTO"] as Tetromino[], b2b: 13,
      pieces: 92, lockedAt: 46500, ends }), mine, 500)!;
  const cashes = ({ best }: { best: Line }) => best.moves.some((m) => m.lines && m.b2b < 0);
  // My I keeps the chain, so its Surge is not missed either way.
  const plain = v({ pieces: 58 });
  expect([cashes(plain), plain.facts]).toEqual([true, []]);
  const goal = { pieces: 58, scores: "chain", longest: 13 } as const;
  expect(cashes(v(goal))).toBe(false);
  expect(v(goal).facts.map((f) => f.kind)).not.toContain("payoff");
  // What the plan above advises is the mistake here, however much it sends.
  const [cash] = plain.best.moves;
  const surge = { ...put(cash.piece, cash.held), spin: cash.spin };
  expect(v({ pieces: 58 }, surge)).toMatchObject({ loss: 0, facts: [] });
  expect(v(goal, surge).facts).toContainEqual({ kind: "brokeB2b", chain: 13, at: null });
  // With too few pieces left to beat the longest one, ending it costs nothing.
  expect(v({ ...goal, longest: 90 }, surge)).toMatchObject({ loss: 0, facts: [] });
  // Reasons are left for a plan that keeps the chain at least as long as mine.
  const run = (over: PlayerView["ends"] = {}) => ({ b2b: 3, ends: { pieces: 58, scores: "chain", longest: 9, ...over } } as const);
  const clear = (b2b: number, attack = 0) => move(FLAT, { lines: 4, b2b, attack });
  const [S, quiet] = [move(piece("S", 1, 0), { b2b: 3 }), move(FLAT, { b2b: 3 })];
  expect(facts(line(0, S, quiet), line(3, quiet, clear(4, 5)), [], run())).toEqual(["payoff"]);
  expect(facts(line(0, S, clear(4)), line(3, quiet, quiet), [], run())).toEqual([]);
  expect(facts(line(0, S, quiet), line(3, quiet, clear(-1, 9)), [], run())).toEqual([]);
  // Mine ends it at once. Ending it a clear later only helps once it is the longest.
  const later = [line(0, clear(-1)), line(3, clear(4), clear(-1, 9))] as const;
  expect(facts(...later, [], run())).toEqual([]);
  expect(facts(...later, [], run({ longest: 3 }))).toEqual(["brokeB2b"]);
});

it("gives no reason for a plan that does worse on the score of the drill", () => {
  const run = (scores: NonNullable<PlayerView["ends"]>["scores"]) => ({ ends: { pieces: 58, scores } });
  const O = (y: number, over = {}) => move(piece("O", 8, y), over);
  const [S, quad] = [move(piece("S", 1, 0)), O(0, { lines: 4, attack: 5 })];
  const clean = line(0, move(piece("I", 1, 0, 2)), O(0), O(2));
  const holes = line(3, S, quad, O(2));
  expect(facts(clean, holes, [], {})).toEqual(["payoff"]);
  for (const scores of ["holes", "lasting"] as const) expect(facts(clean, holes, [], run(scores))).toEqual([]);
  const tsd = move(piece("T", 4, 0), { spin: "full", lines: 2, attack: 1 });
  expect(facts(line(0, S, tsd), line(3, quad), [], run("tsd"))).toEqual([]);
  expect(facts(line(0, S, S), line(3, quad), [], run("tsd"))).not.toEqual([]);
  const cancels = (cancelled: number) => line(0, S, { ...S, lines: 2, cancelled });
  expect(facts(cancels(2), line(3, quad), [], run("cancel"))).toEqual([]);
  expect(facts(cancels(0), line(3, quad), [], run("cancel"))).not.toEqual([]);
  // A top out ends every run, whatever is scored.
  expect(facts(line(-1e6, tsd), line(3, move(FLAT)), [], run("tsd"))).toEqual(["topOut"]);
});

it("asks a T-spin double hunt for nothing but T-spin doubles at the end", () => {
  const T = piece("T", 4, 0);
  const tsd = move(T, { spin: "full", lines: 2, attack: 4, b2b: 0 });
  const quad = move(FLAT, { lines: 4, attack: 9 });
  const hunt = { ends: { pieces: 2, scores: "tsd" } } as const;
  expect(facts(line(0, tsd, move(FLAT)), line(9, move(FLAT), quad), [], hunt)).toEqual([]);
  expect(facts(line(0, move(T), move(FLAT)), line(9, move(FLAT), quad), [], hunt)).toEqual([]);
  expect(facts(line(0, move(T), move(FLAT)), line(3, move(FLAT), tsd), [], hunt))
    .toEqual(["payoff", "wastedT"]);
  // One that my plan makes as well counts for nothing.
  expect(facts(line(0, tsd, move(FLAT)), line(3, move(FLAT), { ...tsd, attack: 9 }), [], hunt))
    .toEqual([]);
});

it("claims nothing about a score it cannot judge", () => {
  // Clean cheese counts attack too, so the slower T-spin double can be worth more.
  const rows = ["...J......", "XXX...XXXX", "XXXX.XXXXX"];
  const v = (ends: PlayerView["ends"]) =>
    judge(view(rows, { current: "L", hold: "T", ends }), put(piece("L", 8, 2)), 500)!;
  expect(v({ garbage: true }).facts.map((f) => f.kind)).toEqual(["finish"]);
  expect(v({ garbage: true, scores: "other" }).facts.map((f) => f.kind)).not.toContain("finish");
  const last = v({ pieces: 1, scores: "other" });
  expect(last.facts).toEqual([]);
  // My move ends the run, so nothing that comes later can be missed.
  const ending = line(0, move(piece("I", 8, 1, 1), { lines: 1, garbage: 1 }));
  const mine = (ends?: PlayerView["ends"]) => facts(ending,
    line(3, move(FLAT), move(FLAT, { lines: 4, attack: 9 })), ["XXXXXXXXX."], { ends });
  expect(mine()).not.toEqual([]);
  expect(mine({ garbage: true, scores: "other" })).toEqual([]);
});

it("does not speak of attack in a run that fails either way", () => {
  // Six garbage rows are too many for three pieces.
  const rows = Array<string>(6).fill("XXXXXXXXX.");
  const v = (ends: PlayerView["ends"]) => judge(view(rows, { current: "O", hold: "Z", ends }),
    put(piece("O", 8, 6)), 500)!.facts.map((f) => f.kind);
  expect(v({ pieces: 3 })).toContain("payoff");
  expect(v({ garbage: true, pieces: 3 })).toEqual([]);
});

it("knows that a match drill fails after too many pieces", () => {
  const { session, seen, drop } = watch("match-repair", undefined, 7);
  const limit = 3 * session.start!.pieces!;
  drop();
  expect(seen[0].view.ends).toEqual({ clean: true, pieces: limit });
  session.restart(8);
  drop();
  expect(seen[0].view.ends!.pieces).toBe(3 * session.start!.pieces!);
});

it("does not blame the move that finishes the run", () => {
  // One line for no attack, which also ends a chain.
  const single = (ends?: PlayerView["ends"]) =>
    judge(view(["JJJJJJJ..."], { current: "J", hold: "O", b2b: 1, ends }),
      put(piece("J", 8, 0)), 500)!;
  const kinds = (v: ReturnType<typeof single>) => v.facts.map((f) => f.kind);
  expect(kinds(single())).toContain("smallClear");
  expect(single({ lines: 1 })).toMatchObject({ loss: 0, facts: [] });
});

it("does not ask to save something for after the run", () => {
  const T = piece("T", 4, 0);
  const spin = move(T, { spin: "full", lines: 1, attack: 2 });
  const wastes = [line(0, move(T)), line(1, move(FLAT), spin)] as const;
  const rows: string[] = [];
  expect(facts(...wastes, rows, {})).toEqual(["wastedT"]);
  expect(facts(...wastes, rows, { ends: { pieces: 2 } })).toEqual(["wastedT"]);
  // Two lines now beat a T laid flat, but no T-spin is left in the run.
  const two = ["J.........", "JJJJJJJJ..", "JJJJJJJJ.."];
  for (const pieces of [1, 2])
    expect(judge(view(two, { current: "T", hold: "O", ends: { pieces } }), put(piece("T", 4, 2)), 500)!
      .facts.map((f) => f.kind)).toEqual([]);
  const breaks = [line(0, move(FLAT, { lines: 3 })), line(1, move(FLAT))] as const;
  expect(facts(...breaks, rows, { b2b: 2 })).toEqual(["brokeB2b"]);
  expect(facts(...breaks, rows, { b2b: 2, ends: { pieces: 1 } })).toEqual([]);
  // The stack is worth nothing any more, unless there are pieces after the plan.
  const gap = [line(0, move(piece("S", 1, 0)), move(FLAT)), line(2, move(piece("O", 5, 0)), spin)] as const;
  expect(facts(...gap, rows, { ends: { pieces: 3 } })).toEqual(["hole"]);
  expect(facts(...gap, rows, { ends: { pieces: 2 } })).toEqual([]);
});

it("shows a best move for the pieces the run still has", () => {
  const { session } = watch("match-spike");
  session.game.tick(0);
  expect(session.game.view()!.ends).toEqual({ pieces: 7 });
  // Real turns, as if each were the last piece: then only its attack counts.
  let changed = 0;
  for (let seed = 0; seed < 12; seed++) {
    const view = watch("match-spike", undefined, seed).session.game.view()!;
    const last = bestFrom({ ...view, ends: { pieces: 1 } }, 500)!.move;
    const all = searchLines(toSearch(view, 500), { depth: 1 }).lines;
    expect(last.attack).toBe(Math.max(...all.map((l) => l.moves[0].attack)));
    if (JSON.stringify(bestFrom(view, 500)!.move) !== JSON.stringify(last)) changed++;
  }
  expect(changed).toBeGreaterThan(0);
});

const garbageIn = ({ moves }: Line) => moves.reduce((sum, m) => sum + m.garbage, 0);

it("puts digging first where clearing the garbage is the goal", () => {
  // The first piece of a real run of cheese-10. The L clears two garbage rows.
  const rows = [...Array<string>(3).fill("XXXXXXX.XX"), ...Array<string>(2).fill("XXXXXXXXX."),
    "X.XXXXXXXX", ...Array<string>(3).fill("XXXXXXXXX.")];
  const { session, seen } = watch("cheese-10", undefined, 6);
  session.tick(700);
  expect(session.game.placeAt(piece("L", 7, 8, 3), false, null)).toBe(true);
  const [{ view: real, placement }] = seen;
  expect(real.board).toEqual(boardFromRows(rows));
  // In a match a T-spin is worth more than those two rows, but not here.
  const kindsOf = (view: PlayerView) => judge(view, placement, 700)!.facts.map((f) => f.kind);
  expect(kindsOf({ ...real, ends: undefined, cheese: undefined })).toContain("smallClear");
  expect(kindsOf(real)).toEqual([]);
});

it("plans for the goal of the run on boards from real matches", () => {
  const plan = (kind: "dig" | "repair", i: number, ends?: PlayerView["ends"]) => {
    const { rows, queue, hold, b2b, combo } = STARTS[kind][i];
    const [current, ...next] = [...queue] as Tetromino[];
    const seen = view(rows.split("/"), { current, hold, queue: next.slice(0, 5), b2b, combo, ends, pieces: 0 });
    const [{ piece: first }] = fastMoves(toFast(seen.board), current);
    return judge(seen, put(first), 500)!.best;
  };
  // Left to itself the search builds up for attack and clears no garbage at all.
  for (const i of [4, 11, 14]) {
    expect(garbageIn(plan("dig", i))).toBe(0);
    expect(garbageIn(plan("dig", i, { garbage: true }))).toBeGreaterThan(4);
  }
  // These two stacks are free of gaps after four pieces.
  for (const i of [4, 19]) expect(plan("repair", i, { clean: true }).moves).toHaveLength(4);
});

it("plans without gaps where gaps are the score", () => {
  // From a run of clean-100. The best plan for a match ends with two gaps here.
  const rows = ["I.........", "I........T", "I.......TT", "I.......ST", "OO......SS", "OO......IS", "JJ.ZZ...II",
    "JLLLZZ..II", "JLL.SS..II", "LLLSS...ZI", "LLLJOO.ZZZ", "LSSJOO.ZZZ", "LLSSOO.JZI"];
  const gapsAfter = (scores?: "holes" | "lasting") => {
    const seen = view(rows, { current: "S", hold: "T", queue: ["T", "L", "I", "Z", "J"], b2b: 4,
      pieces: 48, ends: { pieces: 52, scores } });
    const spin = { ...put(piece("T", 6, 3, 2), true), spin: "full" as const };
    const { moves } = judge(seen, spin, 700)!.best;
    const end = moves.reduce((board, m) => lockFast(board, m.piece).board, toFast(seen.board));
    return boardFeatures(end, 0, null, -1)[Object.keys(BOARD_FEATURES).indexOf("holes")];
  };
  expect([gapsAfter(), gapsAfter("holes"), gapsAfter("lasting")]).toEqual([2, 0, 0]);
});

it("counts attack in a run with a goal only when it gets there as soon", () => {
  const rows = ["XXXXXXXXX.", "XXXXXXXXX."];
  const clear = (garbage: number, attack = 0) => move(FLAT, { lines: 1, garbage, attack });
  const [wait, digs, quad] = [move(FLAT), clear(1), clear(1, 5)];
  const get = (mine: LineMove[], best: LineMove[], ends: PlayerView["ends"]) =>
    facts(line(0, ...mine), line(3, ...best), rows, { ends });
  const dig = { garbage: true } as const;
  // The better plan clears the garbage as fast as mine, faster, or more slowly.
  expect(get([wait, digs], [wait, quad], dig)).toEqual(["payoff"]);
  expect(get([wait, wait, digs], [wait, quad], dig)).toEqual(["payoff"]);
  expect(get([digs, wait], [wait, quad], dig)).toEqual([]);
  expect(get([digs, wait], [wait, quad], {})).toEqual(["payoff", "smallClear"]);
  // Less garbage in all is no better plan, whatever it sends.
  expect(get([digs, digs], [wait, quad], dig)).toEqual([]);
  // Lines and gaps are not cleared any faster by attack.
  expect(get([wait, digs], [wait, quad], { lines: 30 })).toEqual([]);
  expect(get([wait, digs], [wait, quad], { clean: true })).toEqual([]);
  const [S, low] = [move(piece("S", 1, 2)), move(piece("I", 1, 2, 2))];
  const next = move(piece("I", 5, 2, 2), { lines: 1, garbage: 1 });
  for (const ends of [dig, { lines: 30 }] as const)
    expect(get([S, next], [low, next], ends)).toEqual(["hole"]);
});

it("counts the attack of the first seven pieces where only that is the score", () => {
  const { session, seen, drop } = watch("match-survive");
  for (const pieces of [0, 6, 7]) {
    session.game.state.pieces = pieces;
    drop();
  }
  expect([0, 6, 7].map((i) => seen[i].view.ends)).toEqual([
    { pieces: 14, scores: "first", first: 7 }, { pieces: 8, scores: "first", first: 1 },
    { pieces: 7, scores: "first", first: 0 }]);
  // The last of the seven. My double lets the Surge go in time, the plan does not.
  const rows = ["L.........", "L....OO...", "LL...OO.JJ", "IZZ..LSSJJ", "IZZZ.SSLLL",
    ...Array<string>(11).fill("XX.XXXXXXX")];
  const run = (ends: PlayerView["ends"]) => judge(view(rows, { current: "T", hold: "S", ends,
    queue: ["I", "T", "Z", "S", "I"], b2b: 13, lockedAt: 4200, pieces: 6, openerPhase: 0 }),
    put(piece("T", 4, 12, 3)), 600)!;
  const early = (l: Line, n: number) => l.moves.slice(0, n).reduce((sum, m) => sum + m.attack, 0);
  expect(early(run({}).best, 1)).toBeLessThan(early(run({}).mine, 1));
  expect(run({ pieces: 8, scores: "first", first: 1 }).facts).toEqual([]);
  // A plan that sends no more within them has no attack to show for it.
  const quad = move(FLAT, { lines: 4, attack: 5 });
  const late = (first: number) => facts(line(0, move(FLAT), move(FLAT)), line(3, move(FLAT), quad),
    [], { ends: { pieces: 14, scores: "first", first } });
  expect([late(2), late(1)]).toEqual([["payoff"], []]);
  // Nor one that comes after them, whatever else it sends in time.
  const single = move(FLAT, { lines: 1, attack: 1 });
  const both = (first: number) => facts(line(0, move(FLAT), move(FLAT)), line(3, single, quad),
    [], { ends: { pieces: 14, scores: "first", first } });
  expect([both(2), both(1)]).toEqual([["payoff"], []]);
});

it("adds up a missed attack over the pieces that still count alone", () => {
  const ends = { pieces: 8, scores: "first", first: 1 } as const;
  const five = line(3, move(FLAT, { lines: 4, attack: 5 }), move(FLAT));
  const said = (later: number, over: Partial<PlayerView> = { ends }) => factsFor(
    toSearch(view([], over), 500), line(0, move(FLAT), move(FLAT, { lines: 2, attack: later })), five);
  // What the player's plan sends on the piece after them is worth nothing.
  for (const later of [2, 4])
    expect(said(later), `${later} lines too late`)
      .toEqual([{ kind: "payoff", at: 0, attack: 5, mine: 0, within: 1 }]);
  expect([said(2, {}), said(4, {})]).toEqual([[{ kind: "payoff", at: 0, attack: 5, mine: 2 }], []]);
  // Nor is a chain kept for later, however big its Surge would be.
  const surge = line(3, move(FLAT, { lines: 1, attack: 6, surge: 5, b2b: -1 }), move(FLAT));
  const keeps = (over: Partial<PlayerView>) => factsFor(toSearch(view([], { b2b: 5, ...over }), 500),
    line(0, move(FLAT, { b2b: 5 }), move(FLAT, { b2b: 5 })), surge).map((f) => f.kind);
  expect([keeps({ ends }), keeps({})]).toEqual([["payoff"], []]);
});

it("asks for no attack once the first seven pieces are down", () => {
  const { session, seen } = watch("match-survive", undefined, 3);
  for (const taps of [-5, 5, 0, -3, 3, -5, 5, 0]) {
    const key = taps < 0 ? "left" : "right";
    for (let i = 0; i < Math.abs(taps); i++) { session.game.keyDown(key); session.game.keyUp(key); }
    session.game.keyDown("hardDrop");
    session.game.keyUp("hardDrop");
  }
  const { view: before, placement } = seen[7];
  expect(before.ends).toEqual({ pieces: 7, scores: "first", first: 0 });
  // Freely played on, there would be 3 lines to gain.
  expect(judge({ ...before, ends: undefined }, placement, 500)!.facts).toMatchObject([{ kind: "moreAttack" }]);
  const { facts: said, missed } = judge(before, placement, 500)!;
  expect([said, missed]).toEqual([[], 0]);
});

it("finds nothing to lose in the move that ends the run", () => {
  // The last row of clean cheese, which also ends a chain of 5.
  const seen = view(["XXXXXXXXX."], { current: "I", hold: "O", b2b: 5,
    queue: ["T", "J", "L", "S", "Z"], cheese: { rows: 9, left: 0 },
    ends: { garbage: true, scores: "other" } });
  expect(judge(seen, put(piece("I", 8, 1, 1)), 500)).toMatchObject({ loss: 0, facts: [] });
});
