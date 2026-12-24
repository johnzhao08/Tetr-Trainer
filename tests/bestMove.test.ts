import { expect, it } from "vitest";
import { BestMoveHint } from "../src/core/bestHint";
import { CoachLog, followGame, FREEPLAY_KEPT } from "../src/core/coachLog";
import { emptyBoard, TYPES } from "../src/core/board";
import type { DrillDef } from "../src/core/drill";
import { createRun, finishRun } from "../src/core/drillRun";
import { Game } from "../src/core/game";
import { recentSkill } from "../src/core/level";
import { toSearch } from "../src/core/playerView";
import type { PlayerView } from "../src/core/playerView";
import {
  best, emptyProgress, evaluateGate, exportProgress, importProgress,
  loadProgress, recentAverage, recordSession,
} from "../src/core/progress";
import type { SessionRecord } from "../src/core/progress";
import { ACTIONS, defaultSettings, LABELS, normalizeSettings } from "../src/core/settings";
import type { Action } from "../src/core/settings";
import { trendSeries } from "../src/core/trends";
import { bestFrom } from "../src/core/verdict";

const press = (game: { keyDown(a: Action): void; keyUp(a: Action): void }, ...actions: Action[]) => {
  for (const action of actions) {
    game.keyDown(action);
    game.keyUp(action);
  }
};

const without = (changes: Record<string, string> = {}) => {
  const bindings: Record<string, string> = { ...defaultSettings().bindings, ...changes };
  delete bindings.bestMove;
  return normalizeSettings({ ...defaultSettings(), bindings }).bindings;
};

it("binds the best move to B by default", () => {
  expect(defaultSettings().bindings.bestMove).toBe("KeyB");
  expect(LABELS.bestMove).toBe("Show the best move");
});

it("adds the key to saved controls on the first free letter", () => {
  expect(without({ left: "KeyQ" })).toMatchObject({ left: "KeyQ", bestMove: "KeyB" });
  expect(without({ hold: "KeyB" })).toMatchObject({ hold: "KeyB", bestMove: "KeyH" });
  const taken = without({ hold: "KeyB", left: "KeyH", flip: "KeyA" });
  expect(taken).toMatchObject({ hold: "KeyB", left: "KeyH", bestMove: "KeyC" });
  expect(new Set(Object.values(taken)).size).toBe(ACTIONS.length);
});

it("still resets a corrupt key map", () => {
  expect(without({ left: "ArrowRight" })).toEqual(defaultSettings().bindings);
  expect(without({ left: "F5" })).toEqual(defaultSettings().bindings);
});

function locked(game: Game) {
  const views: PlayerView[] = [];
  game.listenToLocks(({ view }) => views.push(view));
  return views;
}

it("views the turn exactly as the lock will when no hold was used", () => {
  const game = new Game(4);
  press(game, "hardDrop");
  const views = locked(game);
  game.tick(300);
  const now = game.view()!;
  press(game, "hardDrop");
  expect(now).toEqual(views[0]);
  expect(Object.keys(now)).toEqual(Object.keys(views[0]));
});

it("views the piece in hand after a hold, without undoing it", () => {
  const game = new Game(4);
  const before = game.view()!;
  press(game, "hold");
  const after = game.view()!;
  expect(after.current).toBe(before.queue[0]);
  expect(after.hold).toBe(before.current);
  expect(after.queue[0]).toBe(before.queue[1]);
  expect(after.canHold).toBe(false);
  expect(toSearch(after, 500)).toMatchObject({ canHold: false, noHold: false });
  expect(toSearch(before, 500)).toMatchObject({ canHold: true, noHold: false });
});

it("still counts the bag right after a hold this turn", () => {
  const dealt = new Game(4); // The same seed without holds lists the pieces.
  const order = Array.from({ length: 40 }, () => {
    const { type } = dealt.state.active!;
    press(dealt, "hardDrop");
    dealt.state.board = emptyBoard();
    return type;
  });
  const game = new Game(4);
  for (let i = 0; i < 25; i++) {
    if (i % 3 === 0) press(game, "hold");
    const { hold, unseen } = game.view()!;
    const next = i + (hold ? 1 : 0) + 6;
    const used = order.slice(next - (next % 7), next);
    expect(unseen, `piece ${i}`).toEqual(TYPES.filter((t) => !used.includes(t)));
    press(game, "hardDrop");
    game.state.board = emptyBoard();
  }
});

