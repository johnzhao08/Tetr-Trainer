import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createRun } from "../src/core/drillRun";
import type { Outcome } from "../src/core/drillRun";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { emptyProgress, recordSession } from "../src/core/progress";
import type { Progress } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";
import { judge } from "../src/core/verdict";
import type { CoachReport } from "../src/ui/CoachSummary";
import { reportOf } from "../src/ui/useCoach";
import { DrillResults } from "../src/ui/DrillResults";
import { closed, visible, wordCount } from "./support/visible";

const noop = () => {};
/** The coach's report on blind drops, which stack up and bury gaps. */
function reportOn(id: string, pieces: number): CoachReport {
  const run = createRun(findDrill(id)!.drill, 3, defaultSettings());
  for (let n = 0; n < pieces; n++)
    for (const key of [...Array(n % 4).fill(n % 3 ? "left" : "right"), "hardDrop"] as const) {
      run.session.keyDown(key);
      run.session.keyUp(key);
    }
  for (const entry of run.coach.entries) entry.verdict = judge(entry.view, entry.placement, entry.msPerPiece);
  return reportOf(run.coach);
}
type Shown = { id?: string; rank?: "S"; progress?: Progress; metrics?: object; status?: DrillSession["status"]; end?: DrillSession["endReason"]; coach?: CoachReport; marks?: Partial<Outcome>; kept?: number[] };
function results({ id = "flat-stack", progress = emptyProgress(), metrics, status = "complete", end = "pieces", coach, marks, kept }: Shown = {}) {
  const { drill, stage } = findDrill(id)!;
  const session = new DrillSession(drill, 1, defaultSettings());
  session.status = status;
  session.endReason = end;
  if (metrics) session.metrics = () => metrics;
  return renderToString(createElement(DrillResults, {
    session, stage, before: [], rank: "S", coach, kept, restartKey: "R", onRetry: noop, onRetryFrom: noop,
    onStart: noop, onNext: noop, onGuide: noop, onPractise: () => "none" as const,
    outcome: { progress, priorBest: null, newBest: false, assisted: false, saved: true, ...marks },
  })).replace(/<!-- -->/g, "");
}
const flat = { lastingHoles: 3.2, wastedT: 0.5, plainClears: 0.4, app: 0.3, pps: 1.2 };

describe("the results at first glance", () => {
  const coach = reportOn("flat-stack", 12);

  it("are short, with one title and one main button", () => {
    expect(coach.summary.moments.length).toBeGreaterThan(1);
    const html = results({ metrics: flat, coach, kept: coach.summary.moments.map((m) => m.index) });
    // It was 330 words before.
    expect(wordCount(html)).toBeLessThan(120);
    expect(html.match(/<h2/g)).toHaveLength(1);
    expect(html.match(/button primary/g)).toHaveLength(1);
    expect(visible(html).match(/Retry from here/g)).toHaveLength(1);
  });

  it("set the run beside the goal", () => {
    const text = visible(results({ metrics: flat }));
    expect(text).toContain("Level 1 of 3");
    expect(text).toMatch(/Lasting holes per 100 3\.2 goal: 2 or less/);
    expect(text).toMatch(/Wasted T 50% goal: \d+% or less/);
    expect(text).toContain("The goal is an average of 3 runs: 0 played.");
    // The other numbers are there for who asks.
    expect(text).not.toContain("Plain clears");
    expect(closed(results({ metrics: flat }))).toContain("All numbers");
  });

  it("name how a run ended in the title, once", () => {
    const title = (shown: Shown) => results(shown).match(/<h2[^>]*>([^<]*)/)![1];
    expect(title({ status: "failed", end: "topOut" })).toBe("You topped out");
    expect(title({})).toBe("Drill complete");
    expect(visible(results({ status: "failed", end: "topOut" })).match(/topped out/g)).toHaveLength(1);
  });

  it("show the one mistake to fix, and count the others", () => {
    const html = results({ metrics: flat, coach });
    expect(visible(html)).toContain("Fix this next");
    const others = coach.summary.moments.length - 1;
    expect(closed(html)).toContain(`${others} more mistake${others === 1 ? "" : "s"}`);
  });

  it("wait for the coach before naming a mistake", () => {
    const html = results({ metrics: flat, coach: { ...coach, done: 8 } });
    expect(visible(html)).toContain("Checking your moves: 8 of 12");
    expect(visible(html)).not.toContain("Fix this next");
  });

  it("say once that the mistakes are saved", () => {
    const html = results({ coach, kept: coach.summary.moments.map((m) => m.index) });
    expect(html.match(/Your puzzles/g)).toHaveLength(1);
    expect(html).not.toContain("Practise this later");
  });

  it("always say when a run does not count", () => {
    expect(visible(results({ marks: { assisted: true } }))).toContain("this run is not counted");
    expect(visible(results({ marks: { peeked: true } }))).toContain("this run does not count");
    expect(visible(results({ marks: { saved: false } }))).toContain("progress was not saved");
  });

  it("show no goal as reached by a run with help", () => {
    const good = { lastingHoles: 1, wastedT: 0.3 };
    expect(results({ metrics: good })).toContain(">reached<");
    for (const marks of [{ assisted: true }, { peeked: true as const }])
      expect(results({ metrics: good, marks })).not.toContain(">reached<");
  });

  it("say that a match passed a level, besides who won it", () => {
    const won = recordSession(emptyProgress(), { id: "w", drillId: "spar", endedAt: 1, durationMs: 1, completed: true, metrics: { win: 1 } });
    const text = visible(results({ id: "spar", progress: won, metrics: { win: 1 }, end: "opponentKO" }));
    expect(text).toMatch(/^You won Level 1 passed/);
  });

  it("keep the best before this run", () => {
    expect(results({ id: "sprint-40", metrics: { timeMs: 55_000 }, marks: { priorBest: 60_000, newBest: true } })).toContain("Best before: 1:00.00.");
  });

  it("explain the other mistakes as soon as they are opened", () => {
    const [first, ...others] = [...results({ metrics: flat, coach }).matchAll(/class="coach-advice".*?<\/div><\/div>/gs)].map((m) => m[0].match(/<p/g)!.length);
    expect(first).toBe(3);
    expect(others.length).toBeGreaterThan(0);
    for (const n of others) expect(n).toBe(4);
  });

  it("show the key that plays again", () => {
    expect(results()).toMatch(/Retry drill<kbd>R<\/kbd>/);
  });

  it("make a passed level the title", () => {
    const passed = [1, 2, 3].reduce((p) => recordSession(p, {
      id: `f${p.sessions.length}`, drillId: "flat-stack", endedAt: p.sessions.length + 1, durationMs: 1, completed: true,
      metrics: { lastingHoles: 1, wastedT: 0.3 },
    }), emptyProgress());
    const html = results({ progress: passed, metrics: { lastingHoles: 1, wastedT: 0.3 } });
    expect(html).toMatch(/<h2[^>]*>Level 1 passed</);
    expect(html).toMatch(/button primary[^>]*>Next level: At speed/);
  });
});
