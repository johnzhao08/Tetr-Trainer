import { expect, it } from "vitest";
import { cells, TYPES } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import { BOARD_FEATURES, boardFeatures } from "../src/core/features";
import { lockFast, toFast } from "../src/core/fastBoard";
import type { FastBoard } from "../src/core/fastBoard";
import { fastMoves } from "../src/core/fastMoves";
import { Game } from "../src/core/game";
import type { Placement } from "../src/core/game";
import type { PlayerView } from "../src/core/playerView";
import { toSearch } from "../src/core/playerView";
import { boardFromRows } from "../src/core/position";
import { scoreMove } from "../src/core/search";
import type { Line, LineMove } from "../src/core/search";
import { defaultOptions, FLAT_RAMP } from "../src/core/incoming";
import type { GameOptions } from "../src/core/incoming";
import { defaultSettings } from "../src/core/settings";
import { cleanFits, factsFor, judge, spot } from "../src/core/verdict";
import type { Verdict } from "../src/core/verdict";
// 277 placements from one real TETRA LEAGUE match (X+ rank, December 2026).
import match from "./fixtures/real-match.json";

const view = (rows: string[], over: Partial<PlayerView> = {}): PlayerView => ({
  board: boardFromRows(rows), current: "T", hold: null, unseen: TYPES,
  queue: ["L", "J", "S", "Z", "I"], b2b: -1, combo: -1, incoming: [],
  lockedAt: 500, pieces: 100, openerPhase: 14, garbageCap: 8, ramp: FLAT_RAMP,
  canHold: true, ...over,
});

const put = (piece: Piece, held = false, spin: LineMove["spin"] = null) =>
  ({ index: 3, landing: piece, held, spin }) as Placement;
const piece = (type: Tetromino, x: number, y: number,
  rotation: Piece["rotation"] = 0): Piece => ({ type, x, y, rotation });
const move = (p: Piece, over: Partial<LineMove> = {}): LineMove => ({
  piece: p, held: false, spin: null, lines: 0, garbage: 0, attack: 0,
  sent: 0, cancelled: 0, surge: 0, b2b: -1, combo: -1, tanked: 0, ...over,
});
// Pieces for the made-up lines, on an empty board unless a test says so.
const FLAT_I = piece("I", 1, 0, 2);
const LEFT_I = piece("I", -1, 1, 1);
const O = piece("O", 0, 0);
const T = piece("T", 4, 0);
const line = (score: number, ...moves: LineMove[]): Line => ({ score, moves });
const facts = (mine: Line, best: Line, rows: string[] = [], over = {}) =>
  factsFor(toSearch(view(rows, over), 500), mine, best);
const kinds = (...args: Parameters<typeof facts>) => facts(...args).map((f) => f.kind);

it("reports a top out only when the better line survives", () => {
  const mine = line(-1e6, move(FLAT_I), move(O));
  const up = (y: number) => move(piece("I", 1, y, 2));
  const survives = line(0, up(0), up(1), up(2));
  expect(facts(mine, survives)).toEqual([{ kind: "topOut", pieces: 2, alive: 3 }]);
  expect(kinds(mine, line(-999000, move(FLAT_I)))).toEqual([]);
  // It has to last at least as long as my own line, whatever comes next.
  expect(kinds(mine, line(0, up(0)))).toEqual([]);
  const tall = Array<string>(22).fill("......J...");
  const low = [move(piece("O", 0, 0)), move(piece("O", 0, 2))];
  const alive = (queue: Tetromino[], unseen: readonly Tetromino[] = TYPES) =>
    facts(line(-1e6, move(O)), line(0, ...low), tall, { queue, unseen }).map(
      (f) => f.kind === "topOut" && f.alive);
  // An I could not enter here, so a plan is only safe while no I can come.
  expect(alive(["L", "J"])).toEqual([2]);
  expect(alive(["L"])).toEqual([1]);
  expect(alive(["L"], ["S", "Z"])).toEqual([2]);
  expect(alive(["I", "J"])).toEqual([]);
});

/** Plays the better plan in place of my move, exactly as it is shown. */
function playPlan(game: Game, { best }: Verdict) {
  game.undo();
  return best.moves.map((m) => {
    const before = game.state.stats.attack;
    const ok = game.placeAt(m.piece, m.held, m.spin);
    return ok && game.state.stats.attack - before === m.attack && game.state.status;
  });
}

/** A real game from this position, and what the coach says on `mine`. */
function judged(
  start: { rows: string[]; queue: string; hold?: Tetromino; b2b?: number },
  mine: Piece,
  { seed = 1, ...options }: Partial<GameOptions> & { seed?: number; } = {},
  garbage = 0,
) {
  const rows = start.rows.join("/");
  const game = new Game(seed, defaultSettings(), { ...defaultOptions(), ...options,
    start: { hold: null, b2b: -1, combo: -1, ...start, rows } });
  if (garbage) game.receive(garbage, 0);
  let seen!: { view: PlayerView; placement: Placement };
  game.listenToLocks((info) => (seen = info));
  expect(game.placeAt(mine, false, null)).toBe(true);
  return { game, v: judge(seen.view, seen.placement, 500)! };
}

it("never recommends a move that loses once a dig drill adds its rows", () => {
  const rows = ["..JJ......", ...Array<string>(16).fill("..J......."),
    ...Array<string>(2).fill("JJJJJJJJ.."), ...Array<string>(4).fill("XXXXXXXXX.")];
  const start = { rows, queue: "OJTLSZI", hold: "I", b2b: 2 } as const;
  const cheese = { rows: 4, total: 20, messiness: 1 };
  const { game, v } = judged(start, piece("O", 8, 4), { cheese });
  // The I would clear a quad, but four new rows then block the next J.
  expect([v.loss, v.facts]).toEqual([0, []]);
  expect(playPlan(game, v)).toEqual(v.best.moves.map(() => "playing"));
  // Without new rows it is the better move.
  expect(judged(start, piece("O", 8, 4)).v.best.moves[0]).toMatchObject({ held: true, lines: 4 });
});

