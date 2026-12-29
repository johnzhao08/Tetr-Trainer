import { describe, expect, it } from "vitest";
import { cells, collides, I_KICKS, KICKS, lock, project } from "../src/core/board";
import type { Piece, Rotation } from "../src/core/board";
import { GUIDES, guideExamples, before, playExample, examplePuzzle, turnPictures } from "../src/core/guides";
import { keysIn, keysText, shiftText } from "../src/core/keysIn";
import { MATCH_PUZZLES } from "../src/core/matchPuzzles";
import { boardFromRows } from "../src/core/position";
import { PuzzleSession } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { TIERS } from "../src/core/spinVision";
import { VisionGame } from "../src/core/visionGame";

const settings = { ...defaultSettings(), instantSoftDrop: true };
const press = (s: PuzzleSession, keys: readonly string[]) => {
  for (const key of [...keys, "hardDrop"]) {
    s.keyDown(key as "cw");
    s.keyUp(key as "cw");
  }
};

const where = (piece: Piece) => cells(piece).map((c) => c.join()).sort().join(" ");

describe("the keys for a spin", () => {
  it("play every example of every guide as it is drawn", () => {
    for (const example of GUIDES.flatMap(guideExamples)) {
      const session = new PuzzleSession(examplePuzzle(example), 1, settings);
      let board = boardFromRows(before(example.steps[0]));
      for (const { piece, spin } of playExample(example).flatMap((step) => step.moves)) {
        if (spin) press(session, keysIn(board, piece)!.keys);
        // A piece in the middle of a step may turn in under another one. That is a spin too, without a line.
        else expect(session.game.placeAt(piece, false, null) || session.game.placeAt(piece, false, "mini"), example.id).toBe(true);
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
  it("go the way the page says", () => {
    const side = (turn: string, table = KICKS) => [...new Set(table[turn].map(([dx]) => Math.sign(dx)).filter(Boolean))];
    // From standing to lying, stood up to the right (1) or to the left (3).
    for (const turn of ["10", "12"]) expect([side(turn), KICKS[turn][2]]).toEqual([[1], [1, -1]]);
    for (const turn of ["32", "30"]) expect([side(turn), KICKS[turn][2]]).toEqual([[-1], [-1, -1]]);
    // From lying to standing: a turn to the right from the start goes left, from upside down right.
    for (const [turn, dx] of [["01", -1], ["23", 1], ["03", 1], ["21", -1]] as const) {
      expect(side(turn)).toEqual([dx]);
      expect(KICKS[turn].slice(3)).toEqual([[0, -2], [dx, -2]]);
    }
    for (const turn of ["01", "10", "12", "21", "23", "32", "30", "03"])
      for (const [dx, dy] of I_KICKS[turn].slice(1)) {
        expect([1, 2]).toContain(Math.abs(dx));
        expect([0, 1, 2]).toContain(Math.abs(dy));
      }
  });
  const guide = GUIDES.find((g) => g.id === "kicks")!;
  it("show the piece right before the turn", () => {
    for (const example of guideExamples(guide)) {
      const pictures = turnPictures(example);
      expect(pictures.some(Boolean), example.id).toBe(true);
      const moves = playExample(example).map((step) => step.moves);
      // The board in front of the last piece of each step.
      let board = boardFromRows(before(example.steps[0]));
      const boards = moves.map((step) => {
        for (const { piece } of step.slice(0, -1)) board = lock(board, piece).board;
        const now = board;
        board = lock(board, step.at(-1)!.piece).board;
        return now;
      });
      pictures.forEach((picture, i) => {
        if (!picture) return;
        // The keys but for the last turn lead to the picture, and that turn to the place.
        const { piece } = moves[i].at(-1)!;
        const keys = keysIn(boards[i], piece)!.keys;
        const game = new VisionGame(1, settings, boards[i], [piece.type]);
        const tap = (key: (typeof keys)[number]) => (game.keyDown(key), game.keyUp(key));
        keys.slice(0, -1).forEach(tap);
        const at = game.state.active!;
        const { rows } = picture;
        for (const [x, y] of cells(at)) expect(rows[rows.length - 1 - y][x], example.id).toBe(piece.type);
        const filled = boards[i].flat().filter(Boolean).length;
        expect([...rows.join("")].filter((c) => c !== "."), example.id).toHaveLength(filled + 4);
        tap(keys.at(-1)!);
        const turned = game.state.active!;
        expect(where(turned)).toBe(where(piece));
        expect(picture.shift).toBe(shiftText([turned.x - at.x, turned.y - at.y]));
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
      // Dropped from above it lies somewhere else, whichever way it is turned and in whichever column.
      const board = boardFromRows(p.position.rows);
      for (const rotation of [0, 1, 2, 3] as Rotation[])
        for (let x = -2; x < 12; x++) {
          const above = { type: piece.type, x, y: 21, rotation };
          if (!collides(board, above)) expect(where(project(board, above)), p.id).not.toBe(where(piece));
        }
      // Only a 180 may turn on the spot.
      if (found.shift.every((n) => !n)) expect(found.keys.at(-1), p.id).toBe("flip");
      expect(cells(piece).every(([, y]) => y >= 0)).toBe(true);
    }
    expect(new Set(tier.puzzles.map((p) => p.moves[0].piece.type))).toEqual(new Set(["S", "Z", "J", "L", "T", "I"]));
    expect(MATCH_PUZZLES.filter((p) => p.kind === "kick")).toHaveLength(40);
  });
});
