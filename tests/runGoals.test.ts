import { describe, expect, it } from "vitest";
import { summarize } from "../src/core/coachSummary";
import { emptyProgress, recordSession } from "../src/core/progress";
import type { Gate, MetricId, Progress } from "../src/core/progress";
import { fixNext, goalRows, spanLine } from "../src/core/runGoals";
import type { Verdict } from "../src/core/verdict";

const holes: Gate = { drillId: "flat-stack", metric: "lastingHoles", target: 2, over: { recent: 3 } };
const wasted: Gate = { drillId: "flat-stack", metric: "wastedT", target: 0.79, over: { recent: 3 } };
const add = (p: Progress, metrics: Partial<Record<MetricId, number>>, drillId = "flat-stack") =>
  recordSession(p, { id: `r${p.sessions.length}`, drillId, endedAt: p.sessions.length + 1, durationMs: 1, completed: true, metrics });

describe("goalRows", () => {
  it("sets the run beside each goal", () => {
    expect(goalRows([holes, wasted], { lastingHoles: 3.2, wastedT: 0.5 }, true)).toEqual([
      { label: "Lasting holes per 100", run: "3.2", goal: "2 or less", met: false },
      { label: "Wasted T", run: "50%", goal: "79% or less", met: true },
    ]);
    expect(goalRows([{ drillId: "x", metric: "app", target: 0.5, over: "best" }], { app: 0.61 }, true)[0])
      .toMatchObject({ run: "0.61", goal: "0.5 or more", met: true });
    expect(goalRows([{ drillId: "sprint-40", metric: "timeMs", target: 53_000, over: "best" }], { timeMs: 61_230 }, true)[0])
      .toMatchObject({ run: "1:01.23", goal: "0:53 or less", met: false });
    // Only digits after a point may go.
    expect(goalRows([{ drillId: "x", metric: "proAttack", target: 1, over: "best" }], { proAttack: 1 }, true)[0].goal).toBe("100% or more");
  });

  it("asks for the speed too where slower runs do not count", () => {
    expect(goalRows([{ ...holes, minPps: 1.6 }, { ...wasted, minPps: 1.6 }], { lastingHoles: 1, wastedT: 0.5, pps: 1.42 }, true).at(-1))
      .toEqual({ label: "PPS", run: "1.42", goal: "1.6 or more", met: false });
  });

  it("never shows a missed goal as if it was reached", () => {
    expect(goalRows([holes], { lastingHoles: 2.04 }, true)[0]).toMatchObject({ run: "just over 2", met: false });
    expect(goalRows([{ drillId: "x", metric: "app", target: 0.5, over: "best" }], { app: 0.499 }, true)[0].run).toBe("just under 0.5");
  });

  it("says so when there is no number, and what a failed run counts as", () => {
    expect(goalRows([holes], {}, false)[0]).toMatchObject({ run: "not measured", met: false });
    const pro: Gate = { drillId: "match-dig", metric: "vsPro", target: 1.5, over: { recent: 5 }, failedAs: 3 };
    expect(goalRows([pro], {}, false)[0]).toMatchObject({ run: "failed, counts as 3x", goal: "1.5x or less", met: false });
    // A failed run can still have a number, which is not the one that counts.
    expect(goalRows([{ ...pro, metric: "proAttack", target: 0.6, failedAs: 0 }], { proAttack: 0.7 }, false)[0])
      .toMatchObject({ run: "failed, counts as 0%", met: false });
  });

  it("reaches no goal with a run that does not count", () => {
    const time: Gate = { drillId: "quads-40l", metric: "timeMs", target: 90_000, over: "best", requireZero: ["violations"] };
    // Eight seconds until it failed is no time for forty lines.
    expect(goalRows([time], { timeMs: 8_560, violations: 3 }, false)).toEqual([
      { label: "Time", run: "not finished", goal: "1:30 or less", met: false },
      { label: "Rule breaks", run: "3", goal: "none", met: false },
    ]);
    expect(goalRows([time], { timeMs: 80_000, violations: 1 }, true).map((r) => r.met)).toEqual([false, false]);
    expect(goalRows([time], { timeMs: 80_000, violations: 0 }, true)).toMatchObject([{ label: "Time", met: true }]);
    expect(goalRows([holes], { lastingHoles: 0 }, false)[0]).toMatchObject({ run: "0", met: false });
    // A lost match counts where the goal says so.
    expect(goalRows([{ ...holes, countLosses: true }], { lastingHoles: 0 }, false)[0].met).toBe(true);
  });

  it("leaves a win to the title", () => {
    expect(goalRows([{ drillId: "spar", metric: "win", target: 1, over: "best" }], { win: 1 }, true)).toEqual([]);
  });
});

describe("spanLine", () => {
  const run = { lastingHoles: 2.8, wastedT: 0.84 };
  it("counts the runs an average still needs, then gives it", () => {
    const one = add(emptyProgress(), run);
    expect(spanLine([holes, wasted], emptyProgress())).toBe("The goal is an average of 3 runs: 0 played.");
    expect(spanLine([holes, wasted], one)).toBe("The goal is an average of 3 runs: 1 played.");
    expect(spanLine([holes, wasted], add(add(one, run), run))).toBe("Average of your last 3 runs: 2.8 and 84%.");
  });
  it("gives the best for a goal one run can reach", () => {
    const gate: Gate = { drillId: "flat-stack", metric: "timeMs", target: 53_000, over: "best" };
    expect(spanLine([gate], emptyProgress())).toBeNull();
    expect(spanLine([gate], add(emptyProgress(), { timeMs: 60_000 }))).toBe("Your best: 1:00.");
  });
  it("counts wins as matches", () => {
    const gate: Gate = { drillId: "spar", metric: "win", target: 0.6, over: { recent: 5 } };
    const played = (...wins: number[]) => wins.reduce((p, win) => add(p, { win }, "spar"), emptyProgress());
    expect(spanLine([gate], played(1, 0))).toBe("Goal: win 3 of your last 5 matches. 2 played.");
    expect(spanLine([gate], played(1, 0, 1, 0, 0))).toBe("Goal: win 3 of your last 5 matches. You won 2.");
    expect(spanLine([{ ...gate, target: 1, over: "best" }], emptyProgress())).toBeNull();
    expect(spanLine([{ ...gate, target: 1, over: "best" }], played(1))).toBeNull();
  });
});

describe("fixNext", () => {
  const moment = (index: number, kind: string, loss: number) =>
    ({ index, loss, missed: 1, facts: [{ kind }], best: { moves: [] } }) as unknown as Verdict;
  it("is the worst case of what went wrong most often", () => {
    const summary = summarize([moment(0, "hole", 2), moment(10, "hole", 5), moment(20, "topOut", 90), moment(30, "hole", 3)]);
    expect(fixNext(summary)).toMatchObject({ count: 3, moment: { index: 10 } });
  });
  it("is nothing when nothing went wrong", () => {
    expect(fixNext(summarize([]))).toBeNull();
  });
});