it("promises attack only while the game is sure to go on", () => {
  const rows = [...Array<string>(17).fill("......J..."), "......JJJJ",
    ...Array<string>(4).fill("......J...")];
  const start = { rows, queue: "OZTSLJI", b2b: 8 };
  const { game, v } = judged(start, piece("O", 1, 0));
  // The I after the previews cannot enter, so the plan may end there.
  const played = playPlan(game, v);
  expect(played).not.toContain(false);
  expect(played.slice(0, -1)).toEqual(v.best.moves.slice(1).map(() => "playing"));
  expect(v.facts.map((f) => f.kind)).not.toContain("moreAttack");
});

it("plans a dig drill only up to the move that lets new rows in", () => {
  const dig = (rows: string[], queue: string, total: number) => {
    const game = new Game(123, defaultSettings(), { ...defaultOptions(),
      start: { rows: rows.join("/"), queue, hold: null, b2b: -1, combo: -1 },
      cheese: { rows: rows.length, total, messiness: 1 } });
    let seen!: { view: PlayerView; placement: Placement };
    game.listenToLocks((info) => (seen = info));
    game.keyDown("hardDrop");
    game.keyUp("hardDrop");
    const v = judge(seen.view, seen.placement, 500)!;
    return { v, played: playPlan(game, v), dealt: game.state.cheese!.dealt };
  };
  // The quad on the second piece would be an all clear, but for the new row.
  const well = ".XXXXXXXX.";
  const quad = dig([".XXXXXXXXX", well, well, well, "XXXXXXXXX."], "IITLJSO", 18);
  expect(quad.played).toEqual(quad.v.best.moves.map(() => "playing"));
  expect([quad.v.more, quad.v.facts.map((f) => f.kind)]).toEqual([false, []]);
  // Without new rows the plan goes on, all clear and all.
  const rows = Array<string>(4).fill("XXXXXXXXX.");
  expect(dig(rows, "IOTLJSZ", 4).v.best.moves).toHaveLength(1);
  expect(dig(rows, "IOTLJSZ", 0).v.best.moves).toHaveLength(6);
});

it("survives as long as it says, with whatever piece comes next", () => {
  const rows = [...Array<string>(2).fill("....J....."), ...Array<string>(18).fill("....J.J...")];
  const game = new Game(143, defaultSettings(), { ...defaultOptions(),
    start: { rows: rows.join("/"), queue: "", hold: null, b2b: -1, combo: -1 } });
  let seen!: { view: PlayerView; placement: Placement };
  game.listenToLocks((info) => (seen = info));
  expect(game.placeAt(piece("I", 5, 19, 1), false, null)).toBe(true);
  game.keyDown("hardDrop");
  const v = judge(seen.view, seen.placement, 500)!;
  const [fact] = v.facts;
  // The sixth piece is not in the previews, and an I cannot enter any more.
  expect(fact).toEqual({ kind: "topOut", pieces: 1, alive: 4 });
  expect(playPlan(game, v)).toEqual([...Array(4).fill("playing"), "over"]);
});

const quadAt = (at: number) =>
  line(3, ...[0, 1, 2, 3, 4].map((i) => move(FLAT_I, i === at ? { attack: 4 } : {})));

it("reports a payoff missed within the next pieces", () => {
  const mine = line(0, move(FLAT_I), move(FLAT_I, { attack: 1, lines: 2 }));
  const missed = { kind: "payoff", at: 2, attack: 4, mine: 1 };
  expect(facts(mine, quadAt(2))).toEqual([missed]);
  // Too late, too small a gap, too small a loss, or I get my own soon after.
  expect(kinds(mine, quadAt(4))).toEqual(["moreAttack"]);
  const close = line(0, move(FLAT_I, { attack: 2, lines: 3 }));
  expect(kinds(close, quadAt(2))).toEqual([]);
  expect(kinds({ ...mine, score: 2 }, quadAt(2))).toEqual([]);
  const later = line(0, ...quadAt(3).moves);
  expect(kinds(later, quadAt(2))).toEqual([]);
});

it("promises only what the hole of new garbage cannot change", () => {
  // Four rows ready for an I in column 10, and one garbage line on its way.
  const ready = Array<string>(4).fill("JJJJJJJJJ.");
  const input = (rows: string[], lines: number) => view(rows, { current: "O", hold: "Z",
    queue: ["I", "J", "L", "S", "O"], incoming: lines ? [{ lines, readyAt: 0 }] : [] });
  const cover = put(piece("O", 8, 4));
  const quad = judge(input(ready, 1), cover, 500)!;
  // With the hole under the well the I sinks and clears the new row as well.
  expect(quad.facts[0]).toMatchObject({ kind: "payoff", at: 1, attack: 4 });
  expect([quad.best.moves.length, quad.more]).toEqual([2, true]);
  const dry = judge(input(ready, 0), cover, 500)!;
  expect([dry.best.moves.length, dry.more]).toEqual([6, false]);
  // Any other piece on one cell of the floor could end up somewhere else.
  const wait = move(O, { tanked: 1 });
  const early = line(0, move(FLAT_I), move(FLAT_I));
  const after = (p: Piece, spin: LineMove["spin"] = null) =>
    kinds(early, line(3, wait, move(p, { attack: 5, lines: 3, spin })));
  // After the rise the floor is at y = 1.
  expect(after(piece("L", 7, 2, 3))).toEqual([]);
  expect(kinds(early, line(3, move(O), move(piece("L", 7, 1, 3), { attack: 5 }))))
    .toEqual(["payoff"]);
  // On two cells it stays where it was, whatever the hole.
  expect(after(piece("O", 4, 1))).toEqual(["payoff"]);
  // Flat on the floor a hole can still open a corner beside a T.
  expect(after(piece("T", 4, 1))).toEqual(["payoff"]);
  expect(after(piece("T", 4, 1), "mini")).toEqual([]);
  // The spin of a wasted T may not come either, so it is not promised.
  const spun = move(piece("T", 8, 2, 1), { spin: "full", lines: 2, attack: 4 });
  expect(kinds(line(0, move(T)), line(1, wait, spun))).toEqual([]);
  expect(kinds(line(0, move(T)), line(1, move(O), spun))).toEqual(["wastedT"]);
});

