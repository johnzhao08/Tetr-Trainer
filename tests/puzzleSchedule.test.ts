// Puzzles from the player's own games come back on the openers' schedule.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportBackup, importBackup } from "../src/core/backup";
import {
  addPuzzles, keepResult, loadPuzzles, loadPuzzleStore, MAX_HARVEST, PUZZLES_KEY, SET_SIZE, yourPuzzles,
} from "../src/core/harvest";
import { emptyProgress } from "../src/core/progress";
import { PuzzleSession } from "../src/core/puzzle";
import type { PuzzleDef } from "../src/core/puzzle";
import {
  answered, comeBackText, duePuzzles, isLearned, newSitting, waitingText, withSchedules,
} from "../src/core/puzzleSchedule";
import { BOX_INTERVALS_MS, MAX_BOX } from "../src/core/review";
import { defaultSettings } from "../src/core/settings";
import { emptyTraining } from "../src/core/training";
import { HomeScreen } from "../src/ui/HomeScreen";
import type { HomeTab } from "../src/ui/HomeTabs";
import { PuzzleResult } from "../src/ui/PuzzleResult";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

const mistake = (id: string, extra: Partial<PuzzleDef> = {}): PuzzleDef => ({
  id, title: "t", themes: [id], prompt: "p", explanation: "e",
  position: { rows: ["JJJ......."], queue: ["T"], hold: null },
  goal: { kind: "band", atLeast: "good" }, pieceLimit: 1, guide: [], source: "session", ...extra,
});
const moment = (id: string, combo: number, extra: Partial<PuzzleDef> = {}) =>
  mistake(id, {
    position: { rows: [], queue: ["O"], hold: null, combo },
    goal: { kind: "place", any: [{ piece: { type: "O", x: 0, y: 0, rotation: 0 }, spin: null }] },
    ...extra,
  });
