import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RANK_BENCHMARKS, STAGES, STRETCH } from "../src/core/curriculum";
import type { Rank } from "../src/core/curriculum";
import type { DrillDef } from "../src/core/drill";
import { findDrill } from "../src/core/drillLookup";
import type { Outcome } from "../src/core/drillRun";
import { DrillSession } from "../src/core/drillSession";
import { constraintLines } from "../src/core/drillView";
import {
  emptyProgress,
  exportProgress,
  importProgress,
  loadProgress,
  recordSession,
  saveProgress,
  METRIC_INFO,
} from "../src/core/progress";
import type { MetricId } from "../src/core/progress";
import { COACH_NUMBERS, forPlayer, nextRank, playerRank, RANK_NUMBERS, rankLine } from "../src/core/rankGoals";
import { defaultSettings } from "../src/core/settings";
import { DrillResults } from "../src/ui/DrillResults";
import { playGreedy } from "./support/greedy";

const drill = (id: string) => findDrill(id)!.drill;
const record = (metrics: Partial<Record<MetricId, number>>) =>
  ({ id: "a", drillId: "flat-stack", endedAt: 1, durationMs: 1000, completed: true, metrics });

describe("rank numbers", () => {
  it("has one row per rank from B to X+, improving in every column", () => {
    expect(RANK_NUMBERS.map((r) => r.rank)).toEqual(["B", "A", "S", "SS", "U", "X", "X+"]);
    const lower = ["wastedT", "plainClears", "lastingHoles"] as const;
    const higher = ["app", "digPerPiece", "best7", "answer7", "digAttack14"] as const;
    for (let i = 1; i < RANK_NUMBERS.length; i++) {
      for (const k of lower)
        expect(RANK_NUMBERS[i][k], k).toBeLessThanOrEqual(RANK_NUMBERS[i - 1][k]);
      for (const k of higher)
        expect(RANK_NUMBERS[i][k], k).toBeGreaterThanOrEqual(RANK_NUMBERS[i - 1][k]);
    }
  });
  it("has what the coach finds in each rank's matches", () => {
    expect(COACH_NUMBERS.map((r) => r.rank)).toEqual(RANK_NUMBERS.map((r) => r.rank));
    const [low, high] = [COACH_NUMBERS[0], COACH_NUMBERS[COACH_NUMBERS.length - 1]];
    expect(high.buriedHole).toBeLessThan(low.buriedHole);
    for (let i = 1; i < COACH_NUMBERS.length; i++)
      expect(COACH_NUMBERS[i].asGood).toBeGreaterThan(COACH_NUMBERS[i - 1].asGood);
  });
  it("match the numbers the metric help gives for B and X+", () => {
    const text = {
      wastedT: (n: number) => `${Math.round(n * 100)}%`,
      plainClears: (n: number) => `${Math.round(n * 100)}%`,
      lastingHoles: (n: number) => n.toFixed(1),
      digPerPiece: (n: number) => n.toFixed(2),
      best7: String,
    };
    for (const [id, show] of Object.entries(text) as [keyof typeof text, (n: number) => string][])
      for (const row of [RANK_NUMBERS[0], RANK_NUMBERS.at(-1)!])
        expect(METRIC_INFO[id].explain, `${id} at ${row.rank}`).toContain(` ${show(row[id])}`);
    // Best 7 counts what the attack cancels too, so it is not only what is sent.
    expect(METRIC_INFO.best7.explain).toContain("cancel");
  });
  it("aims every rank at the next one", () => {
    const ranks = RANK_BENCHMARKS.map((r) => r.rank);
    expect(ranks.map(nextRank)).toEqual(["B", "B", "A", "S", "SS", "U", "X", "X+", "X+"]);
  });
});

describe("saved metrics", () => {
  const metrics = {
    wastedT: 0.5, plainClears: 1, lastingHoles: 2.5, best7: 12,
    digPerPiece: 0.1, slow10Ms: 8000, wastedKeys: 3,
  };
  it("saves, loads, exports and imports the new ids", () => {
    const progress = recordSession(emptyProgress(), record(metrics));
    let saved = "";
    saveProgress({ setItem: (_, value) => (saved = value) }, progress);
    expect(loadProgress({ getItem: () => saved }).sessions[0].metrics).toEqual(metrics);
    expect(importProgress(exportProgress(progress))).toEqual(progress);
  });
  it("refuses a fraction above 1", () => {
    for (const bad of [{ wastedT: 1.1 }, { plainClears: 2 }])
      expect(recordSession(emptyProgress(), record(bad)).sessions).toEqual([]);
  });
});

