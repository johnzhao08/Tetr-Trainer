// A moment saved from the coach's summary must be solved by the coach's own move.
import { describe, expect, it } from "vitest";
import type { Spin } from "../src/core/attack";
import { TYPES } from "../src/core/board";
import type { Piece } from "../src/core/board";
import type { CoachEntry } from "../src/core/coachLog";
import { puzzleFromMoment, saveCoachMoment } from "../src/core/coachMoment";
import { createRun } from "../src/core/drillRun";
import { findDrill } from "../src/core/drillLookup";
import { loadPuzzles, PUZZLES_KEY } from "../src/core/harvest";
import { goalLabel, PuzzleSession } from "../src/core/puzzle";
import type { PuzzleDef } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { judge } from "../src/core/verdict";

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
/** Plays one move in the puzzle and tells how that ended. */
function after(def: PuzzleDef, move: Move) {
  const session = new PuzzleSession(def, 1, defaultSettings());
  expect(session.game.placeAt(move.piece, move.held, move.spin)).toBe(true);
  session.tick(0);
  return session;
}

describe("a saved coach moment", () => {
  const entries = [...moments("match-spike", 0, 7), ...moments("match-dig", 3, 4)];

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

  it("tells when the end of the run decided it", () => {
    const entry = entries[0];
    const prompt = (ends?: CoachEntry["view"]["ends"], ...kinds: "finish"[]) => {
      const facts = [...kinds.map((kind) => ({ kind, at: 0 })), ...entry.verdict!.facts];
      const seen = { ...entry, view: { ...entry.view, ends }, verdict: { ...entry.verdict!, facts } };
      return puzzleFromMoment(seen, "c", "Drill")!.prompt.split("You may hold it.")[1];
    };
    expect(prompt()).toBe("");
    expect(prompt({ pieces: 40 })).toBe("");
    expect(prompt({ pieces: 1 })).toBe(" The run ends with it.");
    expect(prompt({ pieces: 6 })).toBe(" The run ends after 6 pieces.");
    expect(prompt({ garbage: true })).toBe("");
    expect(prompt({ garbage: true }, "finish")).toBe(" The run ends once the garbage is gone.");
    expect(prompt({ clean: true, pieces: 3 }, "finish")).toBe(" The run ends once no gap is left.");
    expect(prompt({ lines: 1 }, "finish")).toBe(" The run ends after 1 more line.");
    expect(prompt({ lines: 2 }, "finish")).toBe(" The run ends after 2 more lines.");
  });

  it("starts from what the player saw, with the garbage about to rise", () => {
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
    expect(state.incoming.map((g) => g.lines)).toEqual([3]);
    expect(def.explanation).toContain("Survive a spike");
    expect(def.noMirror).toBe(true);
    expect(goalLabel(def.goal)).toBe("The coach's move, or one just as good");
  });

  it("asks for the same spin only when the move clears lines", () => {
    const def = puzzleFromMoment(entries[0], "c-1", "t")!;
    const goal = def.goal as Extract<PuzzleDef["goal"], { kind: "place" }>;
    // A T-spin double, and the same landing without the spin.
    const rows = ["...X......", "XXX...XXXX", "XXXX.XXXXX"];
    const piece: Piece = { type: "T", x: 4, y: 1, rotation: 2 };
    const slot = (spin: Spin): PuzzleDef => ({ ...def,
      position: { rows: [...rows], queue: ["T", ...TYPES] },
      goal: { ...goal, any: [{ piece, spin }] } });
    expect(after(slot("full"), { piece, held: false, spin: "full" }).status).toBe("solved");
    expect(after(slot("mini"), { piece, held: false, spin: "full" }).status).toBe("failed");
  });

  it("has nothing to save without a fact", () => {
    const [entry] = entries;
    const clean = { ...entry, verdict: { ...entry.verdict!, facts: [] } };
    for (const e of [clean, { ...entry, verdict: null }, { ...entry, verdict: undefined }])
      expect(saveCoachMoment(memory(), e, "c-1", "t")).toBe("none");
    const full = { getItem: () => null, setItem: () => { throw new Error("full"); } };
    expect(saveCoachMoment(full, entry, "c-1", "t")).toBe("failed");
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
    for (const bad of [undefined, [], {}, [null], [{ ...any[0], spin: "big" }],
      [{ ...any[0], piece: { ...any[0].piece, type: "Q" } }], [{ spin: null }]])
      expect(load(bad)).toBe(0);
  });
});
