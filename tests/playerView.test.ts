import { expect, it } from "vitest";
import { emptyBoard, TYPES } from "../src/core/board";
import type { Tetromino } from "../src/core/board";
import { toFast } from "../src/core/fastBoard";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { FinesseDrill } from "../src/core/finesseDrill";
import { Game } from "../src/core/game";
import { defaultOptions, FLAT_RAMP } from "../src/core/incoming";
import { PuzzleSession } from "../src/core/puzzle";
import { ScenarioDrill } from "../src/core/scenario";
import { defaultSettings } from "../src/core/settings";
import type { Action } from "../src/core/settings";
import { toSearch } from "../src/core/playerView";
import type { PlayerView } from "../src/core/playerView";
import { TSpinDrill } from "../src/core/tSpinDrill";
import { VisionGame } from "../src/core/visionGame";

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

const puzzleGame = (queue: string, allowHold = true) =>
  new PuzzleSession({
    id: "t", title: "t", themes: [], prompt: "", hint: "", explanation: "",
    position: { rows: [], queue: [...queue] as Tetromino[] },
    goal: { kind: "clear", lines: 4 }, pieceLimit: 9, allowHold,
  } as never, 42, defaultSettings()).game;
/** The view of the first turn in a puzzle with a fixed queue. */
const puzzleView = (queue: string, allowHold = true) =>
  firstView(puzzleGame(queue, allowHold));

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

/** The view as `game` drops its first piece. */
function firstView(game: Game) {
  let seen!: PlayerView;
  game.listenToLocks(({ view }) => (seen = view));
  press(game, "hardDrop");
  return seen;
}

it("tells only what the player could count, whatever is hidden", () => {
  // The two games show the same six pieces but would deal different ones next.
  const [a, b] = [8, 41].map((seed) =>
    firstView(new VisionGame(seed, defaultSettings(), emptyBoard(), ["T"], 9)));
  expect(a.queue.join("")).toBe("ISLZO");
  // The T was put there by hand, so the pieces shown are not one whole bag.
  expect([a.unseen, b]).toEqual([TYPES, a]);
  const swapped = (at: number, type: Tetromino) => {
    const game = new Game(8);
    game.state.queue[at] = type;
    return firstView(game);
  };
  const plain = firstView(new Game(8));
  expect(swapped(5, "O")).toEqual(plain); // Out of sight.
  // Two of a type among six pieces is no bag, so nothing can be counted.
  expect(swapped(0, plain.queue[1]).unseen).toEqual(TYPES);
});

it("knows when the rules forbid hold", () => {
  expect(puzzleView("OLJTZIS").canHold).toBe(true);
  expect(puzzleView("OLJTZIS", false).canHold).toBe(false);
  const drill = findDrill("no-hold-40l")!.drill;
  const session = new DrillSession(drill, 8, defaultSettings());
  expect(session.game.state.canHold).toBe(false);
  expect(firstView(session.game).canHold).toBe(false);
  session.restart();
  expect(firstView(session.game).canHold).toBe(false);
  const vision = new VisionGame(8, defaultSettings(), emptyBoard(), ["T"], 9);
  vision.noHold = true;
  expect(firstView(vision).canHold).toBe(false);
  const { game, views } = watch(9);
  press(game, "hold", "hardDrop");
  expect(views[0].canHold).toBe(true); // Used this turn, not forbidden.
});

it("refuses hold in a game that forbids it", () => {
  const game = new Game(8);
  game.noHold = true;
  const before = start(game);
  press(game, "hold");
  expect(start(game)).toEqual(before);
  const next = { type: game.state.queue[0], x: 3, y: -1, rotation: 0 } as const;
  expect(game.placeAt(next, true, null)).toBe(false);
  expect(start(game)).toEqual(before);
  // The same placement is fine where hold is allowed.
  expect(new Game(8).placeAt(next, true, null)).toBe(true);
});

