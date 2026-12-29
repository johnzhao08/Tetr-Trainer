import { describe, expect, it } from "vitest";
import { cells, lock } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import { donationOf } from "../src/core/donation";
import { MATCH_PUZZLES } from "../src/core/matchPuzzles";
import type { MatchKind, MatchPuzzle } from "../src/core/matchPuzzles";
import { proMoves } from "../src/core/matchStarts";
import type { ProMove } from "../src/core/matchStarts";
import { boardFromRows, validatePosition } from "../src/core/position";
import {
  emptyProgress, exportProgress, importProgress, MAX_SPIN, MAX_TOTAL, recordSession,
} from "../src/core/progress";
import type { Progress, SessionRecord } from "../src/core/progress";
import { PuzzleSession } from "../src/core/puzzle";
import type { PuzzleDef } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { findPlacements, findSpins, pathToInputs } from "../src/core/spins";
import {
  loadSeen, markSeen, MAX_SEEN, nextPuzzle, RUSH_MS, RushRun, saveSeen, SEEN_KEY, spinRecord,
  tierOf, TIERS, tierStatus,
} from "../src/core/spinVision";

const start = (p: PuzzleDef) => new PuzzleSession(p, 1, defaultSettings());
const first = (kind: MatchKind, pieces = 2) =>
  MATCH_PUZZLES.find((p) => p.kind === kind && p.pieces === pieces)!;
const tier = (id: string) => TIERS.find((t) => t.id === id)!;
function solve(p: MatchPuzzle, s = start(p)) {
  for (const m of p.moves) {
    if (s.status !== "playing" || !s.game.placeAt(m.piece, m.held, m.spin)) return s;
    s.tick(0);
  }
  return s;
}
const donation = (p: MatchPuzzle) =>
  donationOf(boardFromRows(p.position.rows), p.moves.map((m) => m.piece))!;
function drop(s: PuzzleSession, n = 1) {
  for (let i = 0; i < n; i++) {
    s.keyDown("hardDrop");
    s.keyUp("hardDrop");
  }
}