describe("pace at the next rank", () => {
  it("fills in the next rank's average PPS", () => {
    expect(forPlayer(drill("flat-pace"), "S").targetPps).toBe(1.98);
    expect(forPlayer(drill("flat-pace"), "B").targetPps).toBe(1.27);
    expect(forPlayer(drill("flat-stack"), "S")).toBe(drill("flat-stack"));
    // The pace is B's for a D player and X+'s own at the top, so name the rank.
    const pacer = (rank: Rank) => constraintLines(forPlayer(drill("flat-pace"), rank))
      .find((text) => text.startsWith("Pacer"));
    expect(pacer("D")).toContain("Pacer at 1.07 PPS, the average of B rank players.");
    expect(pacer("X+")).toContain("the average of X+ rank players.");
    expect(drill("flat-pace").summary).not.toContain("next rank");
  });
  it("takes the player's rank from recent runs, B without any", () => {
    expect(playerRank(emptyProgress())).toBe("B");
    expect(playerRank(recordSession(emptyProgress(), record({ pps: 1.6, app: 0.49 })))).toBe("S");
  });
});

describe("rank lines", () => {
  it("compares each number with the next rank", () => {
    const metrics = { lastingHoles: 2, wastedT: 0.85, plainClears: 0.9, app: 0.3, pps: 1.2 };
    const lines = rankLine(drill("flat-stack"), metrics, "A");
    expect(lines).toEqual([
      "Without garbage on the board, U rank and up leave about 2 lasting holes per 100 pieces. You left 2.0.",
      "S rank players waste 79% of their T pieces. You wasted 85%.",
      "At S rank, 77% of clears are singles, doubles or triples without a spin. Yours: 90%.",
    ]);
    // With garbage the match numbers do fit.
    const def = { ...drill("flat-stack"), options: { cheese: { rows: 4, total: 4 } } } as DrillDef;
    expect(rankLine(def, metrics, "A")).toEqual([
      "S rank players leave 0.9 lasting holes per 100 pieces in matches. You left 2.0.",
      ...lines.slice(1),
    ]);
  });
  it("gives the median 40-line time, and skips missing numbers", () => {
    const time = (rank: "A" | "B") => rankLine(drill("sprint-40"), { timeMs: 70000 }, rank);
    expect(time("A")).toEqual(["The typical S rank player's best 40 lines is 0:53."]);
    expect(time("B")).toEqual(["The typical A rank player's best 40 lines is 1:20."]);
    expect(rankLine(drill("flat-stack"), {}, "S")).toEqual([]);
    expect(rankLine(drill("clean-100"), { pps: 1 }, "S")).toEqual([]);
  });
  it("shows the lines on the results screen", () => {
    const def = drill("flat-stack");
    const session = new DrillSession(def, 1, defaultSettings());
    playGreedy(session);
    const outcome = { progress: emptyProgress(), priorBest: null } as Outcome;
    const html = renderToString(
      createElement(DrillResults, {
        session, stage: findDrill(def.id)!.stage, outcome, before: [], rank: "A",
        onRetry: () => {}, onRetryFrom: () => {}, onPractise: () => "none" as const, onHome: () => {},
      }),
    );
    expect(html).toContain("S rank players waste 79% of their T pieces");
  });
});

describe("new drills", () => {
  const stage = STAGES.find((s) => s.id === "clean-stacking")!;
  it("come first in clean stacking", () => {
    expect(stage.drills.slice(0, 3).map((d) => d.id)).toEqual(["flat-stack", "flat-pace", "sprint-40"]);
    expect([drill("sprint-40").noHold, drill("sprint-40").quadsOnly]).toEqual([undefined, undefined]);
    const gate = stage.gates.find((g) => g.drillId === "flat-stack")!;
    expect(gate).toMatchObject({ metric: "lastingHoles", target: 2, over: { recent: 3 }, label: STRETCH });
  });
  it("are playable to the end", () => {
    for (const id of ["flat-stack", "flat-pace", "sprint-40"]) {
      const s = new DrillSession(forPlayer(drill(id), "B"), 3, defaultSettings());
      playGreedy(s);
      expect(s.status, id).toBe("complete");
      const metrics = s.metrics();
      expect(metrics[s.def.primary], id).toBeDefined();
      expect(recordSession(emptyProgress(), s.record(id, 1)).sessions, id).toHaveLength(1);
    }
  });
});
