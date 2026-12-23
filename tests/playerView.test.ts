import { expect, it } from "vitest";
import { emptyBoard, TYPES } from "../src/core/board";
import type { Tetromino } from "../src/core/board";
import { toFast } from "../src/core/fastBoard";
import { Game } from "../src/core/game";
import type { Action } from "../src/core/settings";
import { toSearch } from "../src/core/playerView";
import type { PlayerView } from "../src/core/playerView";

function watch(seed: number) {
  const game = new Game(seed);
  const views: PlayerView[] = [];
  game.listenToLocks(({ view }) => views.push(view));
  return { game, views };
}
const press = (game: Game, action: Action) => {
  game.keyDown(action);
  game.keyUp(action);
};
/** Drop the piece, then clear the board so a long game never tops out. */
const drop = (game: Game) => {
  press(game, "hardDrop");
  game.state.board = emptyBoard();
};
const start = (game: Game) => ({
  current: game.state.active!.type,
  hold: game.state.hold,
  queue: game.state.queue.slice(0, 5),
});

it("shows the turn as it began, with five previews", () => {
  const { game, views } = watch(1);
  const turn = start(game);
  game.tick(250);
  press(game, "hardDrop");
  expect(views[0]).toMatchObject({
    ...turn,
    board: emptyBoard(),
    b2b: -1,
    combo: -1,
    incoming: [],
    lockedAt: 250,
    pieces: 0,
    openerPhase: 0,
    garbageCap: 8,
    multiplier: 1,
  });
  expect(views[0].queue).toHaveLength(5);
});

it("undoes a hold from an empty slot in the view", () => {
  const { game, views } = watch(2);
  const turn = start(game);
  press(game, "hold");
  press(game, "hardDrop");
  expect(game.log[0].held).toBe(true);
  expect(views[0]).toMatchObject(turn);
  expect(views[0].hold).toBeNull();
});

it("undoes a hold from a full slot in the view", () => {
  const { game, views } = watch(3);
  press(game, "hold");
  press(game, "hardDrop");
  const turn = start(game);
  expect(turn.hold).not.toBeNull();
  press(game, "hold");
  press(game, "hardDrop");
  expect(views[1]).toMatchObject(turn);
});

it("gives the same view again after an undo", () => {
  for (const before of [0, 1]) {
    const { game, views } = watch(4);
    if (before) press(game, "hold");
    if (before) press(game, "hardDrop");
    press(game, "hold");
    press(game, "hardDrop");
    game.undo();
    press(game, "hardDrop");
    expect(views.at(-1)).toEqual(views.at(-2));
  }
});

it("copies the garbage that was waiting before the lock", () => {
  const { game, views } = watch(5);
  game.receive(3, 0);
  press(game, "hardDrop");
  expect(views[0].incoming).toEqual([{ lines: 3, readyAt: 0 }]);
  expect(views[0].board).toEqual(emptyBoard());
  expect(game.pendingLines).toBe(0);
});

it("knows what the bag can deal after the previews", () => {
  for (const seed of [1, 7, 99]) {
    // The same seed deals the same pieces, so a game without holds lists them.
    const plain = new Game(seed);
    for (let i = 0; i < 215; i++) drop(plain);
    const dealt: Tetromino[] = plain.log.map((p) => p.type);
    const { game, views } = watch(seed);
    for (let i = 0; i < 200; i++) {
      if (i % 3 === 1 || i % 11 === 0) press(game, "hold");
      drop(game);
      const view = views[i];
      const at = i + (view.hold === null ? 0 : 1);
      expect(view.current).toBe(dealt[at]);
      expect(view.queue).toEqual(dealt.slice(at + 1, at + 6));
      const next = at + 6;
      const used = dealt.slice(next - (next % 7), next);
      expect(view.unseen).toEqual(TYPES.filter((t) => !used.includes(t)));
      expect(view.unseen).toContain(dealt[next]);
    }
  }
}, 30000);

it("builds a search that locks the first piece at the real time", () => {
  const { game, views } = watch(6);
  game.tick(1000);
  press(game, "hardDrop");
  const view = views[0];
  expect(toSearch(view, 400)).toEqual({
    board: toFast(view.board),
    current: view.current,
    hold: null,
    canHold: true,
    queue: view.queue,
    unseen: view.unseen,
    b2b: -1,
    combo: -1,
    incoming: [],
    now: 600,
    msPerPiece: 400,
    pieces: 0,
    openerPhase: 0,
    garbageCap: 8,
    multiplier: 1,
  });
});
