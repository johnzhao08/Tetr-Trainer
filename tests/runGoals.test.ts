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

const run = (metrics: Partial<Record<MetricId, number>>, done = true, assisted = false) => ({ metrics, done, assisted });

describe("goalRows", () => {
  it("sets the run beside each goal", () => {
    expect(goalRows([holes, wasted], run({ lastingHoles: 3.2, wastedT: 0.5 }))).toEqual([
      { label: "Lasting holes per 100", run: "3.2", goal: "2 or less", met: false },
      { label: "Wasted T", run: "50%", goal: "79% or less", met: true },
    ]);
    expect(goalRows([{ drillId: "x", metric: "app", target: 0.5, over: "best" }], run({ app: 0.61 }))[0])
      .toMatchObject({ run: "0.61", goal: "0.5 or more", met: true });
    expect(goalRows([{ drillId: "sprint-40", metric: "timeMs", target: 53_000, over: "best" }], run({ timeMs: 61_230 }))[0])
      .toMatchObject({ run: "1:01.23", goal: "0:53 or less", met: false });
    // Only digits after a point may go.
    expect(goalRows([{ drillId: "x", metric: "proAttack", target: 1, over: "best" }], run({ proAttack: 1 }))[0].goal).toBe("100% or more");
  });

  it("asks for the speed too where slower runs do not count", () => {
    expect(goalRows([{ ...holes, minPps: 1.6 }, { ...wasted, minPps: 1.6 }], run({ lastingHoles: 1, wastedT: 0.5, pps: 1.42 })).at(-1))
      .toEqual({ label: "PPS", run: "1.42", goal: "1.6 or more", met: false });
    // A hair too slow is too slow in every row.
    expect(goalRows([{ ...holes, minPps: 1.6 }], run({ lastingHoles: 1, pps: 1.6 - 1e-10 })).map((r) => r.met)).toEqual([false, false]);
  });

  it("never shows a missed goal as if it was reached", () => {
    expect(goalRows([holes], run({ lastingHoles: 2.04 }))[0]).toMatchObject({ run: "just over 2", met: false });
    expect(goalRows([{ drillId: "x", metric: "app", target: 0.5, over: "best" }], run({ app: 0.499 }))[0].run).toBe("just under 0.5");
  });

  it("says so when there is no number, and what a failed run counts as", () => {
    expect(goalRows([holes], run({}, false))[0]).toMatchObject({ run: "not measured", met: false });
    const pro: Gate = { drillId: "match-dig", metric: "vsPro", target: 1.5, over: { recent: 5 }, failedAs: 3 };
    expect(goalRows([pro], run({}, false))[0]).toMatchObject({ run: "failed, counts as 3x", goal: "1.5x or less", met: false });
    // A failed run can still have a number, which is not the one that counts.
    expect(goalRows([{ ...pro, metric: "proAttack", target: 0.6, failedAs: 0 }], run({ proAttack: 0.7 }, false))[0])
      .toMatchObject({ run: "failed, counts as 0%", met: false });
  });

  it("reaches no goal with a run that does not count", () => {
    const time: Gate = { drillId: "quads-40l", metric: "timeMs", target: 90_000, over: "best", requireZero: ["violations"] };
    // Eight seconds until it failed is no time for forty lines.
    expect(goalRows([time], run({ timeMs: 8_560, violations: 3 }, false))).toEqual([
      { label: "Time", run: "not finished", goal: "1:30 or less", met: false },
      { label: "Rule breaks", run: "3", goal: "none", met: false },
    ]);
    expect(goalRows([time], run({ timeMs: 80_000, violations: 1 })).map((r) => r.met)).toEqual([false, false]);
    expect(goalRows([time], run({ timeMs: 80_000, violations: 0 }))).toMatchObject([{ label: "Time", met: true }]);
    expect(goalRows([holes], run({ lastingHoles: 0 }, false))[0]).toMatchObject({ run: "0", met: false });
    // A lost match counts where the goal says so.
    expect(goalRows([{ ...holes, countLosses: true }], run({ lastingHoles: 0, win: 0 }, false))[0].met).toBe(true);
  });

  it("reaches no goal at a speed that leaves the run out", () => {
    const pace: Gate = { drillId: "app-pace-16", metric: "app", target: 0.5, over: { recent: 3 }, minPps: 1.6 };
    expect(goalRows([pace], run({ app: 0.55, pps: 1.42 })).map((r) => [r.run, r.met])).toEqual([["0.55, too slow", false], ["1.42", false]]);
    expect(goalRows([pace], run({ app: 0.55, pps: 1.7 })).every((r) => r.met)).toBe(true);
    // Such a failure is left out as well, so it does not count as anything.
    const dig: Gate = { drillId: "match-dig", metric: "vsPro", target: 1.5, over: { recent: 5 }, failedAs: 3, minPps: 1.6 };
    expect(goalRows([dig], run({ vsPro: 2, pps: 1 }, false))[0]).toMatchObject({ run: "2x, too slow", met: false });
    expect(goalRows([dig], run({ vsPro: 2, pps: 1.7 }, false))[0].run).toBe("failed, counts as 3x");
  });

  it("reaches no goal with help, and still shows the numbers", () => {
    const sprint: Gate = { drillId: "sprint-40", metric: "timeMs", target: 53_000, over: "best" };
    expect(goalRows([sprint], run({ timeMs: 50_000 }, true, true))[0]).toMatchObject({ run: "0:50", met: false });
    const pro: Gate = { drillId: "match-dig", metric: "vsPro", target: 1.5, over: { recent: 5 }, failedAs: 3 };
    expect(goalRows([pro], run({ vsPro: 1.2 }, false, true))[0]).toMatchObject({ run: "1.2x", met: false });
    expect(goalRows([{ ...holes, minPps: 1 }], run({ lastingHoles: 1, pps: 2 }, true, true)).some((r) => r.met)).toBe(false);
  });

  it("leaves a win to the title", () => {
    expect(goalRows([{ drillId: "spar", metric: "win", target: 1, over: "best" }], run({ win: 1 }))).toEqual([]);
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