it("knows that a dig drill pushes new rows in", () => {
  const rows = ["XXXXX.XXXX", "XXXXXXXXX."];
  const flat = line(0, move(piece("Z", 0, 2)));
  const digs = line(2, move(piece("I", 8, 1, 1), { lines: 1, garbage: 1 }),
    move(piece("I", 4, 1, 1), { attack: 5, lines: 3 }));
  expect(kinds(flat, digs, rows)).toEqual(["payoff", "hole"]);
  // The row it clears is replaced by one with a hole nobody knows.
  expect(kinds(flat, digs, rows, { cheese: { rows: 2, left: 3 } })).toEqual([]);
  expect(kinds(flat, digs, rows, { cheese: { rows: 2, left: 0 } })).toEqual(["payoff", "hole"]);
});

it("reports garbage that rose when it could have been held back", () => {
  const mine = (tanked: number) => line(0, move(O, { tanked }));
  const best = line(1, move(FLAT_I, { cancelled: 2, lines: 2 }));
  const rose = { kind: "tanked", lines: 3, cancelled: 2 };
  expect(facts(mine(3), best)).toEqual([rose]);
  expect(kinds(mine(1), best)).toEqual([]);
  expect(kinds(mine(3), line(1, move(FLAT_I, { tanked: 1 })))).toEqual([]);
  expect(kinds(mine(3), { ...best, score: 0.5 })).toEqual([]);
  // Letting the same lines rise on the next piece holds nothing back.
  const next = (tanked: number) => line(1, ...best.moves, move(O, { tanked }));
  const waits = line(0, ...mine(3).moves, move(O));
  expect(kinds(waits, next(3))).toEqual([]);
  expect(facts(waits, next(1))).toEqual([rose]);
});

it("reports a back-to-back chain my clear ended", () => {
  const mine = line(0, move(O, { lines: 3 }));
  const best = line(1, move(FLAT_I));
  const ended = { kind: "brokeB2b", chain: 1, at: null };
  expect(facts(mine, best, [], { b2b: 1 })).toEqual([ended]);
  expect(kinds(mine, best, [], { b2b: 0 })).toEqual([]);
  const both = line(1, move(FLAT_I, { lines: 3 }));
  expect(kinds(mine, both, [], { b2b: 1 })).toEqual([]);
});

it("blames a broken chain only on a plan that has a use for it", () => {
  const chain = { b2b: 4 };
  const mine = line(0, move(O, { lines: 1, attack: 5, surge: 4 }), move(FLAT_I));
  const later = (over: Partial<LineMove>) => line(1, move(FLAT_I), move(O, over));
  // It goes on with a clear that keeps the chain.
  expect(facts(mine, later({ lines: 1, spin: "mini", b2b: 5, attack: 5 }), [], chain))
    .toEqual([{ kind: "brokeB2b", chain: 4, at: 1 }]);
  // But a Surge I cashed in is no mistake when the plan sends less in all.
  const kept = { lines: 1, spin: "mini", b2b: 5 } as const;
  expect(kinds(mine, later({ ...kept, attack: 5 }), [], chain)).toContain("brokeB2b");
  expect(kinds(mine, later({ ...kept, attack: 4 }), [], chain)).not.toContain("brokeB2b");
  expect(kinds(line(0, move(O, { lines: 1, attack: 5 })), later(kept), [], chain)).toContain("brokeB2b");
  // Or it ends it as well, for nothing, or for the Surge I had already.
  expect(kinds(mine, later({ lines: 1 }), [], chain)).toEqual([]);
  expect(kinds(mine, later({ lines: 1, attack: 5, surge: 4 }), [], chain)).toEqual([]);
  // Unless that brings in more than mine did by then.
  expect(facts(mine, later({ lines: 3, attack: 8, surge: 4 }), [], chain))
    .toContainEqual({ kind: "brokeB2b", chain: 4, at: 1 });
});

it("reports a T used without a clearing spin", () => {
  const mine = line(0, move(T));
  const tsd = move(T, { spin: "full", lines: 2, attack: 4 });
  const best = line(1, move(FLAT_I), move(O), tsd);
  expect(facts(mine, best)).toEqual([{ kind: "wastedT", at: 2, kept: false }]);
  expect(kinds(line(0, tsd), best)).toEqual([]);
  expect(kinds(mine, line(1, move(T)))).toEqual([]);
  // No spin follows, so the T was not wasted on anything.
  expect(kinds(mine, line(1, move(FLAT_I)))).toEqual([]);
  // The next T does the same for me by then, or something else does more.
  const [i, o] = [move(FLAT_I), move(O)];
  expect(kinds(line(0, move(T), i, tsd), best)).toEqual([]);
  expect(kinds(line(0, move(T), { ...o, lines: 2, attack: 3 }, { ...o, lines: 3, attack: 2 }), best))
    .toEqual([]);
  expect(kinds(line(0, move(T), i, o, tsd), best)).toEqual(["wastedT"]);
});

it("knows whether the wasted T itself would have waited in hold", () => {
  const [i, o] = [move(FLAT_I), move(O)];
  const tsd = move(T, { spin: "full", lines: 2, attack: 4 });
  const held = (m: LineMove) => ({ ...m, held: true });
  const kept = (hold: Tetromino | null, mine: LineMove, ...best: LineMove[]) =>
    facts(line(0, mine), line(1, ...best), [], { hold })
      .flatMap((f) => (f.kind === "wastedT" ? [f.kept] : []));
  // The current T goes into hold and comes back out for the spin.
  expect(kept("I", move(T), held(i), o, held(tsd))).toEqual([true]);
  expect(kept(null, move(T), held(i), o, held(tsd))).toEqual([true]);
  // Another hold takes that T out first, or the spin uses a T from the queue.
  expect(kept("I", move(T), held(i), held(o), held(tsd))).toEqual([false]);
  expect(kept("I", move(T), held(i), o, tsd)).toEqual([false]);
  // The T was waiting in hold already, and the better line leaves it there.
  expect(kept("T", held(move(T)), i, held(tsd))).toEqual([true]);
  // Hold was empty: the T came from the queue, so it never waited in hold.
  expect(kept(null, held(move(T)), i, held(tsd))).toEqual([false]);
});

// Column 10 is the hole of the garbage row.
const DIG = ["XXXXXXXXX."];

