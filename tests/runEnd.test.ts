// The coach only counts on pieces the run still has room for.
import { expect, it } from "vitest";
import { TYPES } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import type { DrillDef } from "../src/core/drill";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { Game } from "../src/core/game";
import type { Placement } from "../src/core/game";
import { FLAT_RAMP } from "../src/core/incoming";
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
  expect(lines.seen[0].view.ends).toEqual({ lines: 2 });
  const dig = watch("match-dig");
  dig.drop();
  expect(dig.seen[0].view.ends).toEqual({ garbage: true });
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
  expect(kinds(judged())[0]).toBe("payoff");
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
  const get = (over: Partial<PlayerView>) => facts(none, first(well, 2), rows, over)[0];
  expect(get({})).toBe("payoff");
  expect(get({ ends: { lines: 2 } })).not.toBe("payoff");
  expect(get({ ends: { lines: 3 } })).toBe("payoff");
  expect(get({ ends: { garbage: true } })).not.toBe("payoff");
  // Rows a dig drill still pushes in, and garbage on its way, keep it going.
  const rises = line(3, move(well, { lines: 2, tanked: 1 }), big);
  expect(facts(none, rises, rows, { ends: { garbage: true } })[0]).toBe("payoff");
  // Clearing the cover opens the last buried cell, or only the one above another.
  const opens = (y: number) => line(3, move(piece("I", -1, y, 1), { lines: 1 }), big);
  const buried = [".JJJJJJJJJ", "J.JJJJJJJJ"];
  const clean = { ends: { clean: true } } as const;
  expect(facts(none, opens(2), buried, {})[0]).toBe("payoff");
  expect(facts(none, opens(2), buried, clean)[0]).not.toBe("payoff");
  expect(facts(none, opens(3), [...buried, ".JJJJJJJJJ"], clean)[0]).toBe("payoff");
});

it("does not blame the move that finishes the run", () => {
  // One line for no attack, which also ends a chain.
  const single = (ends?: PlayerView["ends"]) =>
    judge(view(["JJJJJJJ..."], { current: "J", hold: "O", b2b: 1, ends }),
      put(piece("J", 8, 0)), 500)!;
  const kinds = (v: ReturnType<typeof single>) => v.facts.map((f) => f.kind);
  expect(kinds(single())).toContain("smallClear");
  expect(kinds(single({ lines: 2 }))).toContain("smallClear");
  expect(single({ lines: 1 })).toMatchObject({ loss: 0, facts: [] });
});

it("does not ask to save something for after the run", () => {
  const T = piece("T", 4, 0);
  const wastes = [line(0, move(T)), line(1, move(FLAT))] as const;
  const rows: string[] = [];
  expect(facts(...wastes, rows, {})).toEqual(["wastedT"]);
  expect(facts(...wastes, rows, { ends: { pieces: 1 } })).toEqual([]);
  const breaks = [line(0, move(FLAT, { lines: 3 })), line(1, move(FLAT))] as const;
  expect(facts(...breaks, rows, { b2b: 2 })).toEqual(["brokeB2b"]);
  expect(facts(...breaks, rows, { b2b: 2, ends: { pieces: 1 } })).toEqual([]);
  const small = [line(0, move(FLAT, { lines: 1 })), line(1, move(FLAT))] as const;
  expect(facts(...small, rows, {})).toEqual(["smallClear"]);
  expect(facts(...small, rows, { ends: { pieces: 1 } })).toEqual([]);
  // With pieces to come after the plan, they still count.
  expect(facts(...wastes, rows, { ends: { pieces: 2 } })).toEqual(["wastedT"]);
});

it("shows a best move for the pieces the run still has", () => {
  const { session } = watch("match-spike");
  session.game.tick(0);
  expect(session.game.view()!.ends).toEqual({ pieces: 7 });
  // One by one the views of real turns, as if each were the last piece.
  let changed = 0;
  for (let seed = 0; seed < 12; seed++) {
    const view = watch("match-spike", undefined, seed).session.game.view()!;
    const last = bestFrom({ ...view, ends: { pieces: 1 } }, 500)!.move;
    const alone = searchLines(toSearch(view, 500), { depth: 1 }).lines[0].moves[0];
    expect(last).toEqual(alone);
    if (JSON.stringify(bestFrom(view, 500)!.move) !== JSON.stringify(last)) changed++;
  }
  expect(changed).toBeGreaterThan(0);
});
