// The store of the player's own puzzles. What goes in is in coachMistakes.test.ts.
import { describe, expect, it } from "vitest";
import {
  addPuzzles, loadPuzzles, loadPuzzleStore, MAX_HARVEST, mergePuzzles, PUZZLES_KEY, SET_SIZE, themeCounts,
} from "../src/core/harvest";
import type { Piece } from "../src/core/board";
import { PuzzleSession } from "../src/core/puzzle";
import type { PuzzleDef } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { oldMistakes } from "./support/oldMistakes";

const store = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};
const puzzles = oldMistakes(6);
const ids = (list: PuzzleDef[]) => list.map((p) => p.id);

describe("the puzzle store", () => {
  it("keeps one of those that look alike, and the newest up to the limit", () => {
    const twin = { ...puzzles[0], id: "twin" };
    expect(ids(mergePuzzles([twin], puzzles))).toEqual(["twin", ...ids(puzzles).slice(1)]);
    const many = Array.from({ length: MAX_HARVEST + 10 }, (_, i) => ({ ...puzzles[0], id: `p${i}`, themes: [`t${i}`] }));
    expect(ids(mergePuzzles(many, []))).toEqual(ids(many).slice(0, MAX_HARVEST));
  });

  it("stores, reloads and rejects bad puzzles", () => {
    const s = store();
    addPuzzles(s, puzzles);
    expect(loadPuzzles(s)).toEqual(puzzles);
    const bad = JSON.parse(s.m.get(PUZZLES_KEY)!);
    bad.puzzles[0].position.rows[0] = "nope";
    bad.puzzles[0].goal = { kind: "tspin", lines: 2 };
    s.m.set(PUZZLES_KEY, JSON.stringify(bad));
    expect(loadPuzzles(s)).toEqual(puzzles.slice(1));
    s.m.set(PUZZLES_KEY, "garbage");
    expect(loadPuzzles(s)).toEqual([]);
  });

  it("marks runs as dealt with, once each, and says when it cannot save", () => {
    const s = store();
    for (const id of ["r1", "r2", "r1"]) expect(addPuzzles(s, [], [id])).toBe(true);
    expect(loadPuzzleStore(s)).toEqual({ puzzles: [], processed: ["r1", "r2"] });
    const full = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
    expect(addPuzzles(full, puzzles)).toBe(false);
  });

  it("counts themes and sets are bounded", () => {
    expect(themeCounts(puzzles)).toEqual([{ theme: "Holes", count: 3 }, { theme: "Overhangs", count: 3 }]);
    expect(SET_SIZE).toBe(10);
  });
});

it("still judges a mistake the older coach saved the way it promised", () => {
  const def: PuzzleDef = { ...puzzles[0], position: { rows: ["XXXXXXXX.."], queue: ["O"], hold: null } };
  const play = (piece: Piece) => {
    const session = new PuzzleSession(def, 1, defaultSettings());
    expect(session.game.placeAt(piece, false, null)).toBe(true);
    session.tick(0);
    return session.status;
  };
  const O = (x: number, y: number): Piece => ({ type: "O", x, y, rotation: 0 });
  const [good, bad] = [O(8, 0), O(7, 1)];
  expect([play(good), play(bad)]).toEqual(["solved", "failed"]);
});