it("reports a covered garbage hole", () => {
  const mine = line(0, move(piece("O", 8, 1)));
  const best = line(1, move(piece("O", 0, 1)));
  expect(facts(mine, best, DIG)).toEqual([
    { kind: "buriedHole", rows: 2, before: 0, best: 0, cleared: 0 },
  ]);
  const dig = line(1, move(piece("I", 8, 1, 1), { lines: 1, garbage: 1 }));
  expect(facts(mine, dig, DIG)).toContainEqual(
    { kind: "buriedHole", rows: 2, before: 0, best: 0, cleared: 1 });
  // Both leave the hole covered just as deep.
  const covered = ["........OO", "........OO", ...DIG];
  expect(kinds(line(0, move(piece("O", 0, 1))),
    line(1, move(piece("O", 2, 1))), covered)).toEqual([]);
  // One more on top of it is not what covered it.
  expect(facts(line(0, move(piece("O", 8, 3))), line(1, move(piece("O", 0, 1))), covered))
    .toEqual([{ kind: "buriedHole", rows: 4, before: 2, best: 2, cleared: 0 }]);
});

it("does not blame a covered hole that the better plan covers next", () => {
  const O_AT = (x: number, y = 1) => move(piece("O", x, y));
  const mine = line(0, O_AT(8), O_AT(0), O_AT(2));
  const leaves = line(1, O_AT(0), O_AT(2), O_AT(4));
  expect(kinds(mine, leaves, DIG)).toEqual(["buriedHole"]);
  expect(kinds(mine, line(1, O_AT(0), O_AT(8), O_AT(8, 3)), DIG)).toEqual([]);
  // Nor one that the next piece of my plan opens as well.
  const covered = ["JJJJJJ..JJ", ...DIG];
  const [open, side] = [move(piece("O", 6, 1), { lines: 1 }), O_AT(0, 2)];
  expect(kinds(line(0, side, side), line(1, open, side), covered)).toEqual(["buriedHole"]);
  expect(kinds(line(0, side, open), line(1, open, side), covered)).toEqual([]);
});

it("compares the same garbage hole before and after a clear", () => {
  // Two garbage rows; the lower one's hole, column 1, is under the upper row.
  const two = ["XXXXXXXXX.", ".XXXXXXXXX"];
  const dig = move(piece("I", 8, 2, 1), { lines: 1, garbage: 1 });
  const cover = move(piece("O", 8, 2));
  const under = ["OO........", "OO........", ...two];
  // My I dug the top row. The hole that shows up now was covered before.
  expect(kinds(line(0, dig), line(1, move(piece("O", 3, 2))), under))
    .not.toContain("buriedHole");
  // The better move digs it, however deep the next hole is.
  expect(facts(line(0, cover), line(1, dig), under)).toContainEqual(
    { kind: "buriedHole", rows: 2, before: 0, best: 0, cleared: 1 });
});

it("says nothing about a garbage row with two holes", () => {
  // The I fills one of them. The other one is not the hole the O covered.
  const mine = line(0, move(piece("O", 8, 1)));
  const fills = line(1, move(piece("I", 7, 1, 1)));
  expect(cells(fills.moves[0].piece).map(([x]) => x)).toEqual([8, 8, 8, 8]);
  expect(kinds(mine, fills, ["XX.XXXXX.X"])).not.toContain("buriedHole");
});

it("counts the garbage that rises on the lock among the gaps", () => {
  const rows = ["J.........", ".JJJJJJJJJ"]; // Every column has a block.
  const overhang = (tanked: number) => line(0, move(piece("S", 5, 1), { tanked }));
  const flat = (tanked: number) => line(2, move(piece("I", 5, 1, 2), { tanked }));
  const gaps = (mine: Line, best: Line, on = rows) =>
    facts(mine, best, on).flatMap((f) => (f.kind === "hole" ? [f.cells] : []));
  const [before] = gaps(overhang(0), flat(0));
  expect(before).toBe(1);
  expect(gaps(overhang(2), flat(0))).toEqual([before + 2]);
  expect(gaps(overhang(2), flat(2))).toEqual([before]);
  // Garbage alone is no gap that my piece left.
  expect(gaps({ ...flat(1), score: 0 }, flat(0))).toEqual([]);
  // With an open column nobody knows whether the new hole ends up under it.
  const open = rows.slice(1);
  expect(gaps(overhang(0), flat(0), open)).toEqual([1]);
  expect(gaps(overhang(1), flat(0), open)).toEqual([]);
  expect(gaps(overhang(0), flat(1), open)).toEqual([]);
});

it("does not call a clear small when it sends a lot", () => {
  const single = (attack: number) =>
    line(0, move(piece("O", 8, 0), { lines: 1, attack }));
  const best = line(1, move(piece("O", 0, 1)), move(FLAT_I, { lines: 4, attack: 10 }));
  expect(kinds(single(2), best, ["JJJJJJJJ.."])).toContain("smallClear");
  expect(kinds(single(9), best, ["JJJJJJJJ.."])).not.toContain("smallClear");
});

it("reports a small clear that is not a spin", () => {
  const rows = ["JJJJJJJJ.."];
  const single = move(piece("O", 8, 0), { lines: 1 });
  const wait = move(piece("O", 0, 1));
  const quad = move(FLAT_I, { lines: 4, attack: 4 });
  const best = line(1, wait, quad);
  const cleared = { kind: "smallClear", lines: 1, attack: 0, at: 1 };
  expect(facts(line(0, single), best, rows)).toContainEqual(cleared);
  const spun = line(0, { ...single, spin: "mini" });
  expect(kinds(spun, best, rows)).not.toContain("smallClear");
  expect(kinds(line(0, single), line(1, single), rows)).toEqual([]);
  // The clear to wait for has to come, and mine has to lack one as good by then.
  const never = [line(1, wait), line(1, wait, { ...single, attack: 1 })];
  for (const plan of never) expect(kinds(line(0, single), plan, rows)).toEqual([]);
  expect(kinds(line(0, single, quad), best, rows)).toEqual([]);
  expect(kinds(line(0, single, wait, quad), best, rows)).toEqual(["smallClear"]);
  // One line more is no reason to wait for it.
  const [five, six] = [5, 6].map((attack) => ({ ...quad, attack }));
  expect(kinds(line(0, single, five), line(1, wait, wait, six), rows)).toEqual([]);
  expect(kinds(line(0, single, quad), line(1, wait, wait, six), rows)).toEqual(["smallClear"]);
  // A bigger clear right now is one too.
  const now = line(1, move(FLAT_I, { lines: 3, attack: 2 }));
  expect(facts(line(0, single), now, rows)).toEqual([{ ...cleared, at: 0 }]);
});

