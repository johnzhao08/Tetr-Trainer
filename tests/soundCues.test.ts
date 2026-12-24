import { describe, expect, it } from "vitest";
import { puzzleController } from "../src/core/controller";
import { FinesseDrill } from "../src/core/finesseDrill";
import { Game } from "../src/core/game";
import type { GameOptions } from "../src/core/incoming";
import { PuzzleSession } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import type { Action } from "../src/core/settings";
import { cuesDuring } from "../src/core/soundCues";
import type { Cue } from "../src/core/soundCues";
import { TSpinDrill } from "../src/core/tSpinDrill";

type Player = Pick<Game, "state" | "keyDown" | "keyUp">;
const press = (game: Player, action: Action): Cue[] => {
  const cues = cuesDuring(game, () => game.keyDown(action));
  game.keyUp(action);
  return cues;
};
/** Presses every key and returns the cues of the last one. */
const last = (game: Player, ...actions: Action[]) =>
  actions.map((a) => press(game, a)).at(-1)!;
const kinds = (cues: Cue[]) => cues.map((c) => c.kind);

const well = "XXXXXXXXX.";
const crumb = "X.........";
const start = (rows: string[], more: Partial<GameOptions["start"]> = {}) =>
  new Game(1, defaultSettings(), {
    start: { rows: rows.join("/"), queue: "IOTSZ", hold: null, b2b: -1, combo: -1, ...more },
  });
const intoWell: Action[] = ["cw", "right", "right", "right", "right", "right", "hardDrop"];

describe("cues for moving a piece", () => {
  it("sounds a shift, a rotation and a hold, and nothing when they fail", () => {
    const game = start([crumb]);
    expect(kinds(press(game, "left"))).toEqual(["move"]);
    expect(kinds(last(game, "left", "left", "left"))).toEqual([]);
    expect(kinds(press(game, "cw"))).toEqual(["rotate"]);
    expect(kinds(press(game, "hold"))).toEqual(["hold"]);
    expect(kinds(press(game, "hold"))).toEqual([]);
  });

  it("sounds a held key's repeat once and stays silent as gravity pulls", () => {
    const game = new Game(1, defaultSettings(), { gravity: 0.02 });
    game.keyDown("left");
    expect(kinds(cuesDuring(game, () => game.tick(150)))).toEqual(["move"]);
    const y = game.state.active!.y;
    expect(cuesDuring(game, () => game.tick(900))).toEqual([]);
    expect(game.state.active!.y).toBeLessThan(y);
  });

  it("marks a rotation into a spin, then its clear", () => {
    const game = new TSpinDrill(1);
    expect(kinds(press(game, "cw"))).toEqual(["spin"]);
    expect(kinds(press(game, "hardDrop"))).toEqual(["lock", "spinClear"]);
  });
});

describe("cues for a lock", () => {
  it("names the number of lines and a broken back-to-back", () => {
    const game = start([crumb, "XXXXXX...."], { b2b: 3 });
    expect(last(game, "right", "right", "right", "hardDrop")).toEqual([
      { kind: "lock" },
      { kind: "clear", lines: 1 },
      { kind: "b2bBroken" },
    ]);
  });

  it("sounds a quad, its combo count and a kept back-to-back", () => {
    const game = start([crumb, well, well, well, well], { b2b: 0, combo: 2 });
    expect(last(game, ...intoWell)).toEqual([
      { kind: "lock" },
      { kind: "quad" },
      { kind: "combo", count: 3 },
      { kind: "b2bKept" },
    ]);
  });

  it("sounds an all clear, and only once", () => {
    const game = start([well, well, well, well]);
    expect(kinds(last(game, ...intoWell))).toEqual(["lock", "quad", "allClear"]);
    expect(kinds(press(game, "hardDrop"))).toEqual(["lock"]);
  });

  it("sounds garbage when it rises, not when it is queued", () => {
    const game = start([crumb], { incoming: [[2, 0]] });
    expect(kinds(press(game, "left"))).toEqual(["move"]);
    expect(kinds(press(game, "hardDrop"))).toEqual(["lock", "garbage"]);
  });

  it("ends with a top out", () => {
    const game = new Game(1);
    let cues: Cue[] = [];
    while (game.state.status === "playing") cues = press(game, "hardDrop");
    expect(kinds(cues)).toEqual(["lock", "topOut"]);
    expect(press(game, "hardDrop")).toEqual([]);
  });
});

describe("what stays silent", () => {
  it("an undo, a restart and a paused game", () => {
    const game = start([crumb]);
    last(game, "hold", "left", "hardDrop");
    expect(cuesDuring(game, () => game.undo())).toEqual([]);
    press(game, "hardDrop");
    expect(cuesDuring(game, () => game.restart(2))).toEqual([]);
    game.pause();
    expect(press(game, "hardDrop")).toEqual([]);
    expect(cuesDuring(game, () => game.tick(500))).toEqual([]);
  });

  it("the bot's own placements", () => {
    const game = new Game(1, defaultSettings(), { bot: { seed: 1, pps: 2, rank: "D" } });
    expect(cuesDuring(game, () => game.tick(3000))).toEqual([]);
    expect(game.state.bot!.pieces).toBeGreaterThan(0);
  });
});

describe("other boards", () => {
  it("sounds a finesse drop although the drill wipes the board", () => {
    expect(kinds(press(new FinesseDrill(1), "hardDrop"))).toEqual(["lock"]);
  });

  it("sounds the piece that solves a puzzle", () => {
    const puzzle = puzzleController(
      new PuzzleSession(
        {
          id: "t", title: "t", themes: [], prompt: "t", explanation: "t", pieceLimit: 1,
          position: { rows: [crumb, well, well, well, well], queue: ["I"] },
          goal: { kind: "clear", lines: 4 },
        },
        1,
        defaultSettings(),
      ),
    );
    expect(kinds(last(puzzle, ...intoWell))).toEqual(["lock", "quad"]);
    expect(puzzle.phase).toBe("solved");
  });
});
