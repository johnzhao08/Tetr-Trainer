import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportBackup, importBackup } from "../src/core/backup";
import { STAGES } from "../src/core/curriculum";
import { findDrill } from "../src/core/drillLookup";
import { emptyPuzzleStore, harvestPuzzles } from "../src/core/harvest";
import { lessonSpinTier, lessonStatus, lessonStepRecord } from "../src/core/lesson";
import { findLesson, LESSONS, STAGE_LESSONS } from "../src/core/lessons";
import { emptyProgress, loadProgress, PROGRESS_KEY, recordSession } from "../src/core/progress";
import type { Progress, SessionRecord } from "../src/core/progress";
import { skillsFor } from "../src/core/skills";
import { TIERS } from "../src/core/spinVision";
import { emptyTraining } from "../src/core/training";
import { HomeScreen } from "../src/ui/HomeScreen";
import { HOME_TABS } from "../src/ui/HomeTabs";
import { LessonSpinLink } from "../src/ui/LessonSpinLink";

const RUNS = ["kaidan-run", "tst-run", "stsd-run", "td-run", "fractal-run", "imperial-run"];
const oldRuns: SessionRecord[] = RUNS.map((drillId, i) => ({
  id: `old-${drillId}`,
  drillId,
  endedAt: 1_700_000_000_000 + i,
  durationMs: 90_000,
  completed: true,
  metrics: { structureCount: 2, holesPer100: 1, app: 0.5, pps: 1.2, maxB2b: 3, score: 2 },
  replay: { seed: 7, moves: [["O", 0, 0, 0, 0]] },
}));
const saved = (): Progress => oldRuns.reduce(recordSession, emptyProgress());

afterEach(() => vi.unstubAllGlobals());

describe("saved results of the removed structure runs", () => {
  it("names drills that are gone", () => {
    for (const id of RUNS) expect(findDrill(id), id).toBeNull();
  });
  it("loads, and survives export and import", () => {
    const loaded = loadProgress({ getItem: () => JSON.stringify(saved()) });
    expect(loaded.sessions).toEqual(oldRuns);
    const back = importBackup(exportBackup(loaded, emptyTraining(), emptyPuzzleStore()))!;
    expect(back.progress.progress.sessions).toEqual(oldRuns);
    expect(back.progress.skipped).toBe(0);
    expect(harvestPuzzles(loaded.sessions)).toEqual([]);
  });
  it("shows home and history without a raw id or a run name", () => {
    const data = new Map([[PROGRESS_KEY, JSON.stringify(saved())]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
    const noop = () => {};
    for (const { id: tab } of HOME_TABS) {
      const html = renderToString(createElement(HomeScreen, {
        tab, onTab: noop, player: { version: 1, rank: null }, onPlayer: noop, onStart: noop,
        freeplayActive: false, onFreeplay: noop, onReplay: noop, onOpen: noop, instantSoftDrop: false,
        onReviewOpener: noop, onHandling: noop, onDecision: noop, onDrill: noop, onVision: noop,
        onSpinVision: noop, onPuzzle: noop, onPuzzleSet: noop, onLesson: noop, onSettings: noop,
      }));
      for (const run of RUNS) expect(html, `${tab} ${run}`).not.toContain(run);
      expect(html, tab).not.toMatch(/(Kaidan|TST|STSD|Triple Double|Fractal|Imperial Cross) run/);
    }
  });
});

const TIERS_FOR: Record<string, string[]> = {
  kaidan: ["hand", "setup-1", "setup-2", "setup-3"],
  stsd: ["hand", "setup-1", "setup-2", "setup-3"],
  fractal: ["hand", "setup-1", "setup-2", "setup-3"],
  "imperial-cross": ["hand", "setup-1", "setup-2", "setup-3"],
  tst: ["triple"],
  "triple-double": ["triple"],
};

describe("structure lessons without a run", () => {
  it.each(Object.keys(TIERS_FOR))("%s finishes on its steps and offers Spin vision", (id) => {
    const lesson = findLesson(id)!;
    expect(lesson.steps.map((s) => s.id)).toEqual(["build", "spot", "practice"]);
    const done = lesson.steps.reduce(
      (p, s) => recordSession(p, lessonStepRecord(id, s.id, `${id}-${s.id}`, 1)),
      emptyProgress(),
    );
    expect(lessonStatus(done, lesson).complete).toBe(true);
    expect(lesson.spinTiers).toEqual(TIERS_FOR[id]);
    expect(lessonSpinTier(emptyProgress(), lesson)).toBe(TIERS_FOR[id][0]);

    const opened: string[] = [];
    const tree = LessonSpinLink({ lesson, progress: done, onSpin: (t) => opened.push(t) });
    type Node = { type?: string; props?: { children?: Node | Node[]; onClick?: () => void } };
    const find = (node: Node): Node | undefined =>
      node?.type === "button" ? node : [node?.props?.children ?? []].flat(9).map(find).find(Boolean);
    find(tree as Node)!.props!.onClick!();
    expect(opened).toEqual([TIERS_FOR[id][0]]);
  });
  it("opens the first double tier not passed yet", () => {
    let p = emptyProgress();
    for (let i = 0; i < 10; i++)
      p = recordSession(p, {
        id: `h${i}`, drillId: "spin:hand", endedAt: i, durationMs: 1, completed: true, metrics: { accuracy: 1 },
      });
    expect(lessonSpinTier(p, findLesson("stsd")!)).toBe("setup-1");
  });
});

describe("references", () => {
  it("point only at ids that exist", () => {
    const drills = new Set(STAGES.flatMap((s) => s.drills.map((d) => d.id)));
    const tiers = new Set(TIERS.map((t) => t.id));
    for (const stage of STAGES)
      for (const g of stage.gates)
        if (!g.drillId.startsWith("vision:")) expect(drills.has(g.drillId), g.drillId).toBe(true);
    for (const id of Object.values(STAGE_LESSONS).flat()) expect(findLesson(id), id).not.toBeNull();
    for (const lesson of LESSONS) {
      for (const s of lesson.steps)
        if (s.kind === "drill") expect(drills.has(s.drillId), s.drillId).toBe(true);
      for (const t of lesson.spinTiers ?? []) expect(tiers.has(t), t).toBe(true);
    }
    for (const skill of skillsFor("S"))
      for (const level of skill.levels) {
        if (level.start.kind === "drill") expect(drills.has(level.start.id), level.start.id).toBe(true);
        else if (level.start.tier) expect(tiers.has(level.start.tier), level.start.tier).toBe(true);
        if ("gates" in level)
          for (const g of level.gates) expect(drills.has(g.drillId), g.drillId).toBe(true);
        else for (const t of level.tiers) expect(tiers.has(t), t).toBe(true);
      }
  });
});