it("calls no attack missed that my plan makes up for", () => {
  const mine = (attack: number) =>
    line(0, move(FLAT_I), move(FLAT_I), move(FLAT_I), move(FLAT_I, { attack, lines: 4 }));
  const best = line(3, move(FLAT_I), move(FLAT_I, { attack: 4, lines: 4 }));
  // Two lines or less could come from timing alone.
  expect([1, 2, 4, 5].map((attack) => kinds(mine(attack), best)))
    .toEqual([["payoff"], [], [], []]);
});

it("knows when my plan only puts an attack off", () => {
  // A real match-survive position: my J releases the same Surge two pieces later,
  // so it missed nothing.
  const seen = view([".J........", ".J.I......", "JJZI......", "IZZI.SSZZ.", "IZ.ISSOOZZ",
    "ILLL..OO.I", "OOSS....JI", ...Array<string>(3).fill("XX.XXXXXXX"), ...Array<string>(6).fill("XXXXXXX.XX")],
  { current: "J", hold: "O", queue: ["L", "I", "T", "Z", "O"], b2b: 6, lockedAt: 600, openerPhase: 0 });
  const v = judge(seen, put(piece("J", 7, 13)), 600)!;
  expect([v.facts, v.missed]).toEqual([[], 0]);
});

it("reports extra holes", () => {
  const mine = line(0, move(piece("S", 1, 0)));
  const extra = { kind: "hole", cells: 1 };
  expect(facts(mine, line(2, move(FLAT_I)))).toEqual([extra]);
  expect(kinds(mine, line(1, move(FLAT_I)))).toEqual([]);
});

it("blames my move only for gaps that the better plan spares me", () => {
  const S = (y: number) => move(piece("S", 1, y));
  const mine = line(0, S(0), move(piece("I", 5, 0, 2)));
  // The S comes next in the better plan, and buries just as much there.
  expect(kinds(mine, line(2, move(FLAT_I), S(1)))).toEqual([]);
  expect(kinds(mine, line(2, move(FLAT_I), move(piece("I", 5, 0, 2))))).toEqual(["hole"]);
  // Nor may that plan bury more than mine later on.
  const O = (y: number) => move(piece("O", 8, y));
  const Z = move(piece("Z", 5, 1));
  const plan = [move(FLAT_I), O(0)];
  expect(kinds(line(0, S(0), O(0), O(2)), line(2, ...plan, O(2)))).toEqual(["hole"]);
  expect(kinds(line(0, S(0), O(0), O(2)), line(2, ...plan, Z))).toEqual([]);
});

it.each([
  ["comes back with the next piece", [".........J", ".....J..JJ", ".....JJJJ.", "J....JJJJJ", "J.J..JJ.JJ", "JJJJ..JJJJ", "JJJ..JJ.JJ", ...Array<string>(5).fill("XXX.XXXXXX")],
    { current: "Z", hold: "S", queue: [..."OILIZ"], b2b: 1, pieces: 58, lockedAt: 41300 }, put(piece("Z", 7, 11, 1)), 700],
  ["rises with the garbage in both plans", [".........J", "JJ.......J", "JJJ..J...J", "JJ.JJJJ..J", "J.JJJ.J..J", "JJJJJJJ.JJ", "J.JJJJJJJJ", ...Array<string>(3).fill("X.XXXXXXXX")],
    { current: "Z", hold: "T", queue: [..."JIOIT"], combo: 0, pieces: 30, lockedAt: 21700, incoming: [{ lines: 1, readyAt: 21333 }] }, put(piece("T", 3, 8, 3), true), 700],
  ["is smaller than the ones the better plan buries next", ["J.........", "J........J", "JJ......JJ", "JJJJJ.JJJJ", "JJJJJJJ.JJ", "JJJJJJ..JJ", "JJJ.J..JJJ", ...Array<string>(4).fill("XXXXXXXXX.")],
    { current: "I", hold: "J", queue: [..."TJSLT"], b2b: 3, pieces: 0, incoming: [{ lines: 1, readyAt: 900 }] }, put(piece("I", 1, 9, 1)), 500],
] as [string, string[], Partial<PlayerView>, Placement, number][])(
  "calls no gap a mistake that %s", (_, rows, over, placement, ms) => {
    const v = judge(view(rows, over), placement, ms)!;
    expect(v.loss).toBeGreaterThan(1);
    expect(v.facts.map((f) => f.kind)).not.toContain("hole");
  });

it("reports two or more piece types left without a home", () => {
  const fits = (rows: string[]) => cleanFits(toFast(boardFromRows(rows)));
  expect(fits([])).toEqual(["I", "J", "L", "O", "T"]);
  expect(fits(["JJJ......."])).toEqual(TYPES);
  // Rows that clear take old gaps away, but the piece still covers a new one.
  expect(fits(["JJJJJJ.JJJ", "J.J..J.JJJ"])).toEqual(["I", "J", "L", "O", "T"]);
  const best = line(2, move(FLAT_I));
  const homeless = { kind: "noFit", types: ["S", "Z"] };
  expect(facts(line(0, move(LEFT_I)), best)).toEqual([homeless]);
  // Only the Z is left out: one empty column at the wall still takes the S.
  const rows = ["JJJJJ....."];
  const one = line(0, move(piece("I", 6, 0, 2)));
  expect(fits(["JJJJJJJJJ."])).toEqual(["I", "J", "L", "O", "S", "T"]);
  expect(kinds(one, line(2, move(piece("I", 8, 1, 1))), rows)).not.toContain("noFit");
});