describe("match puzzles", () => {
  it("has 614 valid, unsolved puzzles with unique ids", () => {
    expect(MATCH_PUZZLES).toHaveLength(614);
    expect(new Set(MATCH_PUZZLES.map((p) => p.id)).size).toBe(614);
    for (const p of MATCH_PUZZLES) {
      expect(validatePosition(p.position), p.id).toEqual([]);
      expect(p.pieceLimit).toBe(p.pieces);
      const s = start(p);
      expect([p.id, s.status, s.progress.solved]).toEqual([p.id, "playing", false]);
    }
  });
  it("asks about each real moment only once, even under different goals", () => {
    const starts = MATCH_PUZZLES.map(({ position: { rows, queue, hold } }) => JSON.stringify([rows, queue, hold]));
    expect(starts.filter((s, i) => starts.indexOf(s) !== i)).toEqual([]);
  });

  it("is solved by the pro's moves in exactly the piece count", () => {
    const wrong = MATCH_PUZZLES.filter((p) => {
      const s = solve(p);
      return s.status !== "solved" || s.game.state.pieces !== p.pieces;
    }).map((p) => p.id);
    expect(wrong).toEqual([]);
  });
  it("shows only puzzles that work with instant soft drop, where that was asked for", () => {
    const at = (piece: Piece) => JSON.stringify(cells(piece).sort());
    const instantSoftDrop = true;
    const stuck = MATCH_PUZZLES.filter((p) => ["donation", "single", "mini", "twoDoubles"].includes(p.kind)).filter((p) => {
      let board = boardFromRows(p.position.rows);
      return p.moves.some(({ piece, spin }) => {
        const find = spin ? findSpins : findPlacements;
        const way = find(board, piece.type, { instantSoftDrop }).find((m) => at(m.piece) === at(piece));
        const exact = !!way && pathToInputs(board, piece.type, way.path, { instantSoftDrop }).exact;
        board = lock(board, piece).board;
        return !exact;
      });
    });
    expect(stuck.map((p) => p.id)).toEqual([]);
  });
  it("fails wrong play at the piece limit", () => {
    for (const kind of ["tsd", "tst", "allSpin", "allClear", "donation"] as const) {
      const p = first(kind);
      const s = start(p);
      drop(s, p.pieces);
      expect([kind, s.status, s.game.state.pieces]).toEqual([kind, "failed", p.pieces]);
    }
  });
  it("ends a single or a mini at once when its only T is gone", () => {
    for (const kind of ["single", "mini"] as const) {
      const p = MATCH_PUZZLES.find((m) => m.kind === kind && m.pieces === 2 && m.position.queue[0] === "T")!;
      const s = start(p);
      drop(s);
      expect([kind, s.status, s.failReason]).toEqual([kind, "failed", "impossible"]);
    }
  });
  it("asks for a single only where the T can do no better in as few pieces", () => {
    for (const p of MATCH_PUZZLES.filter(({ kind }) => kind === "single" || kind === "mini")) {
      const last = p.moves.at(-1)!;
      expect([last.piece.type, last.spin], p.id).toEqual(["T", p.kind === "mini" ? "mini" : "full"]);
      let board = boardFromRows(p.position.rows);
      for (const { piece } of p.moves.slice(0, -1)) board = lock(board, piece).board;
      const spins = findSpins(board, "T");
      expect(spins.some((s) => s.spin === "full" && s.lines > (p.kind === "mini" ? 0 : 1)), p.id).toBe(false);
    }
  });
  it("solves a donation only when the column is open again", () => {
    // Hard Drop, Donation, diagram 14 ("J Donation 2"): the J covers the column, the I is the overhang.
    const rows = ["XXXXXX....", "XXXXXXX...", ...Array(5).fill("XXXXXXXX.X")];
    const def = (kind: "donation" | "tspin", more = 0): PuzzleDef => ({
      id: "a", title: "A", themes: [], prompt: "", explanation: "",
      position: { rows, queue: [..."JITOO"] as Tetromino[] }, goal: { kind, lines: 2 }, pieceLimit: 3 + more,
    });
    const run = (d: PuzzleDef, moves: ProMove[]) => {
      const s = start(d);
      for (const m of moves) {
        expect(s.game.placeAt(m.piece, m.held, m.spin)).toBe(true);
        s.tick(0);
      }
      return s;
    };
    const cover = proMoves({ moves: "J9,6,3 I4,6,0 T7,6,2f" });
    expect(run(def("donation"), cover).status).toBe("solved");
    expect(run(def("donation"), cover).progress.matched).toEqual([2]);
    // Nothing went over an open column: the same double, but no donation.
    const plain = def("donation");
    plain.position = { rows: [".........J", "XXXXXX...J", "XXXXXXX.JJ", ...rows.slice(2)], queue: [..."ITOOO"] as Tetromino[] };
    const missed = run({ ...plain, pieceLimit: 2 }, cover.slice(1));
    expect(missed.status).toBe("failed");
    expect(missed.explainResult()).toBe("T-spin Double, but it did not open a column that you had covered.");
    expect(run({ ...plain, goal: { kind: "tspin", lines: 2 }, pieceLimit: 2 }, cover.slice(1)).status).toBe("solved");
    // With no T left there is no use in going on.
    const early = start(def("donation", 1));
    for (let i = 0; i < 3; i++) drop(early);
    expect([early.status, early.failReason]).toEqual(["failed", "impossible"]);
  });
  it("takes a bigger donation than it asked for, not a smaller one", () => {
    const status = (made: number, asked: number) => {
      const p = MATCH_PUZZLES.find((m) => m.goal.kind === "donation" && m.goal.lines === made)!;
      return solve(p, start({ ...p, goal: { kind: "donation", lines: asked } })).status;
    };
    expect([status(2, 1), status(1, 2)]).toEqual(["solved", "failed"]);
  });
  it("judges the all clear goal", () => {
    const run = (rows: string[]) => {
      const def: PuzzleDef = {
        id: "a", title: "A", themes: [], prompt: "", explanation: "",
        position: { rows, queue: ["I"] as Tetromino[] }, goal: { kind: "allClear" }, pieceLimit: 1,
      };
      const s = start(def);
      expect(s.game.placeAt({ type: "I", x: 7, y: -1, rotation: 0 }, false, null)).toBe(true);
      s.tick(0);
      return s.status;
    };
    expect(run(["XXXXXX...."])).toBe("solved");
    // A line clears but a block is left.
    expect(run(["X.........", "XXXXXX...."])).toBe("failed");
    // Nothing clears at all.
    expect(run(["XXXXX....."])).toBe("failed");
  });
  it("keeps an all clear counted in a chain of goals", () => {
    const def: PuzzleDef = {
      id: "a", title: "A", themes: [], prompt: "", explanation: "",
      position: { rows: ["XXXXXX...."], queue: [..."IOOOOO"] as Tetromino[] },
      goal: { kind: "chain", steps: [{ kind: "allClear" }, { kind: "allClear" }] }, pieceLimit: 6,
    };
    const s = start(def);
    s.game.placeAt({ type: "I", x: 7, y: -1, rotation: 0 }, false, null);
    for (const x of [0, 2, 4, 6, 8]) {
      expect(s.progress.matched, `before column ${x}`).toEqual([0]);
      expect(s.game.placeAt({ type: "O", x, y: 0, rotation: 0 }, false, null)).toBe(true);
      s.tick(0);
    }
    expect([s.status, s.progress.matched]).toEqual(["solved", [0, 5]]);
  });
  it("words the title, hint and explanation of each kind", () => {
    const text = (kind: MatchKind) => {
      const { title, hint, explanation } = first(kind);
      return [title, hint, explanation];
    };
    expect(text("tsd")).toEqual([
      "T-spin double in 2 pieces",
      "Start with the O. Do not hold it.",
      "The pro played O in columns 6 to 7, then T in columns 2 to 4 for a T-spin double.",
    ]);
    expect(text("tst")).toEqual([
      "T-spin triple in 2 pieces",
      "Hold first, then start with the S.",
      "The pro played S in columns 1 to 3, then T in columns 3 to 4 for a T-spin triple.",
    ]);
    expect(text("allSpin")).toEqual([
      "L-spin single in 2 pieces",
      "Hold first, then start with the J.",
      "The pro played J in columns 8 to 10, then L in columns 6 to 8 for an L-spin single.",
    ]);
    expect(text("allClear")).toEqual([
      "All clear in 2 pieces",
      "Start with the O. Do not hold it.",
      "The pro played O in columns 1 to 2, then Z in columns 5 to 7 for an all clear.",
    ]);
    expect(first("single").prompt).toBe("Make a full T-spin single with 2 pieces.");
    expect(first("mini", 1).prompt).toBe("Clear a line with a T-spin mini, with 1 piece.");
    const p = first("donation");
    expect(p.title).toBe("Donation in 2 pieces");
    expect(p.prompt).toBe(
      "Cover the open column with your own piece, then open it again with a T-spin single. You have 2 pieces.",
    );
    expect(p.explanation).toBe(
      "The pro played Z in columns 5 to 7, then T in columns 3 to 5 for a T-spin single. " +
      "The Z covers column 7, and the T-spin clears all of the cover, so the column is open again. Only one first move works.",
    );
    const only = first("allClear", 1);
    expect(only.title).toBe("All clear now");
    expect(only.explanation).toBe(
      "The pro played J in columns 1 to 3 for an all clear. Only one first move works.",
    );
    expect(only.prompt).toBe("Make an all clear with 1 piece.");
    expect(first("tsd").prompt).toBe("Make a T-spin double with 2 pieces.");
    expect(first("tsd").credit).toBe(
      "From a real TETRA LEAGUE match, X+ rank, December 2026.",
    );
    for (const p of MATCH_PUZZLES) expect(p.guide).toEqual([p.moves[0].piece]);
  });
});

