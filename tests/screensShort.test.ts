// The menus and first pages of the other modules at first sight: what to do, one main
// button, and no line that says nothing yet ("No runs yet"). Explanations wait behind a click.
import { createElement } from "react";
import type { FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LESSONS } from "../src/core/lessons";
import { OPENERS } from "../src/core/openers";
import { emptyProgress, recordSession } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";
import { TIERS } from "../src/core/spinVision";
import { STORM_MS } from "../src/core/visionRun";
import { ChargeScreen } from "../src/ui/ChargeScreen";
import { FinesseScreen } from "../src/ui/FinesseScreen";
import { HandlingWizard } from "../src/ui/HandlingWizard";
import { LessonScreen } from "../src/ui/LessonScreen";
import { OpenerChoiceScreen } from "../src/ui/OpenerChoiceScreen";
import { OpenerScreen } from "../src/ui/OpenerScreen";
import { SpinMenu } from "../src/ui/SpinMenu";
import { VisionMenu } from "../src/ui/VisionMenu";
import { closed, visible, wordCount } from "./support/visible";

const noop = () => {};
const base = { settings: defaultSettings(), onHome: noop, onStart: noop, onDrill: noop, onSpin: noop, onApply: noop };
const page = <P extends object>(screen: FunctionComponent<P>, more: object = {}) =>
  renderToString(createElement(screen, { ...base, ...more } as unknown as P)).replace(/<!-- -->/g, "");
const count = (html: string, text: string) => visible(html).split(text).length - 1;
const spin = (progress = emptyProgress()) => page(SpinMenu, { progress, onTier: noop, onRush: noop, onGuide: noop });
const vision = (progress = emptyProgress()) => page(VisionMenu, { progress });
const run = (drillId: string, score: number) =>
  recordSession(emptyProgress(), { id: "a", drillId, endedAt: 1, durationMs: 1, completed: true, metrics: { score, accuracy: 1 } });

describe.each<[string, string, number]>([
  // Before: 364, 113, 72 to 85, 120, 161, 236, 75 and 66 words, with the header.
  ["spin vision", spin(), 240],
  ["T-spin vision", vision(), 80],
  ...OPENERS.map((o): [string, string, number] => [o.id, page(OpenerScreen, { id: o.id }), 65]),
  ["choose your opener", page(OpenerChoiceScreen), 65],
  ...LESSONS.map((l): [string, string, number] => [l.id, page(LessonScreen, { id: l.id }), 95]),
  ["keep DAS charged", page(ChargeScreen), 90],
  ["handling", page(HandlingWizard), 50],
  ["finesse", page(FinesseScreen, { title: "Finesse", mode: { length: 20, hints: true } }), 50],
])("%s", (_, html, words) => {
  it("is short, and says nothing about runs that were not played", () => {
    expect(wordCount(html), visible(html)).toBeLessThan(words);
    expect(visible(html)).not.toMatch(/No runs yet|None yet|Not tried yet/);
    expect(html.match(/button primary/g)?.length ?? 0).toBeLessThan(2);
  });
});

describe("spin vision", () => {
  it("has one main button, every tier once with its board, and every page to read", () => {
    const html = spin();
    expect(visible(html)).toContain("without hints, undo or retry");
    expect(html).toMatch(/class="button primary"[^>]*>Start rush</);
    for (const { title } of TIERS) expect(html.split(`<strong>${title}</strong>`), title).toHaveLength(2);
    expect(html.match(/class="mini-board"/g)).toHaveLength(TIERS.length);
    for (const name of ["Planning your stack", "Two T-spins from one build", "T-spin singles and minis", "Kicks that matter", "Spins of the other pieces", "The kinds of donation"])
      expect(count(html, name), name).toBe(1);
  });
  it("shows the best rush once there is one", () => {
    expect(spin(run("spin:rush", 7))).toContain("Best score: 7");
  });
});

describe("T-spin vision", () => {
  it("starts a streak with one button, and says what a storm is", () => {
    const html = vision();
    expect(html).toMatch(/class="button primary"[^>]*>Start streak</);
    expect(html).toContain(`${STORM_MS / 60_000} minutes`);
    expect(count(html, "T-spin vision")).toBe(0);
    expect(count(html, "10 questions")).toBe(1);
  });
  it("shows a best only where there is one", () => {
    expect(count(vision(run("vision:streak", 12)), "Best")).toBe(1);
  });
});

describe("the openers", () => {
  it("shows the target with its credit, and one button that starts a bag", () => {
    for (const { id } of OPENERS) {
      const html = page(OpenerScreen, { id });
      expect(html, id).toMatch(/class="button primary"[^>]*>Start</);
      expect(visible(html), id).toContain("Board from");
      expect(closed(html), id).toEqual(["How it works"]);
    }
  });
  it("keeps what counts in the choice one click away", () => {
    const html = page(OpenerChoiceScreen);
    expect(closed(html)).toEqual(["What counts"]);
    expect(visible(html)).toContain("You can hold one piece, and the mirrored board counts too.");
  });
});

it("names a lesson once, and starts it with one button", () => {
  for (const lesson of LESSONS) {
    const html = page(LessonScreen, { id: lesson.id });
    // The header is outside the page's own text.
    expect(html.split(`>${lesson.title}<`).length - 1, lesson.id).toBe(1);
    expect(visible(html), lesson.id).toContain(lesson.whenToUse);
    expect(closed(html), lesson.id).toEqual(["Why it matters", "Common mistakes"]);
    expect(html.match(/button primary/g), lesson.id).toHaveLength(1);
  }
});

it("keeps the goal of the DAS drill in sight and its background folded", () => {
  const html = page(ChargeScreen);
  expect(visible(html)).toContain("Keep 80% of the chances");
  expect(closed(html)).toEqual(["When to hold and when to let go", "How the best players do it"]);
});