it("looks for clean spots after the garbage has risen", () => {
  const rows = ["......J...", "J.....JJ.J", "JJ.J.JJJ.J", ...Array<string>(18).fill("XXXXXXXXX.")];
  const board = toFast(boardFromRows(rows));
  expect(cleanFits(board)).toContain("I");
  // Two more lines under the stack leave an I no room to enter.
  expect(cleanFits(board, 2)).toEqual(["J", "L", "S", "T", "Z"]);
  const input = view(rows, { current: "I", queue: ["J", "L", "O", "S", "T"],
    incoming: [{ lines: 2, readyAt: 0 }] });
  const stands = fastMoves(board, "I").find(({ piece: p }) =>
    p.rotation % 2 && cells(p).every(([x]) => x === 6))!;
  // Without the rise the I would be named too, as if it still had a spot.
  const v = judge(input, put(stands.piece), 500)!;
  const first = ({ score, moves }: Line) => line(score, moves[0]);
  expect(factsFor(toSearch(input, 500), first(v.mine), first(v.best)))
    .toEqual([{ kind: "noFit", types: ["J", "L"] }]);
});

it("names no homeless pieces while new garbage may give them a spot", () => {
  // One line rises under an open column. With its hole there a Z fits cleanly.
  const rows = [".........I", ".........I", "...SS....I", "..SSL..ZZI", "..LLL...ZZ"];
  const input = view(rows, { current: "O", hold: "J", queue: ["T", "T", "S", "O", "J"],
    openerPhase: 0, incoming: [{ lines: 1, readyAt: 0 }] });
  expect(judge(input, put(piece("O", 3, 3)), 500)!.facts).toEqual([]);
  const stands = (tanked: number) =>
    kinds(line(0, move(LEFT_I, { tanked })), line(2, move(FLAT_I, { tanked })));
  expect([stands(0), stands(1)]).toEqual([["noFit"], []]);
});

it("reports more attack only when nothing else explains the loss", () => {
  const mine = line(0, move(FLAT_I, { attack: 1, lines: 2, spin: "mini" }));
  const best = (attack: number, score = 3) =>
    line(score, move(FLAT_I, { attack: 2 }), move(FLAT_I, { attack }));
  const more = { kind: "moreAttack", attack: 4, mine: 1 };
  expect(facts(mine, best(2))).toEqual([more]);
  expect(kinds(mine, best(1))).toEqual([]);
  expect(kinds(mine, best(2, 2))).toEqual([]);
  expect(kinds(line(0, move(piece("S", 1, 0))), best(3))).toEqual(["hole"]);
  // New garbage could make my own last quad worth more, so there is no number.
  const quad = (y: number) => move(piece("I", 8, y, 1), { attack: 4, lines: 4 });
  const plenty = line(9, move(FLAT_I), move(FLAT_I), move(FLAT_I), move(FLAT_I), move(FLAT_I, { attack: 9 }));
  expect(kinds(line(0, move(FLAT_I), quad(1)), plenty)).toEqual(["moreAttack"]);
  expect(kinds(line(0, move(FLAT_I, { tanked: 1 }), quad(2)), plenty)).toEqual([]);
});

const SLOT = ["XXXX......", "XXX...XXXX", "XXXX.XXXXX"];

it("judges a placement and keeps the input unchanged", () => {
  const input = view(SLOT, { current: "T" });
  const before = structuredClone(input);
  const flat = put(piece("T", 7, 2));
  const verdict = judge(input, flat, 500)!;
  expect(verdict.index).toBe(3);
  expect(verdict.facts.map((f) => f.kind)).toContain("wastedT");
  expect(verdict.loss).toBeCloseTo(verdict.best.score - verdict.mine.score);
  expect(judge(input, flat, 500)).toEqual(verdict);
  expect(input).toEqual(before);
});

it("says whether the better landing lies under other blocks", () => {
  const dropped = judge(view(SLOT), put(piece("T", 7, 2)), 500)!;
  // The T-spin slot is under the overhang in column 4.
  expect([dropped.best.moves[0].spin, dropped.tucked]).toEqual(["full", true]);
  const open = judge(view(["JJJJJJJJJ."].concat(DIG, DIG, DIG), { current: "I" }),
    put(piece("I", 1, 4, 2)), 500)!;
  expect([open.best.moves[0].lines, open.tucked]).toEqual([4, false]);
});

it("gives the row when two landings would read the same", () => {
  const spots = (rows: string[], p: Piece, over = {}) =>
    spot(toFast(boardFromRows(rows)), move(p, over));
  // Two ledges, one above the other, both under blocks in columns 1 and 2.
  const ledges = ["JJ", "..", "..", "JJ", "..", ".."].map((r) => r.padEnd(10, "."));
  expect(spots(ledges, piece("O", 0, 3))).toEqual({ tucked: true, row: 4 });
  expect(spots(ledges, piece("O", 0, 0))).toEqual({ tucked: true, row: 1 });
  // On top there is only one landing, and one ledge alone needs no row.
  expect(spots(ledges, piece("O", 0, 6))).toEqual({ tucked: false, row: null });
  expect(spots(ledges.slice(3), piece("O", 0, 0))).toEqual({ tucked: true, row: null });
  // A spin that clears is only mistaken for another spin with the same clear.
  const slot = [spots(SLOT, piece("T", 4, 1, 2), { spin: "full", lines: 2 })];
  expect(slot).toEqual([{ tucked: true, row: null }]);
});

it("never tells a player to hold when the rules forbid it", () => {
  const rows = Array<string>(4).fill("JJJJJJJJJ.");
  const drop = put(piece("O", 0, 4));
  const see = (canHold: boolean) => judge(view(rows, { current: "O", canHold,
    queue: ["I", "L", "J", "T", "S"] }), drop, 500)!.best.moves;
  expect(see(true).some((m) => m.held)).toBe(true);
  expect(see(false).some((m) => m.held)).toBe(false);
});

it("gives null when the move cannot be scored or every line tops out", () => {
  const floating = put(piece("T", 4, 10));
  expect(judge(view([]), floating, 500)).toBeNull();
  // Four lines rise under a legal O, and no line of play survives that.
  const full = view(Array<string>(20).fill("XXXXXXXXX."), { current: "O",
    canHold: false, incoming: [{ lines: 4, readyAt: 0 }] });
  const drop = fastMoves(toFast(full.board), "O")[0];
  const scored = scoreMove(toSearch(full, 500), { ...drop, held: false });
  expect(scored!.score).toBeLessThan(-1e5);
  expect(judge(full, put(drop.piece), 500)).toBeNull();
});