describe("tiers", () => {
  it("puts every puzzle in exactly one tier", () => {
    expect(TIERS.map((t) => t.id)).toEqual([
      "hand", "setup-1", "setup-2", "setup-3", "triple", "all-spin-1", "all-spin-2", "all-clear",
      "donate-flat", "donate-upright", "donate-jl", "donate-mixed", "single", "mini", "kicks", "two-doubles",
    ]);
    const all = TIERS.flatMap((t) => t.puzzles.map((p) => p.id));
    expect(all).toHaveLength(614);
    expect(new Set(all).size).toBe(614);
    const shape = (id: string) =>
      [...new Set(tier(id).puzzles.map((p) => `${p.kind} ${p.pieces}`))].sort();
    expect(shape("hand")).toEqual(["tsd 1"]);
    expect(shape("setup-3")).toEqual(["tsd 4"]);
    expect(shape("all-spin-1")).toEqual(["allSpin 1"]);
    expect(shape("all-spin-2")).toEqual(["allSpin 2", "allSpin 3", "allSpin 4"]);
    expect(shape("triple").every((s) => s.startsWith("tst"))).toBe(true);
    expect(tierOf(first("tsd")).id).toBe("setup-1");
  });
  it("sorts donations by the piece that covers, the long and rare ones last", () => {
    const first = (p: MatchPuzzle) => p.moves[donation(p).cover].piece;
    const covers = (id: string) => new Set(tier(id).puzzles.map((p) => first(p).type));
    expect(covers("donate-flat")).toEqual(new Set(["S", "Z"]));
    expect(covers("donate-upright")).toEqual(new Set(["S", "Z"]));
    expect(tier("donate-flat").puzzles.every((p) => first(p).rotation % 2 === 0)).toBe(true);
    expect(tier("donate-upright").puzzles.every((p) => first(p).rotation % 2 === 1)).toBe(true);
    expect(covers("donate-jl")).toEqual(new Set(["J", "L"]));
    for (const id of ["donate-flat", "donate-upright", "donate-jl"])
      expect(Math.max(...tier(id).puzzles.map((p) => p.pieces)), id).toBe(3);
    for (const p of tier("donate-mixed").puzzles)
      expect(p.pieces === 4 || !/[SZJL]/.test(first(p).type), p.id).toBe(true);
    for (const id of ["donate-flat", "donate-upright", "donate-jl", "donate-mixed"])
      expect(tier(id).puzzles.length, id).toBeGreaterThanOrEqual(20);
  });
  it("picks unseen puzzles by seed, then the longest unseen", () => {
    const t = tier("hand");
    expect(nextPuzzle(t, [], 7)).toBe(nextPuzzle(t, [], 7));
    expect(new Set([1, 2, 3, 4, 5, 6].map((s) => nextPuzzle(t, [], s).id)).size).toBeGreaterThan(1);
    const ids = t.puzzles.map((p) => p.id);
    const seen = ids.slice(1);
    expect(nextPuzzle(t, seen, 3).id).toBe(ids[0]);
    const all = [...ids].reverse();
    expect(nextPuzzle(t, all, 3).id).toBe(all[0]);
    expect(nextPuzzle(t, all, 9).id).toBe(all[0]);
  });
});

