import { expect, it } from "vitest";
import { emptyBoard, TYPES } from "../src/core/board";
import type { Tetromino } from "../src/core/board";
import { toFast } from "../src/core/fastBoard";
import { Game } from "../src/core/game";
import { defaultOptions, FLAT_RAMP } from "../src/core/incoming";
import { PuzzleSession } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import type { Action } from "../src/core/settings";
import { toSearch } from "../src/core/playerView";
import type { PlayerView } from "../src/core/playerView";

function watch(seed: number) {
  const game = new Game(seed);
  const views: PlayerView[] = [];
  game.listenToLocks(({ view }) => views.push(view));
  return { game, views };
}
const press = (game: Game, ...actions: Action[]) => {
  for (const action of actions) {
    game.keyDown(action);
    game.keyUp(action);
  }
};
/** Drop the piece, then clear the board so a long game never tops out. */
const drop = (game: Game) => {
  press(game, "hardDrop");
  game.state.board = emptyBoard();
};
const start = ({ state }: Game) =>
  ({ current: state.active!.type, hold: state.hold, queue: state.queue.slice(0, 5) });

it("shows the turn as it began, with five previews", () => {
  const { game, views } = watch(1);
  const turn = start(game);
  game.tick(250);
  press(game, "hardDrop");
  expect(views[0]).toMatchObject({
    ...turn, board: emptyBoard(), b2b: -1, combo: -1, incoming: [],
    lockedAt: 250, pieces: 0, openerPhase: 0, garbageCap: 8, canHold: true,
    ramp: { ...FLAT_RAMP, garbageMarginMs: defaultOptions().garbageMarginMs },
  });
  expect(views[0].queue).toHaveLength(5);
});

it("undoes a hold from an empty slot in the view", () => {
  const { game, views } = watch(2);
  const turn = start(game);
  press(game, "hold", "hardDrop");
  expect(game.log[0].held).toBe(true);
  expect(views[0]).toMatchObject(turn);
  expect(views[0].hold).toBeNull();
});

it("undoes a hold from a full slot in the view", () => {
  const { game, views } = watch(3);
  press(game, "hold", "hardDrop");
  const turn = start(game);
  expect(turn.hold).not.toBeNull();
  press(game, "hold", "hardDrop");
  expect(views[1]).toMatchObject(turn);
});

it("gives the same view again after an undo", () => {
  for (const fullHold of [false, true]) {
    const { game, views } = watch(4);
    if (fullHold) press(game, "hold", "hardDrop");
    press(game, "hold", "hardDrop");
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
  const { current, queue, unseen } = view;
  expect(toSearch(view, 400)).toEqual({
    board: toFast(view.board), current, hold: null, canHold: true, queue,
    unseen, b2b: -1, combo: -1, incoming: [], lockAt: 1000, msPerPiece: 400,
    pieces: 0, openerPhase: 0, garbageCap: 8, ramp: view.ramp, noHold: false,
  });
  expect(toSearch({ ...view, canHold: false }, 400))
    .toMatchObject({ canHold: false, noHold: true });
});

/** The view of the first turn in a puzzle with a fixed queue. */
function puzzleView(queue: string, allowHold = true) {
  const session = new PuzzleSession({
    id: "t", title: "t", themes: [], prompt: "", hint: "", explanation: "",
    position: { rows: [], queue: [...queue] as Tetromino[] },
    goal: { kind: "clear", lines: 4 }, pieceLimit: 9, allowHold,
  } as never, 42, defaultSettings());
  let seen!: PlayerView;
  session.game.listenToLocks(({ view }) => (seen = view));
  press(session.game, "hardDrop");
  return seen;
}

it("does not reveal what a fixed queue holds after the previews", () => {
  // Seven pieces that look like one bag, and seven that do not.
  for (const queue of ["OLJTZIS", "OLJTZII"])
    expect(puzzleView(queue).unseen).toEqual(TYPES);
  // Counting works again in an ordinary game, also after an undo.
  const { game, views } = watch(8);
  drop(game);
  game.undo();
  drop(game);
  expect(views[1].unseen).toHaveLength(1);
  expect(views[1].unseen).toEqual(views[0].unseen);
});

it("knows when the rules forbid hold", () => {
  expect(puzzleView("OLJTZIS").canHold).toBe(true);
  expect(puzzleView("OLJTZIS", false).canHold).toBe(false);
  const { game, views } = watch(9);
  press(game, "hold", "hardDrop");
  expect(views[0].canHold).toBe(true); // Used this turn, not forbidden.
});