const cellsOf = (p: Piece) =>
  cells(p).map(([x, y]) => y * 10 + x).sort((a, b) => a - b).join();

function fromMatch(i: number) {
  const m = match[i];
  const input = view(m.rows, {
    current: m.active as Tetromino, hold: m.hold as Tetromino | null,
    queue: [...m.next].slice(0, 5) as Tetromino[],
    b2b: m.b2b, combo: m.combo, pieces: i,
  });
  const type = m.piece as Tetromino;
  const found = fastMoves(toFast(input.board), type).find(
    (f) => f.spin === m.spin && cellsOf(f.piece) === m.cells.join(),
  )!;
  return { input, placement: put(found.piece, m.held, found.spin) };
}

it("blames nobody for a garbage hole a clear brought up", () => {
  // Placement 12: an I clears four garbage rows.
  const { input, placement } = fromMatch(12);
  const v = judge(input, placement, 500)!;
  expect(v.mine.moves[0].garbage).toBe(4);
  expect(v.facts.map((f) => f.kind)).not.toContain("buriedHole");
});

it("counts gaps after garbage rose under a real stack", () => {
  const { input, placement } = fromMatch(136);
  input.incoming = [{ lines: 1, readyAt: 0 }];
  const v = judge(input, placement, 500)!;
  const [my, their] = [v.mine.moves[0], v.best.moves[0]];
  expect([my.tanked, their.tanked]).toEqual([1, 0]);
  // Six in the stack, and the hole of the line that rose.
  expect(v.facts).toContainEqual({ kind: "hole", cells: 7 });
});

it("says which of two landings the player's was", () => {
  const { input } = fromMatch(10);
  const at = (y: number, spin: LineMove["spin"]) => judge(input,
    put({ type: "Z", x: 4, y, rotation: 2 }, true, spin), 500)!.yours;
  expect([at(10, "mini"), at(12, null)]).toEqual(
    [{ tucked: true, row: null }, { tucked: false, row: null }]);
});

it("calls no attack missed that my move reaches as well", () => {
  // The T first and then the O, or the O first: the same stack and T-spin double.
  const rows = [...Array<string>(6).fill(".........J"), "........JJ", "J......JJJ",
    "JJ..J.JJJJ", "JJJJJ.JJJJ"];
  const input = view(rows, { current: "O", hold: "T", queue: ["T", "L", "I", "T", "Z"], b2b: 0 });
  const v = judge(input, put(piece("O", 2, 1)), 500)!;
  expect(v.facts).toEqual([]);
  expect(v.loss).toBeLessThan(0.1);
});

const G = (n: number, row: string) => Array<string>(n).fill(row);
it.each([
  ["a quad on the same piece", ["........S.", "......OOSS", "S.....OOSS", "SS.....TSS", "IS.....TTS", "ITLL...TLL", "ITTL.ZJOOL", "IZZ.ZJJLLL", "IZZ.S.JLOO", ...G(9, "XXXXX.XXXX")],
    { current: "L", hold: "I", queue: [..."ITJZO"], pieces: 3 }, put(piece("L", 5, 12))],
  ["a Surge on the next piece", ["........SS", ".......SSL", ".......LLL", ".......OOI", ".T.....OOI", "TTT....OOI", "S..Z...OOI", "SSZZ...SLL", "JSZ....SSL"],
    { current: "J", hold: "Z", queue: [..."TOJZL"], b2b: 15 }, put(piece("Z", 8, 10, 2), true)],
  ["a Surge one piece later", [...G(4, ".........I"), ...G(2, ".......JOO"), "...S..JJLJ", "..SSS.LLLJ", "I.SSS.OOJJ", "IJ.S..OOSS", "IOOLS.ZZZI"],
    { current: "L", hold: "Z", queue: [..."ITZOL"], b2b: 7 }, put(piece("Z", 1, 4, 1), true)],
  ["the same quad two pieces later", G(6, "JJJJJJJJJ."),
    { current: "I", hold: "S", queue: [..."OITLZ"] }, put(piece("I", 2, 6, 2))],
] as [string, string[], Partial<PlayerView>, Placement][])(
  "calls no attack missed when my move still gets %s", (_, rows, over, placement) => {
    const v = judge(view(rows, { lockedAt: 20000, openerPhase: 0, ...over }), placement, 500)!;
    expect(v.loss).toBeGreaterThan(1);
    expect(v.facts.map((f) => f.kind)).not.toContain("payoff");
  });

it("calls no Surge missed while my plan keeps the chain for it", () => {
  const surge = { lines: 1, attack: 8, surge: 8 };
  const best = line(3, move(FLAT_I, surge), move(O));
  const plan = (...later: LineMove[]) =>
    kinds(line(0, move(FLAT_I), move(O), ...later), best, [], { b2b: 8 });
  // It is still loaded at the end, or comes out later on.
  expect(plan(move(FLAT_I, { b2b: 8 }))).toEqual([]);
  expect(plan(move(FLAT_I, { b2b: 9, lines: 4 }), move(FLAT_I, { ...surge, surge: 9 }))).toEqual([]);
  // This one lets it go for less.
  expect(plan(move(FLAT_I, { lines: 1, attack: 2, surge: 2 }))).toEqual(["payoff"]);
});

it("blames nothing that the better plan does as well on its way", () => {
  const tsd = move(T, { spin: "full", lines: 2, attack: 4 });
  const quad = move(FLAT_I, { lines: 4, attack: 4 });
  const single = move(piece("O", 8, 0), { lines: 1 });
  const wait = move(piece("O", 0, 1));
  // It lays down a T without a spin too, or takes a small clear too.
  expect(kinds(line(0, move(T)), line(1, wait, wait, tsd))).toEqual(["wastedT"]);
  expect(kinds(line(0, move(T)), line(1, wait, move(T), tsd))).toEqual([]);
  expect(kinds(line(0, single), line(1, wait, wait, quad))).toEqual(["smallClear"]);
  expect(kinds(line(0, single), line(1, wait, single, quad))).toEqual([]);
  // The same garbage rises one piece later. After mine nobody knows what an I does.
  const mine = line(0, move(O, { tanked: 3 }), move(piece("I", 8, 4, 1)));
  const clears = (tanked: number) => line(1, move(FLAT_I, { lines: 2 }), move(O, { tanked }));
  expect(kinds(mine, clears(3))).toEqual([]);
  expect(kinds(mine, clears(1))).toEqual(["tanked"]);
});