it("counts nothing from a match start, through undo and restart", () => {
  const rows = "XXXX.XXXXX";
  const game = new Game(5, defaultSettings(), {
    start: { rows, queue: "TIOSZ", hold: "L", b2b: 2, combo: -1 },
  });
  const views: PlayerView[] = [];
  game.listenToLocks(({ view }) => views.push(view));
  const all = () => expect(views.at(-1)!.unseen).toEqual(TYPES);
  for (let i = 0; i < 9; i++) {
    press(game, "hardDrop");
    all();
    game.state.board = emptyBoard();
  }
  game.undo();
  press(game, "hardDrop");
  expect(views.at(-1)).toMatchObject(views[8]);
  all();
  game.restart(5);
  press(game, "hardDrop");
  expect(views.at(-1)).toMatchObject({ ...views[0], lockedAt: 0 });
  all();
});

/** Every view of `game` from here on. */
function viewsOf(game: Game) {
  const views: PlayerView[] = [];
  game.listenToLocks(({ view }) => views.push(view));
  return views;
}

it("keeps hold forbidden after any kind of lock", () => {
  const scenario = (allowHold: boolean) => new ScenarioDrill(42, defaultSettings(),
    { goals: [{ kind: "clear", lines: 4 }], queue: [..."OLJTZIS"], allowHold } as never);
  for (const make of [(on: boolean) => puzzleGame("OLJTZIS", on), scenario])
    for (const allowed of [false, true]) {
      const game = make(allowed);
      const views = viewsOf(game);
      // Placed directly, not through a key press.
      expect(game.placeAt({ type: "O", x: 3, y: 0, rotation: 0 }, false, null)).toBe(true);
      expect(game.state.canHold).toBe(allowed);
      press(game, "hardDrop");
      expect(views.map((v) => [v.current, v.canHold])).toEqual([["O", allowed], ["L", allowed]]);
      expect(game.placeAt({ type: "T", x: 3, y: 3, rotation: 0 }, true, null)).toBe(allowed);
    }
  const falling = scenario(false);
  const views = viewsOf(falling);
  falling.setOptions({ gravity: 20, lockDelayMs: 0 });
  falling.tick(500);
  expect(views.length).toBeGreaterThan(1);
  expect(views.some((v) => v.canHold)).toBe(false);
});

it("knows the rows a dig drill still pushes in", () => {
  const cheese = { rows: 4, total: 10, messiness: 0.5 };
  const { game, views } = { game: new Game(8, defaultSettings(), { cheese }), views: [] as PlayerView[] };
  game.listenToLocks(({ view }) => views.push(view));
  drop(game);
  expect(views[0].cheese).toEqual({ rows: 4, left: 6 });
  expect(toSearch(views[0], 500).cheese).toEqual({ rows: 4, left: 6 });
  expect(firstView(new Game(8)).cheese).toBeUndefined();
});

it("shows only the previews the mode shows", () => {
  // Both show Z then JLI; what follows differs and stays unknown.
  const [a, b] = [76, 80].map((seed) => firstView(new FinesseDrill(seed)));
  expect(a).toMatchObject({ current: "Z", queue: ["J", "L", "I"], unseen: ["O", "S", "T"], canHold: false });
  expect(b).toEqual(a);
  for (const step of [1, 2] as const)
    expect(firstView(new TSpinDrill(3, defaultSettings(), step)))
      .toMatchObject({ queue: [], canHold: false });
  expect(firstView(new TSpinDrill(3, defaultSettings(), 4)).queue).toHaveLength(5);
});

it("never counts a bag again after an impossible one", () => {
  // Two O pieces in the first seven. The second bag looks fine: only T is left.
  const { game, views } = watch(5);
  game.state.queue[0] = game.state.active!.type;
  for (let i = 0; i < 8; i++) drop(game);
  expect(game.log.slice(0, 7).map((p) => p.type).join("")).toBe("OOILJZS");
  expect(views[7]).toMatchObject({ current: "O", queue: [..."JZISL"], unseen: TYPES });
});

it("follows a change of the hold rule through an undo", () => {
  for (const before of [true, false]) {
    const { game, views } = watch(6);
    game.noHold = before;
    drop(game);
    game.noHold = !before;
    game.undo();
    drop(game);
    expect(views[1].canHold).toBe(before);
    game.undo();
    press(game, "hold");
    expect(game.state.usedHold).toBe(before);
  }
});
