// A moment saved from the coach's summary must be solved by the coach's own move.
import { describe, expect, it } from "vitest";
import type { Spin } from "../src/core/attack";
import { TYPES } from "../src/core/board";
import type { Piece, Rotation } from "../src/core/board";
import type { CoachEntry } from "../src/core/coachLog";
import type { Placement } from "../src/core/game";
import { puzzleFromMoment, saveCoachMoment } from "../src/core/coachMoment";
import { FACT_TIPS } from "../src/core/coachText";
import { createRun } from "../src/core/drillRun";
import { findDrill } from "../src/core/drillLookup";
import { toFast } from "../src/core/fastBoard";
import { fastMoves } from "../src/core/fastMoves";
import { addPuzzles, keepResult, loadPuzzles, MAX_HARVEST, practiceSets, PUZZLES_KEY } from "../src/core/harvest";
import { boardFromRows, conditions } from "../src/core/position";
import { goalLabel, PuzzleSession } from "../src/core/puzzle";
import type { PuzzleDef } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import type { LineMove } from "../src/core/search";
import { judge } from "../src/core/verdict";
import type { Fact } from "../src/core/verdict";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

/** The judged placements of a run of scripted, not very good, moves. */
function moments(id: string, seed: number, pieces: number): CoachEntry[] {
  const run = createRun(findDrill(id)!.drill, seed, defaultSettings());
  const press = (action: "hold" | "cw" | "left" | "right" | "hardDrop") => {
    run.session.keyDown(action);
    run.session.keyUp(action);
  };
  for (let n = 0; n < pieces && run.session.status === "playing"; n++) {
    const k = (n * 5 + seed) % 9;
    if (k === 0) press("hold");
    for (let i = 0; i < k % 4; i++) press("cw");
    for (let i = 0; i < k; i++) press(k % 2 ? "left" : "right");
    press("hardDrop");
  }
  for (const entry of run.coach.entries)
    entry.verdict = judge(entry.view, entry.placement, entry.msPerPiece);
  return run.coach.entries.filter((e) => e.verdict?.facts.length);
}

type Move = { piece: Piece; held: boolean; spin: Spin };
const put = ({ piece, held, spin }: Move) => ({ index: 0, landing: piece, held, spin }) as Placement;
/** Plays one move in the puzzle and tells how that ended. */
function after(def: PuzzleDef, move: Move) {
  const session = new PuzzleSession(def, 1, defaultSettings());
  expect(session.game.placeAt(move.piece, move.held, move.spin)).toBe(true);
  session.tick(0);
  return session;
}

