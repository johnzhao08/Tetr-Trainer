// What the coach finds in a run becomes puzzles, without a click.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { saveCoachMoment, saveMistakes } from "../src/core/coachMoment";
import { summarize } from "../src/core/coachSummary";
import { createRun, finishRun } from "../src/core/drillRun";
import type { DrillRun } from "../src/core/drillRun";
import { findDrill } from "../src/core/drillLookup";
import { addPuzzles, keepResult, loadPuzzles, MAX_HARVEST, PUZZLES_KEY } from "../src/core/harvest";
import { answered } from "../src/core/puzzleSchedule";
import { defaultSettings } from "../src/core/settings";
import { judge } from "../src/core/verdict";
import { MomentActions } from "../src/ui/CoachSummary";
import { whenLeft } from "../src/ui/progressStorage";

const NOW = 1_800_000_000_000;
const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};
/** A finished run of scripted, not very good, moves; the coach has read `read` of them. */
function played(id: string, seed: number, read = Infinity): DrillRun {
  const run = createRun(findDrill(id)!.drill, seed, defaultSettings());
  for (let n = 0; n < 40 && run.session.status === "playing"; n++) {
    const k = (n * 5 + seed) % 9;
    const keys = [...(k ? [] : ["hold"]), ...Array(k % 4).fill("cw"), ...Array(k).fill(k % 2 ? "left" : "right"), "hardDrop"];
    for (const key of keys) {
      run.session.keyDown(key);
      run.session.keyUp(key);
    }
  }
  expect(run.session.status).not.toBe("playing");
  for (const entry of run.coach.entries.slice(0, read))
    entry.verdict = judge(entry.view, entry.placement, entry.msPerPiece);
  return run;
}
const run = played("match-spike", 25);
const moments = summarize(run.coach.entries.map((e) => e.verdict ?? null)).moments.map((v) => v.index);
const ids = (store: ReturnType<typeof memory>) => loadPuzzles(store).map((p) => p.id);

describe("the mistakes of a run", () => {
  it("are the moments of its summary, each asking for the coach's move", () => {
    const store = memory();
    expect(moments.length).toBeGreaterThan(0);
    expect(saveMistakes(store, run.coach, "r1", "Survive a spike")).toEqual(moments);
    expect(ids(store)).toEqual(moments.map((i) => `h-r1-${i}`));
    for (const def of loadPuzzles(store)) {
      expect(def.goal.kind).toBe("place");
      expect(def.explanation).toContain("In Survive a spike: ");
    }
  });

  it("are the ones found so far when the player leaves early", () => {
    const store = memory();
    const early = played("match-spike", 25, moments[0] + 1);
    expect(saveMistakes(store, early.coach, "r1", "t")).toEqual([moments[0]]);
    expect(saveMistakes(memory(), played("match-spike", 25, 0).coach, "r1", "t")).toEqual([]);
  });

  it("keep their schedule when the same run, or the same mistake, is saved again", () => {
    const store = memory();
    saveMistakes(store, run.coach, "r1", "t");
    const [def] = loadPuzzles(store);
    const review = answered(def, true, NOW);
    keepResult(store, def, "solved", review);
    for (const id of ["r1", "r2"]) {
      saveMistakes(store, run.coach, id, "t");
      expect(ids(store)).toEqual(moments.map((i) => `h-${id}-${i}`));
      expect(loadPuzzles(store)[0]).toMatchObject({ solved: true, review });
    }
  });

  it("never replace or push out a moment the player saved", () => {
    const store = memory();
    const index = moments[0];
    saveCoachMoment(store, run.coach.entries[index], `c-r0-${index}`, "t");
    expect(saveMistakes(store, run.coach, "r1", "t")).toEqual(moments);
    expect(ids(store).filter((id) => id.endsWith(`-${index}`))).toEqual([`c-r0-${index}`]);
    const [def] = loadPuzzles(store);
    addPuzzles(store, Array.from({ length: MAX_HARVEST + 5 }, (_, i) =>
      ({ ...def, id: `h-x-${i}`, position: { ...def.position, combo: 100 + i } })));
    expect(ids(store)).toHaveLength(MAX_HARVEST + 1);
    expect(ids(store)).toContain(`c-r0-${index}`);
  });

  it("never replace it next to an older mistake that turned out alike", () => {
    const store = memory();
    const index = moments[0];
    const entry = run.coach.entries[index];
    saveCoachMoment(store, entry, `c-r0-${index}`, "t");
    const [own] = loadPuzzles(store);
    for (const order of [[own, { ...own, id: "h-old" }], [{ ...own, id: "h-old" }, own]]) {
      store.setItem(PUZZLES_KEY, JSON.stringify({ version: 1, puzzles: order, processed: [] }));
      expect(ids(store)).toHaveLength(2);
      saveMistakes(store, run.coach, "r1", "t");
      expect(ids(store)).toContain(own.id);
    }
  });

  it("become the player's own when saved by hand", () => {
    const store = memory();
    saveMistakes(store, run.coach, "r1", "t");
    const def = loadPuzzles(store).find((p) => p.id === `h-r1-${moments[0]}`)!;
    const review = answered(def, true, NOW);
    keepResult(store, def, "solved", review);
    saveCoachMoment(store, run.coach.entries[moments[0]], "c-1", "t");
    expect(ids(store).filter((id) => id === def.id)).toEqual([]);
    expect(loadPuzzles(store).find((p) => p.id === "c-1")).toMatchObject({ solved: true, review });
  });

  it("are not claimed when the browser cannot save", () => {
    const full = { getItem: () => null, setItem: () => { throw new Error("full"); } };
    expect(saveMistakes(full, run.coach, "r1", "t")).toEqual([]);
  });
});

it("adds no puzzles by the older coach when a run is saved", () => {
  const store = memory();
  finishRun(store, played("clean-100", 11, 0), "r1", NOW);
  expect(loadPuzzles(store)).toEqual([]);
});

it("offers to save a moment only while it is not saved", () => {
  const button = (kept: boolean) =>
    renderToString(createElement(MomentActions, { index: 0, kept, onRetryFrom: () => {}, onPractise: () => "saved" as const }));
  // The summary says once for all of them that they are saved.
  expect(button(true)).toContain("Retry from here");
  expect(button(true)).not.toMatch(/Practise this later|Saved/);
  expect(button(false)).toContain("Practise this later");
});

it("are saved when the page is closed as well as when the screen is left", () => {
  const page = new EventTarget();
  vi.stubGlobal("window", page);
  let saved = 0;
  const left = whenLeft(() => void saved++);
  expect(saved).toBe(0);
  page.dispatchEvent(new Event("pagehide"));
  expect(saved).toBe(1);
  left();
  expect(saved).toBe(2);
  page.dispatchEvent(new Event("pagehide"));
  expect(saved).toBe(2);
  vi.unstubAllGlobals();
});