describe("seen store", () => {
  const storage = (raw: string | null = null) => {
    const map = new Map<string, string>(raw === null ? [] : [[SEEN_KEY, raw]]);
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
  };
  it("round-trips, moves a repeat to the end and caps the list", () => {
    const s = storage();
    expect(loadSeen(s)).toEqual([]);
    expect(MAX_SEEN).toBeGreaterThan(MATCH_PUZZLES.length);
    const [a, b] = MATCH_PUZZLES.map((p) => p.id);
    expect(saveSeen(s, [a, b])).toBe(true);
    expect(loadSeen(s)).toEqual([a, b]);
    expect(markSeen([a, b], a)).toEqual([b, a]);
    const many = Array.from({ length: MAX_SEEN + 50 }, (_, i) => `match-${String(i).padStart(8, "0")}`);
    saveSeen(s, many);
    expect(loadSeen(s)).toEqual(many.slice(-MAX_SEEN));
    expect(markSeen(loadSeen(s), "new")).toHaveLength(MAX_SEEN);
  });
  it("drops ids that no puzzle could have, however long", () => {
    const { id } = MATCH_PUZZLES[0];
    const raw = JSON.stringify({ version: 1, ids: ["x".repeat(5_000_000), id, "match-xyz"] });
    expect(loadSeen(storage(raw))).toEqual([id]);
  });
  it("gives an empty list for bad data", () => {
    for (const raw of ["nope", "null", '{"version":2,"ids":["a"]}', '{"version":1,"ids":[1]}', '{"version":1}'])
      expect(loadSeen(storage(raw))).toEqual([]);
    expect(loadSeen({ getItem: () => { throw new Error("blocked"); } })).toEqual([]);
    expect(saveSeen({ setItem: () => { throw new Error("full"); } }, ["a"])).toBe(false);
  });
});