const memory = (puzzles: PuzzleDef[] = []) => {
  const m = new Map<string, string>();
  const store = { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  if (puzzles.length) addPuzzles(store, puzzles);
  return store;
};
const ids = (puzzles: PuzzleDef[]) => puzzles.map((p) => p.id);
/** The puzzle after `n` clean solves, each on the day it came back. */
const solvedTimes = (def: PuzzleDef, n: number) => {
  let next = def;
  for (let i = 0; i < n; i++) next = { ...next, review: answered(next, true, next.review?.dueAt ?? NOW) };
  return next;
};

describe("the schedule of a puzzle", () => {
  it("asks a new one at once, a solved one later each time and a failed one soon", () => {
    let def = mistake("a");
    expect(ids(duePuzzles([def], NOW))).toEqual(["a"]);
    let at = NOW;
    for (let box = 1; box < MAX_BOX; box++) {
      def = { ...def, review: answered(def, true, at) };
      expect(def.review!.dueAt - at).toBe(BOX_INTERVALS_MS[box]);
      expect(duePuzzles([def], def.review!.dueAt - 1)).toEqual([]);
      at = def.review!.dueAt;
      expect(ids(duePuzzles([def], at))).toEqual(["a"]);
    }
    def = { ...def, review: answered(def, false, at) };
    expect(def.review).toMatchObject({ box: 0, dueAt: at + BOX_INTERVALS_MS[0], lapses: 1 });
  });

  it("is learned after enough solves in a row, and then never asked again", () => {
    expect(isLearned(solvedTimes(mistake("a"), MAX_BOX - 1))).toBe(false);
    const learned = solvedTimes(mistake("a"), MAX_BOX);
    expect(isLearned(learned)).toBe(true);
    expect(duePuzzles([learned], NOW + 1000 * DAY)).toEqual([]);
  });

  it("puts the longest overdue first", () => {
    const at = (id: string, dueAt: number) =>
      mistake(id, { review: { box: 1, dueAt, lastResult: "correct", lapses: 0 } });
    const all = [mistake("new"), at("b", NOW - DAY), at("later", NOW + 1), at("a", NOW - 3 * DAY)];
    expect(ids(duePuzzles(all, NOW))).toEqual(["a", "b", "new"]);
  });

  it("counts only the first answer of a sitting, and a hint as no solve", () => {
    const def = mistake("a");
    const sitting = newSitting();
    expect(sitting(def, "failed", false, NOW)!.box).toBe(0);
    expect(sitting(def, "solved", false, NOW)).toBeUndefined();
    expect(newSitting()(def, "solved", false, NOW)!.box).toBe(1);
    expect(newSitting()(def, "solved", true, NOW)).toMatchObject({ box: 0, lastResult: "fail" });
  });
});

describe("the saved schedule", () => {
  it("starts when the puzzle is first loaded and then stands still", () => {
    const store = memory([mistake("new"), mistake("old", { solved: true })]);
    const [fresh, solved] = yourPuzzles(store, [], NOW);
    expect(fresh.review).toMatchObject({ box: 0, dueAt: NOW });
    // Only the mark is known, not the day: it counts as one solve and is asked at once.
    expect(solved.review).toMatchObject({ box: 1, dueAt: NOW });
    expect(ids(duePuzzles([mistake("old", { solved: true })], NOW))).toEqual(["old"]);
    expect(answered(solved, true, NOW).box).toBe(2);
    expect(yourPuzzles(store, [], NOW + 9 * DAY)).toEqual([fresh, solved]);
    expect(loadPuzzles(store)).toEqual([fresh, solved]);
  });

  it("keeps an answer, and the mark alone for a later try", () => {
    const store = memory([mistake("a"), mistake("b")]);
    const [def] = yourPuzzles(store, [], NOW);
    const review = answered(def, false, NOW);
    expect(keepResult(store, def, "failed", review)).toBe(true);
    expect(loadPuzzles(store)[0]).toMatchObject({ id: "a", review });
    expect(keepResult(store, def, "solved")).toBe(true);
    expect(loadPuzzles(store)[0]).toMatchObject({ solved: true, review });
    expect(loadPuzzles(store)[1].review).toMatchObject({ box: 0, dueAt: NOW });
    expect(keepResult(store, mistake("gone"), "failed", review)).toBe(false);
  });

  it("treats a damaged schedule as none and brings an impossible date back", () => {
    const good = { box: 2, dueAt: NOW + DAY, lastResult: "correct" as const, lapses: 0 };
    const bad = [5.5, "x", [], { ...good, box: 9 }, { ...good, dueAt: null }, { ...good, lapses: -1 }, { ...good, lastResult: 1 }, { ...good, lastResult: "fail" }];
    const store = memory([mistake("ok", { review: good }), ...bad.map((review, i) => mistake(`b${i}`, { review: review as never }))]);
    const loaded = loadPuzzles(store);
    expect(loaded).toHaveLength(bad.length + 1);
    expect(loaded.filter((p) => p.review).map((p) => p.review)).toEqual([good]);
    const far = mistake("far", { review: { ...good, dueAt: 1e300 } });
    expect(withSchedules([far], NOW)[0].review!.dueAt).toBe(NOW + BOX_INTERVALS_MS[2]);
  });

  it("drops learned ones for room first, with their schedule", () => {
    for (const make of [(i: number) => mistake(`p${i}`), (i: number) => moment(`p${i}`, i)]) {
      const all = Array.from({ length: MAX_HARVEST }, (_, i) => make(i));
      all[3] = solvedTimes(all[3], MAX_BOX);
      const store = memory(all);
      addPuzzles(store, [make(99)]);
      const expected = ["p99", ...ids(all).filter((id) => id !== "p3")];
      expect(ids(loadPuzzles(store))).toEqual(expected);
      addPuzzles(store, [make(3)]);
      expect(loadPuzzles(store)[0].review).toBeUndefined();
    }
  });

  it("goes on when the same puzzle is added again, unless it was learned", () => {
    const again = (n: number, old: PuzzleDef, fresh: PuzzleDef) => {
      const store = memory([solvedTimes(old, n)]);
      addPuzzles(store, [fresh]);
      return loadPuzzles(store).map((p) => [p.id, p.review?.box]);
    };
    expect(again(2, mistake("a"), mistake("a"))).toEqual([["a", 2]]);
    expect(again(2, moment("a", 1), moment("b", 1))).toEqual([["b", 2]]);
    expect(again(MAX_BOX, moment("a", 1), moment("b", 1))).toEqual([["b", undefined]]);
    // The same mistake made in another run is a new one.
    expect(again(2, mistake("a"), mistake("b", { themes: ["a"] }))).toEqual([["b", undefined]]);
  });

  it("is part of a backup, and an older backup still imports", () => {
    const store = memory([solvedTimes(mistake("a"), 2), mistake("b", { solved: true })]);
    const file = exportBackup(emptyProgress(), emptyTraining(), loadPuzzleStore(store));
    expect(importBackup(file)!.puzzles).toEqual(loadPuzzleStore(store));
    const old = JSON.parse(file);
    for (const p of old.puzzles.puzzles) delete p.review;
    const back = importBackup(JSON.stringify(old))!.puzzles.puzzles;
    expect(back.map((p) => [p.id, p.solved, p.review])).toEqual([["a", undefined, undefined], ["b", true, undefined]]);
  });
});

describe("what the player reads", () => {
  it("says after an answer when it comes back", () => {
    const say = (n: number, solved: boolean) => {
      const def = solvedTimes(mistake("a"), n);
      return comeBackText(answered(def, solved, NOW), NOW);
    };
    expect(say(0, false)).toBe("It comes back in 10 minutes.");
    expect(say(0, true)).toBe("It comes back tomorrow.");
    expect(say(1, true)).toBe("It comes back in 3 days.");
    expect(say(MAX_BOX - 1, true)).toBe("You have learned it: 5 solves in a row, so it does not come back.");
  });

  it("says how many come back and when", () => {
    const at = (id: string, wait: number) =>
      mistake(id, { review: { box: 4, dueAt: NOW + wait, lastResult: "correct", lapses: 0 } });
    const week = [at("a", DAY), at("b", 2 * DAY), at("c", 6 * DAY)];
    expect(waitingText([mistake("due"), ...week], NOW)).toBe("3 more later this week.");
    expect(waitingText([mistake("due"), at("a", DAY), at("d", 8 * DAY)], NOW)).toBe("1 more later this week, 1 after that.");
    expect(waitingText([mistake("due"), at("d", 8 * DAY)], NOW)).toBe("1 more in 8 days or later.");
    expect(waitingText([mistake("due")], NOW)).toBe("");
    expect(waitingText([at("a", 90 * MIN), at("b", 2 * DAY)], NOW)).toBe(
      "Nothing is due now. The next one comes back in 2 hours. Until then, finish a drill: its mistakes will show up here.");
    expect(waitingText([solvedTimes(mistake("a"), MAX_BOX)], NOW)).toBe(
      "You have learned all of these. Finish a drill and its mistakes will show up here.");
  });

  it("shows the sentence with the result", () => {
    const def = mistake("a");
    const session = new PuzzleSession(def, 1, defaultSettings());
    session.giveUp();
    const html = renderToString(createElement(PuzzleResult, {
      session, def, canUndo: false, onRetry: () => {}, onUndo: () => {}, onNext: null, comeBack: "It comes back tomorrow.",
    }));
    expect(html).toContain("<p>It comes back tomorrow.</p>");
  });
});

describe("your puzzles on the home screen", () => {
  afterEach(() => vi.unstubAllGlobals());
  const noop = () => {};
  const home = (puzzles: PuzzleDef[], tab: HomeTab = "puzzles") => {
    vi.stubGlobal("localStorage", memory(puzzles));
    return renderToString(createElement(HomeScreen, {
      tab, onTab: noop, player: { version: 1, rank: null }, onPlayer: noop, onStart: noop, freeplayActive: false,
      onFreeplay: noop, onReplay: noop, onOpen: noop, instantSoftDrop: false, onReviewOpener: noop, onHandling: noop, onDecision: noop,
      onDrill: noop, onVision: noop, onPuzzle: noop, onPuzzleSet: noop, onLesson: noop, onSettings: noop, onSpinVision: noop,
    })).replace(/<!-- -->/g, "");
  };
  const waiting = (id: string) => mistake(id, { review: answered(mistake(id), true, Date.now()) });

  it("offers what is due and shows the count on the tab", () => {
    const html = home([mistake("a"), moment("b", 1), waiting("c")]);
    expect(html).toContain('<button class="button primary">Practise 2 due</button>');
    expect(html).toContain("1 more later this week.");
    expect(home([mistake("a"), moment("b", 1)], "skills")).toContain('Puzzles<span class="tab-badge">2');
  });

  it("asks at most ten at a time", () => {
    const many = Array.from({ length: SET_SIZE + 4 }, (_, i) => mistake(`p${i}`));
    expect(home(many)).toContain("Practise 10 of 14 due");
    expect(home(many)).toContain('class="tab-badge">14');
  });

  it("says what to do when nothing is due", () => {
    const html = home([waiting("c")]);
    expect(html).not.toContain("Practise ");
    expect(html).toContain("Nothing is due now. The next one comes back tomorrow.");
    expect(html).not.toContain("tab-badge");
    expect(home([])).toContain("None yet.");
    expect(localStorage.getItem(PUZZLES_KEY)).toBeNull();
  });
});