it("says hold is forbidden when the rules forbid it", () => {
  const game = new Game(4);
  game.noHold = true;
  expect(game.view()!.canHold).toBe(false);
  expect(toSearch(game.view()!, 500)).toMatchObject({ canHold: false, noHold: true });
});

function asked(game = new Game(8)) {
  const hint = new BestMoveHint();
  const ticket = hint.press(game)!;
  const found = bestFrom(ticket.view, ticket.msPerPiece, { depth: 2, width: 2, moves: 2 })!;
  return { game, hint, ticket, found };
}

it("shows the answer for the turn that asked, and hides it on a second press", () => {
  const { game, hint, ticket, found } = asked();
  expect(hint.answer(game.state, ticket, found)).toBe(true);
  expect(hint.visible(game.state)).toBe(found);
  expect(hint.press(game)).toBeNull();
  expect(hint.visible(game.state)).toBeNull();
});

it("drops an answer that was cancelled by a second press", () => {
  const { game, hint, ticket, found } = asked();
  hint.press(game);
  expect(hint.answer(game.state, ticket, found)).toBe(false);
});

const changes: [string, (game: Game) => void][] = [
  ["lock", (g) => press(g, "hardDrop")],
  ["undo", (g) => g.undo()],
  ["undo and drop again", (g) => { g.undo(); press(g, "hardDrop"); }],
  ["retry from an earlier piece", (g) => g.rewindTo(0)],
  ["restart", (g) => g.restart(9)],
  ["pause", (g) => g.pause()],
  ["a hold the answer did not ask for", (g) => press(g, "hold")],
];

it.each(changes)("drops the answer and hides the hint on %s", (_, change) => {
  const start = () => {
    const game = new Game(8);
    press(game, "hardDrop");
    return game;
  };
  const late = asked(start());
  change(late.game);
  expect(late.hint.answer(late.game.state, late.ticket, { ...late.found, move: { ...late.found.move, held: false } })).toBe(false);
  const shown = asked(start());
  shown.hint.answer(shown.game.state, shown.ticket, { ...shown.found, move: { ...shown.found.move, held: false } });
  change(shown.game);
  expect(shown.hint.visible(shown.game.state)).toBeNull();
});

it("stays through the hold it asked for, and stops asking for it", () => {
  const { game, hint, ticket, found } = asked();
  const held = { ...found, move: { ...found.move, held: true } };
  hint.answer(game.state, ticket, held);
  expect(hint.visible(game.state)).toBe(held);
  press(game, "hold");
  expect(hint.visible(game.state)).toEqual({ ...found, move: { ...found.move, held: false } });
});

it("forgets a question once the game is paused, even after resuming", () => {
  const { game, hint, ticket, found } = asked();
  game.pause();
  hint.sync(game.state);
  game.resume();
  expect(hint.answer(game.state, ticket, found)).toBe(false);
});

it("asks nothing while paused", () => {
  const game = new Game(8);
  game.pause();
  expect(new BestMoveHint().press(game)).toBeNull();
});

const record = (id: string, extra: Partial<SessionRecord> = {}): SessionRecord => ({
  id, drillId: "d", endedAt: Number(id), durationMs: 10, completed: true,
  metrics: { pps: 1, app: 0.2 }, ...extra,
});

it("keeps the mark through save, export and import", () => {
  const saved = recordSession(emptyProgress(), record("1", { assisted: true }));
  expect(saved.sessions[0].assisted).toBe(true);
  expect(importProgress(exportProgress(saved))!.sessions[0].assisted).toBe(true);
  const loaded = loadProgress({ getItem: () => JSON.stringify(saved) });
  expect(loaded.sessions[0].assisted).toBe(true);
  for (const bad of [false, 1, "true", null]) {
    const p = importProgress(JSON.stringify({ version: 1, sessions: [{ ...record("1"), assisted: bad }] }))!;
    expect(p.sessions).toHaveLength(1);
    expect(p.sessions[0]).not.toHaveProperty("assisted");
  }
});

