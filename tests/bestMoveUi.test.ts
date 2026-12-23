import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { CoachLog } from "../src/core/coachLog";
import { STAGES } from "../src/core/curriculum";
import type { Outcome } from "../src/core/drillRun";
import { DrillSession } from "../src/core/drillSession";
import { Game } from "../src/core/game";
import { emptyProgress } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";
import { bestFrom } from "../src/core/verdict";
import { BestMoveText } from "../src/ui/BestMoveText";
import { BoardCanvas } from "../src/ui/BoardCanvas";
import { DrillIntro } from "../src/ui/DrillIntro";
import { DrillResults } from "../src/ui/DrillResults";
import { FreeplayScreen } from "../src/ui/FreeplayScreen";

const noop = () => {};
const html = (node: ReturnType<typeof createElement>) =>
  renderToString(node).replace(/<!-- -->/g, "");
const game = new Game(5);
const found = bestFrom(game.view()!, 500, { depth: 2, width: 2, moves: 2 })!;
const stacking = STAGES.find((s) => s.id === "clean-stacking")!;
const drill = (id: string) => stacking.drills.find((d) => d.id === id)!;

it("says the best move in one sentence, or nothing", () => {
  const out = html(createElement(BestMoveText, { best: found }));
  expect(out).toMatch(/>(Put|Spin|Hold)[^<]*\.</);
  expect(out).toContain('role="status"');
  expect(html(createElement(BestMoveText, { best: null }))).not.toMatch(/Put|Spin|Hold/);
});

it("draws the board with and without the outline", () => {
  const board = (hint?: typeof found.move.piece) =>
    html(createElement(BoardCanvas, { board: game.state.board, active: game.state.active, paused: false, hint }));
  expect(board(found.move.piece)).toContain("Best move outlined.");
  expect(board()).not.toContain("Best move outlined.");
});

const results = (marks: Partial<Outcome>) => {
  const session = new DrillSession(drill("clean-100"), 1, defaultSettings());
  session.status = "complete";
  const outcome: Outcome = { progress: emptyProgress(), priorBest: null,
    newBest: false, assisted: false, saved: true, ...marks };
  return html(createElement(DrillResults, {
    session, stage: stacking, outcome, before: [],
    onRetry: noop, onRetryFrom: noop, onPractise: () => "saved" as const, onHome: noop,
  }));
};

it("says a run that looked at the best move does not count", () => {
  const line = "You looked at the best move, so this run does not count toward your goals.";
  expect(results({ peeked: true })).toContain(line);
  expect(results({})).not.toContain(line);
});

it("lists the key on the intro only where the coach applies", () => {
  const intro = (id: string) => html(createElement(DrillIntro, {
    def: drill(id), stage: stacking, progress: emptyProgress(), active: false,
    bestKey: "B", onStart: noop,
  }));
  expect(intro("clean-100")).toContain("<kbd>B</kbd>");
  expect(intro("quads-40l")).not.toContain("<kbd>B</kbd>");
});

const freeplay = (session: Game) => html(createElement(FreeplayScreen, {
  session, coachLog: new CoachLog(300), pressure: "off" as const,
  onPressure: noop, onHome: noop,
}));

it("offers the coach in freeplay and shows it after a game over", () => {
  const playing = freeplay(new Game(5));
  expect(playing).toContain("What did I miss?");
  expect(playing).toContain("show the best move");
  expect(playing).not.toContain("coach-summary");
  const over = new Game(5);
  over.state.status = "over";
  expect(freeplay(over)).toContain("coach-summary");
});
