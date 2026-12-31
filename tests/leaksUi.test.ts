import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { addEntry, COACH_KEY, emptyHistory } from "../src/core/coachHistory";
import type { HistoryEntry } from "../src/core/coachHistory";
import { emptyProgress } from "../src/core/progress";
import { HomeScreen } from "../src/ui/HomeScreen";
import { LeaksSection } from "../src/ui/LeaksSection";
import { MatchSpeed } from "../src/ui/SpeedSection";

const DAY = 86_400_000;
const noop = () => {};
const entry = (daysAgo: number, judged: number, leaks: HistoryEntry["leaks"], now = 100 * DAY): HistoryEntry => ({
  id: `${daysAgo}`, at: now - daysAgo * DAY, source: { kind: "freeplay" }, judged, asGood: 0, leaks, attackMissed: 0,
});
const show = (...entries: HistoryEntry[]) =>
  renderToString(createElement(LeaksSection, {
    history: entries.reduce(addEntry, emptyHistory()), progress: emptyProgress(), rank: "B", now: 100 * DAY, onStart: noop,
  })).replace(/<!-- -->/g, "");
afterEach(() => vi.unstubAllGlobals());

it("shows each leak next to before, and one drill for the worst", () => {
  const out = show(entry(1, 200, { buriedHole: 6, hole: 2 }), entry(10, 100, { buriedHole: 5 }));
  expect(out).toContain("Garbage holes covered: 3 per 100 pieces, 5 before");
  expect(out).toContain("Gaps buried under blocks: 1 per 100 pieces, 0 before");
  expect(out).toContain("Your most common leak: garbage holes covered.");
  expect(out.match(/<button/g)).toHaveLength(1);
  expect(out).toContain("Start Dig and send back");
});

it("gives a tip that also works in a drill without hold", () => {
  const out = show(entry(1, 100, { wastedT: 9 }));
  expect(out).toContain("Make a spin slot before the T comes");
  expect(out).not.toContain("Hold the T");
});

it("says what is missing for a comparison", () => {
  const out = show(entry(1, 100, { hole: 2 }));
  expect(out).toContain("Gaps buried under blocks: 2 per 100 pieces<");
  expect(out).toContain("no comparison yet");
});

it("has clear states without data and without leaks", () => {
  const none = show();
  expect(none).toContain("The coach has checked 0 of the 100 pieces it needs from the last 7 days.");
  expect(none).not.toContain("<button");
  expect(show(entry(1, 150, {}))).toContain("No clear leaks in the last 150 pieces checked.");
});

it("is on the progress tab, from the saved history", () => {
  const saved = JSON.stringify(addEntry(emptyHistory(), entry(0, 100, { hole: 7 }, Date.now())));
  vi.stubGlobal("localStorage", { getItem: (k: string) => (k === COACH_KEY ? saved : null), setItem: noop, removeItem: noop });
  const out = renderToString(createElement(HomeScreen, {
    tab: "progress", onTab: noop, player: { version: 1, rank: null }, onPlayer: noop, onStart: noop, freeplayActive: false,
    onFreeplay: noop, onReplay: noop, onOpen: noop, instantSoftDrop: false, onReviewOpener: noop, onHandling: noop, onDecision: noop,
    onDrill: noop, onVision: noop, onPuzzle: noop, onPuzzleSet: noop, onLesson: noop, onSettings: noop, onSpinVision: noop,
  })).replace(/<!-- -->/g, "");
  expect(out).toContain("Your leaks</h2>");
  expect(out).toContain("Gaps buried under blocks: 7 per 100 pieces");
  expect(out).toContain("Review a replay</button>");
});

it("adds up the speed of your matches, once there are any", () => {
  const part = (pieces: number, ms: number) => ({ pieces, ms: pieces * ms, clean: pieces, attack: 0, dug: 0 });
  const play = { calm: part(30, 500), dig: part(30, 2000), attack: part(0, 0) };
  const speed = (...entries: HistoryEntry[]) =>
    renderToString(createElement(MatchSpeed, { history: entries.reduce(addEntry, emptyHistory()), rank: "B", now: 100 * DAY, onStart: noop }))
      .replace(/<!-- -->/g, "");
  const one = { ...entry(1, 60, {}), play };
  // 30 pieces of a kind say nothing yet, 60 do.
  expect(speed(one)).toContain("Too few pieces");
  const out = speed(one, { ...one, id: "other" });
  expect(out).toContain("Your 2 matches of the last 4 weeks, next to A rank players.");
  expect(out).toContain("Furthest from A rank: speed while digging.");
  expect(out).toContain("Start Dig and send back");
  // The table is for who wants to know more.
  expect(out).toMatch(/^<details class="more"[^>]*><summary>Speed and finesse/);
  expect(out.indexOf("</summary>")).toBeLessThan(out.indexOf("<table"));
  expect(speed(entry(1, 100, {}))).toBe("");
});
