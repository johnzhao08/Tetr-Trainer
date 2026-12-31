import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { summarize } from "../src/core/coachSummary";
import { STAGES } from "../src/core/curriculum";
import type { Outcome } from "../src/core/drillRun";
import { DrillSession } from "../src/core/drillSession";
import { Game } from "../src/core/game";
import { defaultOptions } from "../src/core/incoming";
import { playerView, toSearch } from "../src/core/playerView";
import { emptyProgress } from "../src/core/progress";
import { searchLines } from "../src/core/search";
import { defaultSettings } from "../src/core/settings";
import type { Verdict } from "../src/core/verdict";
import { CoachSummary, LineViewer } from "../src/ui/CoachSummary";
import type { CoachReport } from "../src/ui/CoachSummary";
import { DrillGoal } from "../src/ui/DrillHud";
import { DrillResults } from "../src/ui/DrillResults";

const noop = () => {};
const html = (node: ReturnType<typeof createElement>) =>
  renderToString(node).replace(/<!-- -->/g, "");
const game = new Game(5);
const view = playerView(game.state, [], 0, defaultOptions(), game);
const line = searchLines(toSearch(view, 500), { depth: 2, width: 2, moves: 2 }).lines[0];
const tsd = { ...line.moves[1], piece: { type: "T", x: 4, y: 0, rotation: 2 },
  spin: "full", lines: 2, attack: 4 } as const;
const verdict: Verdict = {
  index: 0, loss: 3, missed: 0, own: 0, best: { ...line, moves: [line.moves[0], tsd] }, good: [line.moves[0]], mine: line, more: false, tucked: false, row: null,
  yours: { tucked: false, row: null },
  facts: [{ kind: "wastedT", at: 1, kept: false }],
};
const report = (done: number, total: number, list: Verdict[]): CoachReport =>
  ({ done, total, summary: summarize(list), views: list.map(() => view) });
const coach = (r: CoachReport) => html(createElement(CoachSummary, {
  coach: r, onRetryFrom: noop, onPractise: () => "saved" as const,
}));

it("says how far it is while it reads", () => {
  const out = coach(report(40, 100, []));
  expect(out).toContain(">Coach</h3>");
  expect(out).toContain("Checking your moves: 40 of 100");
  expect(out).not.toContain("No clear mistakes");
  expect(out).not.toContain("Fix this next");
});

it("says so when there is nothing to fix", () => {
  const out = coach(report(1, 1, [{ ...verdict, loss: 0, facts: [] }]));
  expect(out).toContain("No clear mistakes in this run.");
  expect(out).not.toContain("Checking your moves");
  expect(out).not.toContain("Fix this next");
});

it("puts the next rank's numbers beside the run", () => {
  const facts: Verdict["facts"] = [{ kind: "buriedHole", rows: 2, before: 1, best: 1, cleared: 0 }];
  const list = Array.from({ length: 40 }, (_, index) => ({ ...verdict, facts, index }));
  const out = html(createElement(CoachSummary, { coach: report(40, 40, list), rank: "B" }));
  expect(out).toContain("In real matches, A rank players do that on about");
  expect(out).toContain("A rank players: about 3 per 100 pieces. You: 25.");
  expect(coach(report(40, 40, list))).not.toContain("rank players");
});

it("sets a run without mistakes beside the next rank too", () => {
  const list = Array.from({ length: 100 }, (_, index) => ({ ...verdict, loss: 0, facts: [], index }));
  expect(html(createElement(CoachSummary, { coach: report(100, 100, list), rank: "B" }))).toContain("In real matches, A rank players");
});

it("shows the mistake to fix with both boards and what to do instead", () => {
  const out = coach(report(1, 1, [verdict]));
  expect(out).toContain("Fix this next");
  expect(out).toContain("T pieces used without a clearing spin, 1 time.");
  expect(out).toContain("T pieces used without a clearing spin: 1 time<");
  expect(out).toContain("Hold the T");
  expect(out).toContain("Piece 1");
  expect(out).toContain('aria-label="You, piece 1"');
  expect(out).toContain('aria-label="Better, piece 1"');
  expect(out).toMatch(/You (used|spun) the T/);
  expect(out).toMatch(/<strong>(Put|Spin|Hold)/);
  for (const label of ["Show the moves", "Retry from here", "Practise this later"])
    expect(out).toContain(label);
  // Why it is better comes with the moves.
  expect(out).not.toContain("The best plan found");
});

it("opens a line at its first move", () => {
  const out = html(createElement(LineViewer, { view, line }));
  expect(out).toContain(`Move 1 of ${line.moves.length}`);
  expect(out).toMatch(/<button[^>]*disabled[^>]*>Previous/);
  expect(out).toContain("Next");
});

const results = (stageId: string, drillId: string, play: (session: DrillSession) => void = () => {}) => {
  const stage = STAGES.find((s) => s.id === stageId)!;
  const session = new DrillSession(
    stage.drills.find((d) => d.id === drillId)!, 1, defaultSettings());
  play(session);
  session.status = "complete";
  const outcome: Outcome = { progress: emptyProgress(), priorBest: null,
    newBest: false, assisted: false, saved: true };
  return html(createElement(DrillResults, {
    session, stage, outcome, before: [], coach: report(1, 1, [verdict]),
    onRetry: noop, onRetryFrom: noop, onPractise: () => "saved" as const,
  }));
};

const OLD = /Placement quality|Key moments|Blunder|Inaccuracy/;

it("shows the coach's summary where its advice fits the rules", () => {
  for (const id of ["clean-100", "no-hold-40l"]) {
    const out = results("clean-stacking", id);
    expect(out).toContain("Fix this next");
    expect(out).toContain("Practise this later");
    expect(out).not.toMatch(OLD);
    expect(out).not.toContain("Rule breaks");
  }
});

it("lists broken rules, beside the coach or in its place", () => {
  const hold = results("clean-stacking", "no-hold-40l", (s) => s.keyDown("hold"));
  expect(hold).toContain("Fix this next");
  expect(hold).toContain("Rule breaks");
  expect(hold).toContain("Used hold in a no-hold drill");
  const quads = results("clean-stacking", "quads-40l", (s) =>
    void s.violations.push({ index: 3, kind: "non-quad", reason: "Cleared 2 lines without a quad" }));
  for (const text of ["Rule breaks", "Piece 4", "Cleared 2 lines without a quad", "Retry from here"])
    expect(quads).toContain(text);
  expect(quads).not.toMatch(OLD);
  expect(quads).not.toMatch(/Fix this next|Practise this later/);
  expect(results("clean-stacking", "quads-40l")).toContain("You broke no rule.");
});

it("does not say to hold where hold is not allowed", () => {
  const tip = (canHold: boolean) => coach({ ...report(1, 1, [verdict]), views: [{ ...view, canHold }] });
  expect(tip(true)).toContain("Hold the T until");
  expect(tip(false)).not.toContain("Hold the T");
  expect(tip(false)).toContain("Make a spin slot before the T comes");
});

it("stays silent during play", () => {
  const stage = STAGES.find((s) => s.id === "clean-stacking")!;
  const session = new DrillSession(
    stage.drills.find((d) => d.id === "clean-100")!, 1, defaultSettings());
  session.keyDown("hardDrop");
  const out = html(createElement(DrillGoal, { session, state: session.game.state, stage }));
  expect(out).not.toContain("coach-");
});