it("leaves assisted runs out of gates, bests, averages, ranks and trends", () => {
  let p = recordSession(emptyProgress(), record("1"));
  p = recordSession(p, record("2", { assisted: true, metrics: { pps: 3, app: 0.8 } }));
  const gate = { drillId: "d", metric: "app" as const, target: 0.5, over: "best" as const };
  expect(evaluateGate(p, gate)).toMatchObject({ value: 0.2, met: false });
  expect(evaluateGate(p, { ...gate, over: { recent: 2 } }).value).toBeNull();
  expect(best(p, "d", "app")).toBe(0.2);
  expect(best(p, "d", "app", { completedOnly: true })).toBe(0.2);
  expect(recentAverage(p, "d", "app", 2)).toBe(0.2);
  expect(recentSkill(p)).toEqual({ pps: 1, app: 0.2, runs: 1 });
  expect(trendSeries(p).drills[0].count).toBe(1);
  // An imported file can hold one that also says it was completed.
  for (const id of ["3", "4"]) p = recordSession(p, record(id, { assisted: true, completed: true }));
  expect(recentAverage(p, "d", "app", 2)).toBe(0.2);
});

it("takes no average from a run that is only kept as the best", () => {
  const p = importProgress(JSON.stringify({ version: 1, sessions: [{ ...record("1"), old: true }, record("2", { metrics: { app: 0.4 } })] }))!;
  expect(recentAverage(p, "d", "app", 2)).toBe(0.4);
});

const def: DrillDef = {
  id: "t", title: "t", summary: "t", why: "t", how: [],
  end: { pieces: 2 }, primary: "pieces", metrics: ["pieces"],
};
function finished(change: (run: ReturnType<typeof createRun>) => void) {
  const run = createRun(def, 1, defaultSettings());
  change(run);
  press(run.controller, "hardDrop", "hardDrop");
  let raw: string | null = null;
  const store = { getItem: () => raw, setItem: (_: string, v: string) => void (raw = v) };
  const out = finishRun(store, run, "1", 1);
  return { out, saved: out.progress.sessions[0] };
}

it("marks a run that looked at the best move, even after an undo", () => {
  const { out, saved } = finished((run) => {
    run.peeked = true;
    press(run.controller, "hardDrop");
    run.controller.undo();
  });
  expect(out.peeked).toBe(true);
  expect(saved).toMatchObject({ assisted: true, completed: false });
});

it("marks an undone run the same way and leaves a clean one alone", () => {
  const undone = finished((run) => {
    press(run.controller, "hardDrop");
    run.controller.undo();
  });
  expect(undone.saved.assisted).toBe(true);
  expect(undone.out.peeked).toBeUndefined();
  expect(finished(() => {}).saved).not.toHaveProperty("assisted");
});

it("starts a restarted run clean", () => {
  const { saved } = finished((run) => {
    run.peeked = true;
    run.controller.restart(1);
  });
  expect(saved).not.toHaveProperty("assisted");
});

it("keeps only the newest placements of a long game, and follows undo and restart", () => {
  const game = new Game(2);
  const log = new CoachLog(FREEPLAY_KEPT);
  const stop = followGame(log, game);
  const drop = () => {
    press(game, "hardDrop");
    game.state.board = emptyBoard();
  };
  for (let i = 0; i < 305; i++) drop();
  const indexes = () => log.entries.map((e) => e.placement.index);
  expect(FREEPLAY_KEPT).toBe(300);
  expect(indexes()).toHaveLength(300);
  expect([indexes()[0], indexes().at(-1)]).toEqual([5, 304]);
  const last = log.entries.at(-1)!;
  log.settle(last, null);
  expect(last.verdict).toBeNull();
  // At once: a paused screen does not draw again to catch up.
  game.undo();
  expect(indexes().at(-1)).toBe(303);
  game.restart(3);
  log.truncate(game.state.pieces);
  expect(log.entries).toEqual([]);
  stop();
  drop();
  expect(log.entries).toEqual([]);
});
