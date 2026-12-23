import { describe, expect, it } from "vitest";
import { emptyBoard } from "../src/core/board";
import type { Board } from "../src/core/board";
import type { DrillDef } from "../src/core/drill";
import { DrillSession } from "../src/core/drillSession";
import { playStats } from "../src/core/playStats";
import type { PlayPiece } from "../src/core/playStats";
import { boardFromRows } from "../src/core/position";
import { defaultSettings } from "../src/core/settings";
import type { Action } from "../src/core/settings";
import { playGreedy } from "./support/greedy";

const piece = (over: Partial<PlayPiece> = {}): PlayPiece => ({
  before: emptyBoard(), after: emptyBoard(), type: "O", spin: null,
  cleared: 0, garbageCleared: 0, attack: 0, atMs: 0, keys: 0, optimalKeys: 0,
  ...over,
});

/** A board with `n` holes: a filled cell over an empty one, `n` times. */
const holed = (n: number): Board => {
  const board = emptyBoard();
  for (let x = 0; x < n; x++) board[1][x] = "O";
  return board;
};
/** `count` pieces whose board has `holes(j)` holes after j locks. */
const run = (count: number, holes: (j: number) => number) =>
  Array.from({ length: count }, (_, j) =>
    piece({ before: holed(holes(j)), after: holed(holes(j + 1)) }),
  );

describe("lasting holes", () => {
  it("ignores a hole fixed after 5 pieces", () => {
    const pieces = run(20, (j) => (j >= 1 && j <= 5 ? 1 : 0));
    expect(playStats(pieces).lastingHoles).toBe(0);
  });
  it("counts a hole that stays", () => {
    // 6 placements have 14 after them; only the first made a hole.
    const pieces = run(20, (j) => (j >= 1 ? 1 : 0));
    expect(playStats(pieces).lastingHoles).toBeCloseTo(100 / 6);
  });
  it("counts only the part that stays", () => {
    // Two holes made, one fixed: 1 hole over 1 placement, per 100.
    const pieces = run(15, (j) => (j === 0 ? 0 : j < 4 ? 2 : 1));
    expect(playStats(pieces).lastingHoles).toBe(100);
  });
  it("counts holes made one after the other once each", () => {
    // One hole more after each of the first two placements: 2 holes, not 3.
    const pieces = run(16, (j) => Math.min(j, 2));
    expect(playStats(pieces).lastingHoles).toBe(100);
  });
  it("leaves out placements with garbage rising in the next 14 pieces", () => {
    const pieces = run(20, (j) => (j >= 1 ? 1 : 0));
    // Garbage rises after placement 16, inside the window of placements 3 to 5.
    for (let j = 17; j < 20; j++) {
      const rose = holed(1);
      rose.unshift(Array.from({ length: 10 }, (_, x) => (x ? "X" : null)));
      rose.pop();
      pieces[j] = piece({ before: rose, after: rose });
    }
    expect(playStats(pieces).lastingHoles).toBeCloseTo(100 / 3);
  });
  it("needs 15 placements, and reports nothing without any", () => {
    expect(playStats([])).toEqual({});
    expect(playStats(run(14, () => 0)).lastingHoles).toBeUndefined();
    expect(playStats(run(15, (j) => (j ? 1 : 0))).lastingHoles).toBe(100);
  });
});

describe("piece and clear shares", () => {
  it("counts T pieces placed without a clearing spin", () => {
    const pieces = [
      piece({ type: "T", spin: "full", cleared: 2 }),
      piece({ type: "T", spin: "full" }),
      piece({ type: "T", cleared: 1 }),
      piece({ type: "T" }),
      piece(),
    ];
    expect(playStats(pieces).wastedT).toBe(0.75);
    expect(playStats([piece()]).wastedT).toBeUndefined();
  });
  it("counts singles to triples without a spin over all clears", () => {
    const pieces = [
      piece({ cleared: 1 }),
      piece({ cleared: 2 }),
      piece({ cleared: 4 }),
      piece({ cleared: 2, spin: "full" }),
      piece(),
    ];
    expect(playStats(pieces).plainClears).toBe(0.5);
    expect(playStats([piece()]).plainClears).toBeUndefined();
  });
});

describe("windows and totals", () => {
  const attacks = (list: number[]) => list.map((attack) => piece({ attack }));
  it("finds the most attack in any 7 placements", () => {
    expect(playStats(attacks([4, 0, 0, 0, 0, 0, 0, 4, 4])).best7).toBe(8);
    expect(playStats(attacks([2, 0, 0, 0, 0, 0, 3])).best7).toBe(5);
    expect(playStats(attacks([2, 0, 0, 0, 0, 3])).best7).toBeUndefined();
  });
  it("finds the longest 10 placements, including the first piece's time", () => {
    const at = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 17].map((n) => n * 500);
    const pieces = at.map((atMs) => piece({ atMs }));
    expect(playStats(pieces.slice(0, 9)).slow10Ms).toBeUndefined();
    expect(playStats(pieces.slice(0, 10)).slow10Ms).toBe(5000);
    // From the 2nd lock at 1000 ms to the 12th at 8500 ms.
    expect(playStats(pieces).slow10Ms).toBe(7500);
  });
  it("averages garbage dug and sums extra key presses", () => {
    const stats = playStats([
      piece({ keys: 3, optimalKeys: 1 }),
      piece({ keys: 2, optimalKeys: 2, garbageCleared: 2 }),
      piece({ keys: 0, optimalKeys: 1, garbageCleared: 1 }),
      piece(),
    ]);
    expect(stats.wastedKeys).toBe(2);
    expect(stats.digPerPiece).toBe(0.75);
  });
});

describe("in a drill session", () => {
  const def: DrillDef = {
    id: "t", title: "t", summary: "t", why: "t", how: [],
    end: { pieces: 100 }, primary: "app", metrics: ["app"],
  };
  const ids = ["wastedT", "plainClears", "lastingHoles", "best7", "digPerPiece", "slow10Ms", "wastedKeys"] as const;
  const stats = (s: DrillSession) => {
    const metrics = s.metrics();
    return ids.map((id) => metrics[id]);
  };

  it("drops undone placements from every stat, and restart clears them", () => {
    const s = new DrillSession(def, 5, defaultSettings());
    playGreedy(s, 25);
    const kept = stats(s);
    expect(kept.filter((v) => v !== undefined).length).toBeGreaterThanOrEqual(5);
    const { pieces } = s.game.state;
    // A slow T-spin double through garbage.
    while (s.game.state.active!.type !== "T") playGreedy(s, 1);
    s.game.state.board = boardFromRows(["...X......", "XXX...XXXX", "XXXX.XXXXX"]);
    const press = (a: Action) => {
      s.keyDown(a);
      s.keyUp(a);
    };
    s.tick(9000);
    expect(s.game.placeAt({ type: "T", x: 4, y: 1, rotation: 2 }, false, "full")).toBe(true);
    // Five pieces turned for nothing and dropped leave holes that last.
    for (let i = 0; i < 5; i++) (["cw", "ccw", "hardDrop"] as const).forEach(press);
    playGreedy(s, 14);
    // Every one of the seven changed, so each is seen to come back.
    const later = stats(s);
    ids.forEach((id, i) => expect(later[i], id).not.toBe(kept[i]));
    while (s.game.state.pieces > pieces) s.undo();
    expect(stats(s)).toEqual(kept);
    s.restart();
    expect(stats(s).every((v) => v === undefined)).toBe(true);
  });
});
