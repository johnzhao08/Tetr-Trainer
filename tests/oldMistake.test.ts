// Mistakes that the older coach saved get an answer from the new one.
import { describe, expect, it } from "vitest";
import type { Spin } from "../src/core/attack";
import type { Piece } from "../src/core/board";
import { addPuzzles, keepAnswer, loadPuzzles } from "../src/core/harvest";
import { lacksAnswer, questionOf, withAnswer } from "../src/core/oldMistake";
import { PuzzleSession } from "../src/core/puzzle";
import type { PuzzleDef } from "../src/core/puzzle";
import { answered } from "../src/core/puzzleSchedule";
import { defaultSettings } from "../src/core/settings";
import { bestFrom } from "../src/core/verdict";
import { oldMistakes } from "./support/oldMistakes";

const NOW = 1_800_000_000_000;
const quad = (extra: Partial<PuzzleDef> = {}): PuzzleDef => ({
  ...oldMistakes(1)[0],
  // One row more than a quad, so that it is no all clear.
  position: { rows: ["X.........", ...Array<string>(4).fill("XXXXXXXXX.")], queue: ["O", "S", "Z", "T", "L", "J"], hold: "I", b2b: 2 },
  hint: "Look for a landing that covers no empty cell and keeps the surface even.",
  dig: true,
  ...extra,
});
const solve = (def: PuzzleDef) => {
  const { view, msPerPiece } = questionOf(def)!;
  return { view, best: bestFrom(view, msPerPiece)!, def: withAnswer(def, { view, msPerPiece }, bestFrom(view, msPerPiece)) };
};
const play = (def: PuzzleDef, piece: Piece, held: boolean, spin: Spin = null) => {
  const session = new PuzzleSession(def, 1, defaultSettings());
  expect(session.game.placeAt(piece, held, spin)).toBe(true);
  session.tick(0);
  return session.status;
};

describe("a mistake from the older coach", () => {
  it("is the only kind that lacks an answer", () => {
    expect(lacksAnswer(quad())).toBe(true);
    expect(lacksAnswer(solve(quad()).def)).toBe(false);
    expect(lacksAnswer({ ...quad(), source: undefined })).toBe(false);
  });

  it("is asked with what the puzzle shows and nothing more", () => {
    const { view } = questionOf(quad())!;
    expect(view).toMatchObject({ current: "O", hold: "I", queue: ["S", "Z", "T", "L", "J"], b2b: 2, combo: -1, canHold: true, incoming: [] });
    // The pieces after the saved ones differ each time, so no plan may rest on them.
    expect(questionOf(quad({ position: { ...quad().position, queue: ["O", "S"] } }))!.view.queue).toEqual(["S"]);
  });

  it("then asks for the coach's move", () => {
    const { def, best } = solve(quad());
    expect(best.move).toMatchObject({ held: true, lines: 4 });
    expect(def.goal).toMatchObject({ kind: "place", any: [{ piece: best.move.piece, spin: null }] });
    expect(def).toMatchObject({ id: "h-r1-0", themes: ["Holes"], guide: [best.move.piece], pieceLimit: 1, noMirror: true });
    expect(def.title).toBe("Find the best move");
    expect(def.prompt).toBe("Find the best move for this piece. You may hold it.");
    expect(def.hint).toBe("There is a quad on the board right now.");
    expect(def.explanation).toBe("The coach's move: hold, then put the I in column 10. Clears a quad, worth 6 lines of attack.");
    expect(def).not.toHaveProperty("dig");
    expect(play(def, best.move.piece, true)).toBe("solved");
    expect(play(def, { type: "O", x: 4, y: 4, rotation: 0 }, false)).toBe("failed");
  });

  it("never asks for hold where it was not allowed", () => {
    const { def, best, view } = solve(quad({ allowHold: false, position: { ...quad().position, hold: null } }));
    expect(view.canHold).toBe(false);
    expect(best.move.held).toBe(false);
    expect(def.allowHold).toBe(false);
    expect(def.prompt).toBe("Find the best move for this piece.");
    // Without a clear there is no hint, rather than one from the older coach.
    expect(def.hint).toBeUndefined();
  });

  it("stays as it was when the coach finds nothing", () => {
    const def = quad();
    expect(withAnswer(def, questionOf(def)!, null)).toBe(def);
  });

  it("is saved with its answer, and keeps its schedule", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const review = answered(quad(), true, NOW);
    addPuzzles(store, [quad({ solved: true, review }), oldMistakes(2)[1]]);
    const [old, other] = loadPuzzles(store);
    const { def } = solve(old);
    expect(keepAnswer(store, def)).toBe(true);
    const [saved, untouched] = loadPuzzles(store);
    expect(saved).toEqual({ ...def, solved: true, review });
    expect(saved.goal.kind).toBe("place");
    expect(untouched).toEqual(other);
    expect(keepAnswer(store, { ...def, id: "gone" })).toBe(false);
  });

  it("does not push out one with the same position and answer", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const twins = ["Holes", "Spikes"].map((theme, i) =>
      quad({ id: `h-r${i}-0`, themes: [theme], review: answered(quad(), i === 0, NOW + i) }));
    addPuzzles(store, twins);
    for (const twin of twins) expect(keepAnswer(store, solve(twin).def)).toBe(true);
    const kept = loadPuzzles(store);
    expect(kept.map(({ id, goal, review }) => [id, goal.kind, review])).toEqual(
      twins.map(({ id, review }) => [id, "place", review]));
    // Nor does saving something else.
    addPuzzles(store, [oldMistakes(2)[1]]);
    expect(loadPuzzles(store).slice(1)).toEqual(kept);
  });
});
