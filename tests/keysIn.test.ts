import { describe, expect, it } from "vitest";
import { cells, lock } from "../src/core/board";
import { GUIDES, guideExamples, before, playExample, examplePuzzle, turnPictures } from "../src/core/guides";
import { keysIn, keysText, shiftText } from "../src/core/keysIn";
import { MATCH_PUZZLES } from "../src/core/matchPuzzles";
import { boardFromRows } from "../src/core/position";
import { PuzzleSession } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { TIERS } from "../src/core/spinVision";

const settings = { ...defaultSettings(), instantSoftDrop: true };
const press = (s: PuzzleSession, keys: readonly string[]) => {
  for (const key of [...keys, "hardDrop"]) {
    s.keyDown(key as "cw");
    s.keyUp(key as "cw");
  }
};

describe("the keys for a spin", () => {
  it("play every example of every guide as it is drawn", () => {
    for (const example of GUIDES.flatMap(guideExamples)) {
      const session = new PuzzleSession(examplePuzzle(example), 1, settings);
      let board = boardFromRows(before(example.steps[0]));
      for (const { piece, spin } of playExample(example).flatMap((step) => step.moves)) {
        if (spin) press(session, keysIn(board, piece)!.keys);
        else expect(session.game.placeAt(piece, false, null), example.id).toBe(true);
        session.tick(0);
        board = lock(board, piece).board;
      }
      expect(session.status, example.id).toBe("solved");
    }
  });
  it("are said in words, with where the last turn moves the piece", () => {
    // An S over a hole two wide, with a roof at its left (Hard Drop, "List of twists", diagram 134).
    const board = boardFromRows(["XXXXX.....", "XXXX..XXXX"]);
    const { keys, shift } = keysIn(board, { type: "S", x: 5, y: 0, rotation: 0 })!;
    expect(keysText(keys)).toBe("turn right, drop to the floor, turn right");
    expect(shift).toEqual([1, -1]);
    expect(shiftText(shift)).toBe("The turn moves it one right and one down.");
    expect(shiftText([0, 0])).toBe("There is room, so it turns on the spot.");
    expect(shiftText([-1, -2])).toBe("The turn moves it one left and two down.");
    expect(shiftText([1, 0])).toBe("The turn moves it one right.");
    // A place that no turn at the end leads to.
    expect(keysIn(boardFromRows(["XXXX.XXXXX"]), { type: "O", x: 0, y: 5, rotation: 0 })).toBeNull();
  });
});

describe("the kicks", () => {
  const guide = GUIDES.find((g) => g.id === "kicks")!;
  it("show the piece right before the turn", () => {
    for (const example of guideExamples(guide)) {
      const pictures = turnPictures(example);
      expect(pictures.some(Boolean), example.id).toBe(true);
      pictures.forEach((picture, i) => {
        if (!picture) return;
        const type = example.steps[i].order.at(-1)!;
        // The piece itself, next to what lay there; no cell is lost under it.
        const count = (rows: readonly string[], test: RegExp) => [...rows.join("")].filter((c) => test.test(c)).length;
        expect(count(picture.rows, /[^.]/), example.id).toBe(count(example.steps[i].rows, /[^.]/));
        expect(count(picture.rows, new RegExp(type))).toBeGreaterThanOrEqual(4);
        expect(picture.rows.every((row) => row.length === 10)).toBe(true);
      });
    }
  });
  it("have a tier with 40 real boards, where the outline cannot be filled without one", () => {
    const tier = TIERS.find((t) => t.id === "kicks")!;
    expect(tier.puzzles).toHaveLength(40);
    for (const p of tier.puzzles) {
      expect([p.pieces, p.pieceLimit, p.position.hold, p.allowHold], p.id).toEqual([1, 1, null, false]);
      const [{ piece }] = p.moves;
      expect(p.position.queue[0]).toBe(piece.type);
      const found = keysIn(boardFromRows(p.position.rows), piece)!;
      expect(p.hint).toBe(`Keys: ${keysText(found.keys)}.`);
      expect(p.explanation).toContain(shiftText(found.shift));
      const s = new PuzzleSession(p, 1, settings);
      press(s, found.keys);
      expect([p.id, s.status]).toEqual([p.id, "solved"]);
      // Dropped from above it lies somewhere else.
      const plain = new PuzzleSession(p, 1, settings);
      press(plain, []);
      expect([p.id, plain.status]).toEqual([p.id, "failed"]);
      expect(cells(piece).every(([, y]) => y >= 0)).toBe(true);
    }
    expect(new Set(tier.puzzles.map((p) => p.moves[0].piece.type))).toEqual(new Set(["S", "Z", "J", "L", "T", "I"]));
    expect(MATCH_PUZZLES.filter((p) => p.kind === "kick")).toHaveLength(40);
  });
});