describe("a saved coach moment", () => {
  const entries = [...moments("match-spike", 0, 7), ...moments("match-dig", 3, 4),
    ...moments("match-spike", 25, 7).slice(-2)];

  it("is solved by every move the coach calls best, and not by the player's", () => {
    expect(entries.length).toBeGreaterThan(3);
    let ties = 0;
    for (const [i, entry] of entries.entries()) {
      const store = memory();
      expect(saveCoachMoment(store, entry, `c-run-${i}`, "Drill")).toBe("saved");
      const [def] = loadPuzzles(store); // As it comes back from storage.
      const { best, good } = entry.verdict!;
      expect(good[0]).toEqual(best.moves[0]);
      ties += good.length - 1;
      for (const move of good) expect(after(def, move).status).toBe("solved");
      const { landing, held, spin } = entry.placement;
      const mine = after(def, { piece: landing, held, spin });
      expect(mine.status).toBe("failed");
      expect(mine.explainResult()).toBe("There is a better move here.");
    }
    expect(ties).toBeGreaterThan(0);
  });

  it("asks for a move without hold after a drill that forbids it", () => {
    const [entry] = moments("no-hold-40l", 0, 12);
    const store = memory();
    expect(saveCoachMoment(store, entry, "c-1", "Drill")).toBe("saved");
    const [def] = loadPuzzles(store);
    expect(def.allowHold).toBe(false);
    expect(def.prompt).not.toMatch(/hold/i);
    const { good } = entry.verdict!;
    expect(good.some(({ held }) => held)).toBe(false);
    for (const move of good) expect(after(def, move).status).toBe("solved");
  });

  it("accepts every move the coach scores as good, listed or not", () => {
    // Two pieces before the end of a spike drill many landings are worth the same.
    const entry = moments("match-spike", 25, 7).find((e) => e.view.ends?.pieces === 2)!;
    const store = memory();
    saveCoachMoment(store, entry, "c-1", "Drill");
    const [def] = loadPuzzles(store);
    const goal = def.goal as Extract<PuzzleDef["goal"], { kind: "place" }>;
    const { view, msPerPiece } = entry;
    const all = [view.current, view.hold ?? view.queue[0]].flatMap((type, i) =>
      fastMoves(toFast(view.board), type).map((m) => ({ ...m, held: i === 1 })));
    const solved = all.filter((m) => after(def, m).status === "solved");
    const equal = all.filter((m) =>
      (judge(view, put(m), msPerPiece)?.loss ?? 9) <= 0.5);
    expect(solved).toEqual(equal);
    expect(equal.length).toBeGreaterThan(goal.any.length);
    expect(equal.length).toBeLessThan(all.length);
    // Every step is ticked off as well.
    const { progress } = after(def, equal[equal.length - 1]);
    expect([progress.met, progress.steps.length]).toEqual([1, 1]);
    // Without what the coach saw, only the listed ones count.
    const { coach, ...listed } = goal;
    expect(coach).toBeDefined();
    const plain = all.filter((m) => after({ ...def, goal: listed }, m).status === "solved");
    expect(plain.length).toBeLessThan(equal.length);
  });

  it("accepts a move that would be good in a run, whatever plan a wider search found", () => {
    const entry = entries.find((e) => e.placement.index === 1)!;
    const def = puzzleFromMoment(entry, "c-1", "t")!;
    const L = (x: number, y: number): Move =>
      ({ piece: { type: "L", x, y, rotation: 1 }, held: true, spin: null });
    const loss = (move: Move) => judge(entry.view, put(move), entry.msPerPiece)!.loss;
    expect([L(8, 15), L(2, 14)].map(loss).every((n) => n < 0.5)).toBe(true);
    const { landing, held, spin } = entry.placement;
    const mistake = { piece: landing, held, spin };
    expect(loss(mistake)).toBeGreaterThan(0.5);
    expect([L(8, 15), L(2, 14), mistake].map((m) => after(def, m).status))
      .toEqual(["solved", "solved", "failed"]);
  });

  it("goes by the score of the drill, as the coach does", () => {
    // Two positions from a run of clean-100, which is scored on new gaps.
    const T: Move = { piece: { type: "T", x: 3, y: 6, rotation: 3 }, held: false, spin: null };
    const setup: Move = { ...T, piece: { type: "T", x: 3, y: 6, rotation: 0 } };
    const L: Move = { piece: { type: "L", x: 0, y: 11, rotation: 1 }, held: false, spin: null };
    const clean: Move = { ...L, piece: { type: "L", x: 4, y: 8, rotation: 1 } };
    const at = (rows: string[], over: Partial<CoachEntry["view"]>, mine: Move): PuzzleDef => {
      const view: CoachEntry["view"] = { ...entries[0].view, board: boardFromRows(rows), incoming: [],
        combo: -1, pieces: 42, lockedAt: 30_000, unseen: TYPES, ends: { pieces: 58, scores: "holes" }, ...over };
      const entry = { ...entries[0], view, placement: put(mine), msPerPiece: 700 };
      const verdict = judge(view, entry.placement, 700)!;
      expect(verdict.facts.map((f) => f.kind)).toContain("hole");
      const def = puzzleFromMoment({ ...entry, verdict }, "c", "Clean 100")!;
      expect(after(def, mine).status).toBe("failed");
      return def;
    };
    // The coach would rather have the T-spin, but it covers more than the mistake did.
    const first = at(["L.........", "L.........", "LL........", "OO........", "OO........", "LL........",
      "ILJ.......", "ILJ...Z...", "IJJ..ZZ..I", "IJJ.SZS..I", "IJZZSSSS.I", "IJTZZSTS.I"],
    { current: "T", hold: "T", queue: ["O", "Z", "I", "S", "J"], b2b: 0 }, T);
    expect(after(first, setup).status).toBe("failed");
    // Less than the coach's move in a match, but no plan as clean does better.
    const second = at(["L........I", "L........I", "LLJJ.....I", "OOJTTT...I", "OOJTTOO..I", "LLTTSOO..I",
      "ILJTSSZZ.I", "ILJ.ZSZZZI", "IJZZSSSS.I", "IJTZZSTS.I"],
    { current: "L", hold: "T", queue: ["S", "J", "Z", "I", "L"], b2b: -1 }, L);
    expect(after(second, clean).status).toBe("solved");
  });

  it("tells when the end of the run decided it", () => {
    const entry = entries[0];
    const prompt = (ends?: CoachEntry["view"]["ends"], ...kinds: ("finish" | "topOut")[]) => {
      const facts = [...kinds.map((kind) => ({ kind, at: 0, pieces: 1, alive: 1 })), ...entry.verdict!.facts];
      const seen = { ...entry, msPerPiece: 800, view: { ...entry.view, ends }, verdict: { ...entry.verdict!, facts } };
      return puzzleFromMoment(seen, "c", "Drill")!.prompt.split("You may hold it.")[1];
    };
    expect(prompt()).toBe("");
    expect(prompt({ pieces: 40 })).toBe("");
    expect(prompt({ pieces: 1 })).toBe(" The run ends with it.");
    expect(prompt({ pieces: 6 })).toBe(" The run ends after 6 pieces.");
    // The coach counts the pieces that still fit into the time.
    expect(prompt({ ms: 60_000 })).toBe("");
    expect(prompt({ ms: 3200 })).toBe(" At your speed, time runs out after 5 pieces.");
    expect(prompt({ ms: 700 })).toBe(" At your speed, time runs out after it.");
    expect(prompt({ ms: 3200, pieces: 2 })).toBe(" The run ends after 2 pieces.");
    expect(prompt({ garbage: true })).toBe(" Here you want the garbage gone in few pieces.");
    expect(prompt({ clean: true })).toBe(" Here you want every gap open in few pieces.");
    // The player has to know what the run is scored on, and which pieces count.
    expect(prompt({ pieces: 40, scores: "holes" })).toBe(" This run is scored on the gaps it adds.");
    expect(prompt({ pieces: 4, scores: "chain", longest: 3 }))
      .toBe(" This run is scored on its longest back-to-back chain. The run ends after 4 pieces.");
    expect(prompt({ pieces: 13, scores: "first", first: 6 })).toBe(" Only the attack of your next 6 pieces counts.");
    expect(prompt({ pieces: 8, scores: "first", first: 1 })).toBe(" Only the attack of this piece counts.");
    expect(prompt({ pieces: 40, scores: "other" })).toBe("");
    expect(prompt({ garbage: true }, "finish")).toBe(" The run ends once the garbage is gone.");
    expect(prompt({ clean: true, pieces: 3 }, "finish")).toBe(" The run ends once no gap is left.");
    expect(prompt({ lines: 1 }, "finish")).toBe(" The run ends after 1 more line.");
    expect(prompt({ lines: 2 }, "finish")).toBe(" The run ends after 2 more lines.");
    expect(prompt({ lines: 2 }, "topOut", "finish")).toBe(" The run ends after 2 more lines.");
  });

  it("hints at the move itself, not at a plan it does not follow", () => {
    const entry = entries[0];
    const hint = (fact: Fact, first: Partial<LineMove>, ...then: Partial<LineMove>[]) => {
      const { best } = entry.verdict!;
      const moves = [first, ...then].map((over) => ({ ...best.moves[0], spin: null, lines: 0, ...over }));
      const verdict = { ...entry.verdict!, facts: [fact], best: { ...best, moves } };
      return puzzleFromMoment({ ...entry, verdict }, "c", "Drill")!.hint;
    };
    const piece: Piece = { type: "T", x: 4, y: 1, rotation: 2 };
    const triple = { piece, spin: "full", lines: 3 } as const;
    const payoff = (n: number) => ({ kind: "payoff", at: n, attack: 6, mine: 0 }) as const;
    expect(hint(payoff(0), triple)).toBe("There is a T-spin triple on the board right now.");
    expect(hint(payoff(2), {}, {}, triple)).toBe("Get ready for a T-spin triple on your 3rd piece.");
    // A small clear on the way is worth naming: it is the answer.
    expect(hint(payoff(1), { lines: 1, piece: { ...piece, type: "J" } }, triple))
      .toBe("There is a single on the board right now.");
    const wasted = (kept: boolean) => hint({ kind: "wastedT", at: 1, kept }, {}, triple);
    expect(wasted(true)).toBe("Play another piece here and save the T for a spin.");
    // Then this T is not the one that spins.
    expect(wasted(false)).toBe("Get ready for a T-spin triple on your 2nd piece.");
    expect(hint({ kind: "brokeB2b", chain: 3, at: null }, {})).toBe("Leave the lines for now, so that the chain goes on.");
    expect(hint({ kind: "smallClear", lines: 1, attack: 0, at: 1 }, {}, triple)).toBe(FACT_TIPS.smallClear);
  });

  it("keeps two moments apart that only look alike", () => {
    const [first] = entries;
    // The same board and piece, but other pieces to come.
    const second = { ...first, view: { ...first.view, queue: [...first.view.queue].reverse() } };
    const store = memory();
    expect(saveCoachMoment(store, first, "c-1", "t")).toBe("saved");
    expect(saveCoachMoment(store, second, "c-2", "t")).toBe("saved");
    expect(loadPuzzles(store).map((p) => p.id)).toEqual(["c-2", "c-1"]);
    // The very same one again, from a later run, is still kept once.
    expect(saveCoachMoment(store, second, "c-3", "t")).toBe("saved");
    expect(loadPuzzles(store).map((p) => p.id)).toEqual(["c-3", "c-1"]);
  });

  it("lets a clear cancel what it cancelled in the run", () => {
    const entry = entries[0];
    // A quad with one block left over, so that it is no all clear.
    const board = boardFromRows(["J.........", ...Array<string>(4).fill("JJJJJJJJJ.")]);
    const incoming = [{ lines: 4, readyAt: 5000 }, { lines: 5, readyAt: 0 }];
    const move: Move = { piece: { type: "I", x: 8, y: 1, rotation: 1 }, held: false, spin: null };
    const cancelled = (pieces: number) => {
      const view = { ...entry.view, board, incoming, current: "I" as const,
        pieces, openerPhase: 14, b2b: -1, combo: -1 };
      const verdict = { ...entry.verdict!, good: [{ ...entry.verdict!.good[0], ...move }] };
      const def = puzzleFromMoment({ ...entry, view, verdict }, "c", "t")!;
      const { game } = after(def, move);
      return [game.state.stats.cancelled, game.state.incoming.map((g) => g.lines)];
    };
    // Oldest first, ready or not, and double in the opener phase.
    expect(cancelled(50)).toEqual([4, [5]]);
    expect(cancelled(13)).toEqual([8, [1]]);
    expect(cancelled(14)).toEqual([4, [5]]);
  });

  it("starts from what the player saw, with the garbage on its way", () => {
    const entry = entries[0];
    const view = { ...entry.view, lockedAt: 1000, incoming: [
      { lines: 3, readyAt: 900 }, { lines: 2, readyAt: 5000 }] };
    const def = puzzleFromMoment({ ...entry, view }, "c-1", "Survive a spike")!;
    const { state } = new PuzzleSession(def, 1, defaultSettings()).game;
    expect(state.board.map((row) => row.map(Boolean))).toEqual(
      view.board.map((row) => row.map(Boolean)));
    expect(state.active!.type).toBe(view.current);
    expect(state.queue.slice(0, 5)).toEqual(view.queue);
    expect([state.hold, state.b2b, state.combo]).toEqual([view.hold, view.b2b, view.combo]);
    expect(state.incoming.map((g) => [g.lines, g.readyAt])).toEqual([[3, 0], [2, Infinity]]);
    expect(conditions({ ...def.position, b2b: 4, combo: 0 })).toEqual([
      "Back-to-back chain: 4",
      "Combo: 0, so a clear now makes it 1",
      "3 garbage lines ready to rise unless this piece clears a line",
      "2 more garbage lines on the way",
    ]);
    expect(conditions({ rows: [], queue: ["T"], combo: 2, incoming: [{ later: 1 }] }))
      .toEqual(["Combo: 2", "1 garbage line on the way"]);
    expect(conditions({ rows: [], queue: ["T"] })).toEqual([]);
    // The first quad or spin after another one already sends a line more.
    expect(conditions({ rows: [], queue: ["T"], b2b: 0 })).toEqual(
      ["Back-to-back chain: 0, so a quad or spin now makes it 1"]);
    // Two things that change what the best move is.
    const opener = { rows: [], queue: ["T" as const], opener: true as const };
    expect(conditions(opener)).toEqual([]);
    expect(conditions({ ...opener, incoming: [6, 6, { later: 8 }] })).toEqual([
      "12 garbage lines ready, 8 of them rise unless this piece clears a line",
      "8 more garbage lines on the way",
      "Opener phase: attack cancels double when more garbage than that is waiting",
    ]);
    // The game takes garbage as ready a hair early, since times are sums.
    const hair = { ...view, incoming: [{ lines: 4, readyAt: 1000 + 5e-7 }] };
    expect(puzzleFromMoment({ ...entry, view: hair }, "c-1", "t")!.position.incoming).toEqual([4]);
    // Late in a match every attack is multiplied, and the puzzle does the same.
    const ramp = { garbageMultiplier: 1, garbageIncrease: 0.008, garbageMarginMs: 180_000 };
    const well = { ...view, ramp, lockedAt: 230_000, b2b: -1, combo: -1, current: "I" as const,
      board: boardFromRows(["J.........", ...Array<string>(4).fill("JJJJJJJJJ.")]) };
    const late = puzzleFromMoment({ ...entry, view: well }, "c-1", "t")!;
    expect(conditions(late.position)).toContain("Late in the match: attack counts 1.4 times");
    const quad: Move = { piece: { type: "I", x: 8, y: 1, rotation: 1 }, held: false, spin: null };
    expect(after(late, quad).game.state.stats.cancelled).toBe(5); // 1.4 times 4, rounded down.
    expect(def.position).not.toHaveProperty("multiplier");
    expect(def.explanation).toContain("Survive a spike");
    expect(def.noMirror).toBe(true);
    expect(goalLabel(def.goal)).toBe("The coach's move, or one just as good");
  });

  it("asks for the same spin only when the move clears lines", () => {
    const def = puzzleFromMoment(entries[0], "c-1", "t")!;
    const goal = def.goal as Extract<PuzzleDef["goal"], { kind: "place" }>;
    // Under the X the T lands with or without a spin: for a single when it
    // stands, for nothing when it lies.
    const rows = ["X.........", "..........", "X.XXXXXXXX"];
    const lands = (rotation: Rotation, wanted: Spin, spin: Spin) => {
      const piece: Piece = { type: "T", x: 1, y: 1, rotation };
      const slot: PuzzleDef = { ...def, position: { rows, queue: ["T", ...TYPES] },
        goal: { ...goal, any: [{ piece, spin: wanted }] } };
      return after(slot, { piece, held: false, spin }).status;
    };
    expect([lands(1, "mini", "mini"), lands(1, null, null)]).toEqual(["solved", "solved"]);
    expect([lands(1, "mini", null), lands(1, null, "mini")]).toEqual(["failed", "failed"]);
    expect([lands(0, "mini", null), lands(0, null, "mini")]).toEqual(["solved", "solved"]);
  });

  it("has nothing to save without a fact", () => {
    const [entry] = entries;
    const clean = { ...entry, verdict: { ...entry.verdict!, facts: [] } };
    for (const e of [clean, { ...entry, verdict: null }, { ...entry, verdict: undefined }])
      expect(saveCoachMoment(memory(), e, "c-1", "t")).toBe("none");
    const full = { getItem: () => null, setItem: () => { throw new Error("full"); } };
    expect(saveCoachMoment(full, entry, "c-1", "t")).toBe("failed");
  });

  it("stays when later runs add their own mistakes", () => {
    const store = memory();
    saveCoachMoment(store, entries[0], "c-1", "t");
    const def = loadPuzzles(store)[0];
    const auto = Array.from({ length: 60 }, (_, i): PuzzleDef => ({ ...def, id: `h-${i}`,
      goal: { kind: "band", atLeast: "good" }, position: { rows: [], queue: ["T"] }, themes: [`${i}`] }));
    addPuzzles(store, auto);
    saveCoachMoment(store, entries[1], "c-2", "t");
    const kept = loadPuzzles(store);
    expect(kept.map((p) => p.id).filter((id) => id.startsWith("c"))).toEqual(["c-2", "c-1"]);
    expect(kept).toHaveLength(52);
    // Each kind has a set of its own, with solved moments last.
    const sets = () => {
      const { saved, mistakes } = practiceSets(loadPuzzles(store));
      return [saved.map((p) => p.id), mistakes.length, mistakes[0].id];
    };
    expect(sets()).toEqual([["c-2", "c-1"], 10, "h-0"]);
    const finish = (at: number, { piece, held, spin }: Move) => {
      const session = after(kept[at], { piece, held, spin });
      keepResult(store, session.def, session.status);
    };
    const { landing, held, spin } = entries[1].placement;
    finish(0, { piece: landing, held, spin });
    expect(sets()).toEqual([["c-2", "c-1"], 10, "h-0"]);
    finish(0, entries[1].verdict!.good[0]);
    expect(sets()).toEqual([["c-1", "c-2"], 10, "h-0"]);
    // It stays solved after a later failure.
    finish(0, { piece: landing, held, spin });
    expect(sets()).toEqual([["c-1", "c-2"], 10, "h-0"]);
  });

  it("keeps the solved mark of a saved moment only", () => {
    const store = memory();
    saveCoachMoment(store, entries[0], "c-0", "t");
    const [def] = loadPuzzles(store);
    // Mistakes from two runs that look alike: the gaps below the surface may differ.
    const auto = (id: string, row: string): PuzzleDef => ({ ...def, id, themes: ["x"],
      goal: { kind: "band", atLeast: "good" }, position: { rows: ["JJJ.......", row], queue: ["T"] } });
    addPuzzles(store, [auto("h-0", "JJ........")]);
    for (const p of loadPuzzles(store)) keepResult(store, p, "solved");
    saveCoachMoment(store, entries[0], "c-1", "t");
    addPuzzles(store, [auto("h-1", ".JJ.......")]);
    expect(loadPuzzles(store).map((p) => [p.id, p.solved])).toEqual([["h-1", undefined], ["c-1", true]]);
  });

  it("lets a solved moment go before one that is still open", () => {
    const store = memory();
    saveCoachMoment(store, entries[0], "c-0", "t");
    const [def] = loadPuzzles(store);
    const add = (i: number) => {
      const next = { ...def, id: `c-${i}`, position: { ...def.position, combo: i } };
      addPuzzles(store, [next]);
      return next;
    };
    for (let i = 1; i < MAX_HARVEST; i++) keepResult(store, add(i), "solved");
    add(MAX_HARVEST);
    const kept = loadPuzzles(store);
    expect(kept).toHaveLength(MAX_HARVEST);
    expect(kept.filter((p) => !p.solved).map((p) => p.id)).toEqual([`c-${MAX_HARVEST}`, "c-0"]);
    expect(kept.at(-2)!.id).toBe("c-2");
  });

  it("reaches every saved moment, however many are solved", () => {
    const store = memory();
    saveCoachMoment(store, entries[0], "c-0", "t");
    const [def] = loadPuzzles(store);
    addPuzzles(store, Array.from({ length: 25 }, (_, i) => ({ ...def, id: `c-${i + 1}`,
      position: { ...def.position, combo: i + 1 } })));
    const seen = new Set<string>();
    for (let round = 0; round < 3; round++)
      for (const p of practiceSets(loadPuzzles(store)).saved) {
        seen.add(p.id);
        keepResult(store, p, "solved");
      }
    expect(seen.size).toBe(26);
  });

  it("stays solved when the same moment is saved again", () => {
    const store = memory();
    saveCoachMoment(store, entries[0], "c-1", "t");
    keepResult(store, loadPuzzles(store)[0], "solved");
    saveCoachMoment(store, entries[0], "c-2", "t");
    saveCoachMoment(store, entries[1], "c-3", "t");
    expect(loadPuzzles(store).map((p) => [p.id, p.solved])).toEqual([["c-3", undefined], ["c-2", true]]);
  });

  it("loses only the puzzle that is damaged", () => {
    const store = memory();
    for (const i of [0, 1]) saveCoachMoment(store, entries[i], `c-${i}`, "t");
    const saved = JSON.parse(store.getItem(PUZZLES_KEY)!);
    const { goal } = saved.puzzles[0];
    const odd = { toString: null }; // Turning this into a number or a text throws.
    const ids = (puzzle: object) => {
      store.setItem(PUZZLES_KEY, JSON.stringify({ ...saved, puzzles: [{ ...saved.puzzles[0], ...puzzle }, saved.puzzles[1]] }));
      return loadPuzzles(store).map((p) => p.id);
    };
    expect(ids({ goal: { ...goal, coach: { ...goal.coach, msPerPiece: odd } } })).toEqual(["c-1", "c-0"]);
    expect(ids({ position: { ...saved.puzzles[0].position, queue: [odd] } })).toEqual(["c-0"]);
  });

  it("still works when what the coach saw is damaged", () => {
    const store = memory();
    saveCoachMoment(store, entries[0], "c-1", "t");
    const saved = JSON.parse(store.getItem(PUZZLES_KEY)!);
    const { goal } = saved.puzzles[0];
    const { landing, held, spin } = entries[0].placement;
    for (const coach of [null, 5, {}, { ...goal.coach, best: null }, { ...goal.coach, own: "x" }, { ...goal.coach, view: null },
      { ...goal.coach, msPerPiece: -1 }, { ...goal.coach, view: {} },
      { ...goal.coach, view: { ...goal.coach.view, queue: ["Q", 3], incoming: 7 } }]) {
      saved.puzzles[0].goal = { ...goal, coach };
      store.setItem(PUZZLES_KEY, JSON.stringify(saved));
      const [def] = loadPuzzles(store);
      expect(after(def, { piece: landing, held, spin }).status).toBe("failed");
      expect(after(def, entries[0].verdict!.good[0]).status).toBe("solved");
    }
  });

  it("drops a saved goal that is damaged", () => {
    const store = memory();
    saveCoachMoment(store, entries[0], "c-1", "t");
    const saved = JSON.parse(store.getItem(PUZZLES_KEY)!);
    const { any } = saved.puzzles[0].goal;
    const load = (list: unknown) => {
      saved.puzzles[0].goal.any = list;
      store.setItem(PUZZLES_KEY, JSON.stringify(saved));
      return loadPuzzles(store).length;
    };
    expect(load(any)).toBe(1);
    const [{ piece }] = any;
    const at = (over: Partial<Piece>) => [{ ...any[0], piece: { ...piece, ...over } }];
    // Off the board, in the air, or a piece the player does not have.
    expect([load(at({ y: 999 })), load(at({ y: piece.y + 5 }))]).toEqual([0, 0]);
    const has = [entries[0].view.current, entries[0].view.hold ?? entries[0].view.queue[0]];
    expect(load(at({ type: TYPES.find((t) => !has.includes(t)) }))).toBe(0);
    for (const bad of [undefined, [], {}, [null], [{ ...any[0], spin: "big" }],
      [{ ...any[0], piece: { ...any[0].piece, type: "Q" } }], [{ spin: null }]])
      expect(load(bad)).toBe(0);
  });
});
