import { describe, expect, it } from "vitest";
import { collides, emptyBoard, project, rotate, spawn } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import { extraKeys } from "../src/core/replayFinesse";
import { playGame } from "../src/core/replayTurns";
import { MATCH, SOLO } from "./support/replays";

const EMPTY = emptyBoard();
const at = (type: Tetromino, turns: number, dx: number): Piece => {
  let piece = spawn(type);
  for (let i = 0; i < turns; i++) piece = rotate(EMPTY, piece, 1);
  const moved = { ...piece, x: piece.x + dx };
  expect(collides(EMPTY, moved)).toBe(false);
  return project(EMPTY, moved);
};

describe("extra keys of a piece, as TETR.IO counts them", () => {
  it("asks for no key but the drop where a piece comes in", () => {
    expect(extraKeys(at("T", 0, 0), ["hardDrop"])).toBe(0);
    expect(extraKeys(at("T", 0, 0), ["moveLeft", "moveRight", "hardDrop"])).toBe(2);
  });

  it("takes a held key to the wall as one", () => {
    expect(extraKeys(at("T", 0, -3), ["moveLeft", "hardDrop"])).toBe(0);
    expect(extraKeys(at("T", 0, -3), ["moveLeft", "moveLeft", "moveLeft", "hardDrop"])).toBe(2);
  });

  it("counts a half turn like the two single ones it stands for", () => {
    const flipped = at("T", 2, 0);
    expect(extraKeys(flipped, ["rotate180", "hardDrop"])).toBe(0);
    expect(extraKeys(flipped, ["rotateCW", "rotateCW", "hardDrop"])).toBe(0);
    // One turn the other way would do.
    expect(extraKeys(at("T", 3, 0), ["rotateCW", "rotateCW", "rotateCW", "hardDrop"])).toBe(2);
    expect(extraKeys(at("T", 3, 0), ["rotate180", "rotateCW", "hardDrop"])).toBe(2);
  });

  it("starts again after a hold", () => {
    expect(extraKeys(at("L", 0, 0), ["moveLeft", "rotateCW", "hold", "hardDrop"])).toBe(0);
    expect(extraKeys(at("L", 0, 0), ["hold", "moveLeft", "moveRight", "hardDrop"])).toBe(2);
  });

  it("does not judge a piece that was soft dropped, or fewer keys than it takes", () => {
    const wall = at("J", 1, -3);
    expect(extraKeys(wall, ["moveLeft", "moveLeft", "rotateCW", "softDrop", "rotateCW", "hardDrop"])).toBe(0);
    // A key still down from the piece before moves this one too.
    expect(extraKeys(wall, ["hardDrop"])).toBe(0);
  });

  it("finds as many clean pieces as TETR.IO in real games", () => {
    const games = [...MATCH.players, ...SOLO.players].map((p) => p.games[0]);
    for (const [i, game] of games.entries()) {
      const played = playGame(game, i < 2 ? MATCH : SOLO);
      if ("error" in played) throw new Error(played.error);
      const extra = played.turns.map(({ placement: p }) => p.keys - p.optimalKeys);
      const { perfectpieces, faults } = game.stats!.finesse as Record<string, number>;
      expect(extra.filter((n) => n === 0), `game ${i}`).toHaveLength(perfectpieces);
      expect(extra.reduce((a, b) => a + b, 0), `game ${i}`).toBe(faults);
    }
  });
});