describe("results and status", () => {
  const p = first("tsd");
  const record = (s: PuzzleSession, hinted = false) => spinRecord("setup-1", s, hinted, "x", 5);
  it("counts accuracy only for a clean first try", () => {
    const clean = record(solve(p));
    expect(clean.drillId).toBe("spin:setup-1");
    expect(clean.metrics).toMatchObject({ score: 1, accuracy: 1, pieces: 2 });
    expect(record(solve(p), true).metrics).toMatchObject({ score: 1, accuracy: 0 });
    const undone = start(p);
    drop(undone);
    undone.undo();
    expect(record(solve(p, undone)).metrics).toMatchObject({ score: 1, accuracy: 0 });
    const retried = start(p);
    retried.retry();
    expect(record(solve(p, retried)).metrics).toMatchObject({ score: 1, accuracy: 0 });
    const failed = start(p);
    drop(failed, 2);
    expect(record(failed).metrics).toMatchObject({ score: 0, accuracy: 0 });
  });
  it("passes at 8 of the last 10", () => {
    const add = (progress: Progress, marks: number[], from = 0) =>
      marks.reduce((acc, ok, i) => recordSession(acc, {
        id: `s${from + i}`, drillId: "spin:hand", endedAt: from + i, durationMs: 1, completed: !!ok,
        metrics: { score: ok, accuracy: ok, timeMs: (from + i + 1) * 1000, pieces: 1 },
      }), progress);
    const nine = add(emptyProgress(), [1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(tierStatus(nine, "hand")).toEqual({ tries: 9, solved: 9, passed: false, medianMs: 5000 });
    const ten = add(nine, [0], 9);
    expect(tierStatus(ten, "hand")).toMatchObject({ tries: 10, solved: 9, passed: true });
    // The oldest two drop out, two misses come in: 7 of 10.
    const twelve = add(ten, [0, 0], 10);
    expect(tierStatus(twelve, "hand")).toEqual({ tries: 10, solved: 7, passed: false, medianMs: 6000 });
    expect(tierStatus(add(emptyProgress(), [1, 1, 1, 1, 1, 1, 1, 1, 0, 0]), "hand").passed).toBe(true);
    expect(tierStatus(emptyProgress(), "hand")).toEqual({ tries: 0, solved: 0, passed: false, medianMs: null });
  });
});

describe("rush", () => {
  it("climbs the steps, three from each, without repeats", () => {
    const run = new RushRun(4, 0);
    const step = (p: MatchPuzzle) => `${p.kind} ${p.pieces}`;
    const early = run.queue.slice(0, 24).map(step);
    const want = [/^tsd 1$/, /^allSpin 1$/, /^tsd 2$/, /^tst 1$/, /^donation 2$/, /^allSpin 2$/, /^tsd 3$/, /^allClear/];
    want.forEach((re, i) => early.slice(i * 3, i * 3 + 3).forEach((s) => expect(s).toMatch(re)));
    expect(run.queue.slice(24).every((p) => p.pieces >= 3)).toBe(true);
    expect(run.queue.length).toBeGreaterThan(100);
    expect(new Set(run.queue.map((p) => p.id)).size).toBe(run.queue.length);
    const ids = (seed: number) => new RushRun(seed, 0).queue.map((p) => p.id);
    expect(ids(4)).toEqual(run.queue.map((p) => p.id));
    expect(ids(5)).not.toEqual(ids(4));
  });
  it("ends on time and stops the clock while paused", () => {
    const run = new RushRun(1, 1000);
    expect(run.remainingMs(61_000)).toBe(RUSH_MS - 60_000);
    run.pause(61_000);
    run.pause(70_000);
    expect(run.remainingMs(100_000)).toBe(120_000);
    run.resume(100_000);
    expect(run.over(219_999)).toBe(false);
    expect(run.over(220_000)).toBe(true);
    expect(run.current).toBeNull();
    expect(run.finish(true, 220_001)).toBe(false);
    expect(run.solved).toBe(0);
  });
  it("ends at the third miss and records the score", () => {
    const run = new RushRun(2, 0);
    const [a, b] = run.queue;
    expect(run.current).toBe(a);
    expect(run.finish(true, 1000)).toBe(true);
    expect(run.current).toBe(b);
    run.finish(false, 2000);
    run.finish(false, 3000);
    expect(run.over(3000)).toBe(false);
    expect(run.missesLeft).toBe(1);
    run.finish(false, 4000);
    expect(run.over(4000)).toBe(true);
    expect([run.solved, run.tried, run.missesLeft]).toEqual([1, 4, 0]);
    expect(run.missed.map((p) => p.id)).toEqual(run.queue.slice(1, 4).map((p) => p.id));
    expect(run.record("r", 9, 50_000)).toEqual({
      id: "r", drillId: "spin:rush", endedAt: 9, durationMs: 4000, completed: true,
      metrics: { score: 1, accuracy: 0.25, timeMs: 4000 },
    });
    expect(new RushRun(2, 0).record("e", 1, 0).metrics.accuracy).toBe(0);
  });
});

it("keeps spin results apart from the drill history cap", () => {
  const session = (drillId: string, i: number): SessionRecord => ({
    id: `${drillId}-${i}`, drillId, endedAt: i, durationMs: 1, completed: true, metrics: { score: 1 },
  });
  const drills = Array.from({ length: MAX_TOTAL }, (_, i) => session(`drill-${i % 15}`, i));
  const spins = Array.from({ length: MAX_SPIN + 5 }, (_, i) => session(`spin:t${i % 18}`, 1000 + i));
  const saved = importProgress(exportProgress({ version: 1, sessions: [...drills, ...spins] }))!;
  const count = (spin: boolean) =>
    saved.sessions.filter((s) => s.drillId.startsWith("spin:") === spin).length;
  // Every drill run that unlocks a gate is still there, and spins are bounded too.
  expect(count(false)).toBe(MAX_TOTAL);
  expect(count(true)).toBe(MAX_SPIN);
});

it("does not push out the replays that your own puzzles come from", () => {
  const replay = { seed: 1, moves: [["O", 4, 0, 0, 0]] } as SessionRecord["replay"];
  const run = { drillId: "clean-100", endedAt: 1, durationMs: 1, completed: true, metrics: {}, replay };
  let p = recordSession(emptyProgress(), { id: "run", ...run });
  for (let i = 0; i < 50; i++)
    p = recordSession(p, { id: `s${i}`, ...run, drillId: "spin:hand", replay: undefined });
  expect(p.sessions.find((s) => s.id === "run")?.replay).toEqual(replay);
});

it("says how a match puzzle ended in a full sentence", () => {
  const puzzle = first("tsd");
  expect(solve(puzzle).explainResult()).toBe("T-spin Double in 2 pieces.");
  const lost = start(puzzle);
  drop(lost, 2);
  expect(lost.explainResult()).toMatch(/^[A-Z].* before Full T-spin Double\.$/);
});