it("does not overstate a loss it gives no reason for", () => {
  for (const i of [30, 177, 178, 230]) {
    const { input, placement } = fromMatch(i);
    const v = judge(input, placement, 500)!;
    const wide = scoreMove(toSearch(input, 500),
      { piece: placement.landing, held: placement.held, spin: placement.spin }, { width: 200 })!;
    expect(v.facts, `placement ${i}`).toEqual([]);
    expect(v.mine.score, `placement ${i}`).toBeCloseTo(wide.score, 9);
    expect(v.loss, `placement ${i}`).toBeLessThan(0.5);
  }
}, 30000);

it("knows which clear empties the board", () => {
  const input = view(["JJJJJJJJ..", "JJJJJJJJ.."], { current: "O" });
  const [mine, best] = [put(piece("O", 0, 2)), put(piece("O", 8, 0))].map(
    (at) => judge(input, at, 500)!.mine.moves[0].allClear);
  expect([mine, best]).toEqual([false, true]);
});

it("gives no reason that my own plan shares", () => {
  const kindsAt = (i: number) => {
    const { input, placement } = fromMatch(i);
    return judge(input, placement, 500)!.facts.map((f) => f.kind);
  };
  // The plan for these clears nothing bigger, or mine has a clear as good by then.
  // The one for 229 takes the same small clear with its second piece.
  for (const i of [28, 106, 31, 225, 229]) expect(kindsAt(i), `placement ${i}`).not.toContain("smallClear");
  // The plan for these ends the chain with a small clear as well.
  for (const i of [79, 249]) expect(kindsAt(i), `placement ${i}`).not.toContain("brokeB2b");
}, 30000);

const feature = (board: FastBoard, name: keyof typeof BOARD_FEATURES) =>
  boardFeatures(board, 0, null, -1)[Object.keys(BOARD_FEATURES).indexOf(name)];

const total = (moves: LineMove[]) => moves.reduce((a, m) => a + m.attack, 0);
const small = (m: LineMove) => !m.spin && (m.lines === 1 || m.lines === 2);
const broke = (m: LineMove) => m.lines > 0 && m.b2b < 0;
const waste = (m: LineMove) => m.piece.type === "T" && !(m.spin && m.lines);
/** The plan's clear at `at` alone sends clearly more than all of mine by then. */
const alone = ({ mine, best }: Verdict, at: number) =>
  best.moves[at].attack >= total(mine.moves.slice(0, at + 1)) + 2;

/** Each fact read back from the two lines, without the code under test. */
function holds(input: PlayerView, v: Verdict, f: Verdict["facts"][number]) {
  const [my, their] = [v.mine.moves[0], v.best.moves[0]];
  const [mine, best] = [my, their].map(
    (m) => lockFast(toFast(input.board), m.piece).board,
  );
  const gained = total(v.best.moves) - total(v.mine.moves);
  // Fewer after the first two pieces of the better plan, and never more later.
  const spared = (count: (board: FastBoard) => number) => {
    const [a, b] = [v.mine.moves, v.best.moves].map((moves) => {
      let board = toFast(input.board);
      return moves.map((m) => count((board = lockFast(board, m.piece).board)));
    });
    return b.every((n, i) => (i < 2 ? n < a[i] : i >= a.length || n <= a[i]));
  };
  switch (f.kind) {
    case "topOut":
      return v.mine.score < -1e5 && v.best.score > -1e5 && f.alive >= f.pieces;
    case "payoff":
      return f.at <= 3 && v.best.moves[f.at].attack >= 4 &&
        f.mine === total(v.mine.moves.slice(0, f.at + 2)) && f.attack - f.mine >= 3;
    case "tanked":
      return my.tanked === f.lines && their.tanked === 0;
    case "brokeB2b":
      if (!broke(my) || broke(their)) return false;
      if (f.at === null) return v.best.moves.every((m) => !m.lines);
      if (v.best.moves.slice(0, f.at).some((m) => m.lines)) return false;
      return !broke(v.best.moves[f.at]) || (v.best.moves[f.at].surge > 0 && alone(v, f.at));
    case "wastedT":
      return !!waste(my) && !waste(their) && !!v.best.moves[f.at].spin && alone(v, f.at);
    case "smallClear":
      return small(my) && !small(their) && alone(v, f.at);
    case "buriedHole":
      if (my.garbage || feature(mine, "overHole") !== f.rows + 1) return false;
      if (Math.max(0, feature(toFast(input.board), "overHole") - 1) !== f.before) return false;
      if (f.cleared) return their.garbage === f.cleared;
      return f.best < f.rows && Math.max(0, feature(best, "overHole") - 1) === f.best;
    case "hole":
      return spared((board) => feature(board, "holes")) &&
        feature(mine, "holes") - feature(best, "holes") === f.cells;
    case "noFit": {
      const [left, open] = [cleanFits(mine), cleanFits(best)];
      const lost = open.filter((t) => !left.includes(t));
      return spared((board) => 7 - cleanFits(board).length) &&
        open.length - left.length >= 2 && f.types.join() === lost.join();
    }
    case "moreAttack":
      return v.facts.length === 1 && gained >= 3;
  }
}

// In two halves, so each stays inside its timeout on a busy machine.
it.each([0, 136])("holds up on a real match from placement %i", (from) => {
  let found = 0;
  for (let i = from; i < Math.min(from + 140, match.length); i += 10) {
    const { input, placement } = fromMatch(i);
    const v = judge(input, placement, 500)!;
    expect(v.loss, `placement ${i}`).toBeGreaterThanOrEqual(0);
    for (const fact of v.facts) {
      expect(holds(input, v, fact), `${fact.kind} at ${i}`).toBe(true);
      expect(v.loss).toBeGreaterThan(0.5);
    }
    found += v.facts.length;
    const best = v.best.moves[0];
    const again = judge(input, put(best.piece, best.held, best.spin), 500)!;
    expect([again.loss, again.facts], `placement ${i}`).toEqual([0, []]);
  }
  expect(found).toBeGreaterThan(0);
}, 30000);
