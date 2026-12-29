import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DONATION_CARDS } from "../src/core/donationCards";
import { GUIDES, guideExamples } from "../src/core/guides";
import { LESSONS } from "../src/core/lessons";
import { practiceQueue } from "../src/core/lesson";
import { OPENER_CARDS } from "../src/core/openerCards";
import { PuzzleSession } from "../src/core/puzzle";
import type { PuzzleDef } from "../src/core/puzzle";
import { PUZZLES } from "../src/core/puzzles";
import { defaultSettings } from "../src/core/settings";
import { hardDrop, LICENSE, realMatch } from "../src/core/sources";
import type { BoardSource } from "../src/core/sources";
import { itemId } from "../src/core/openerReview";
import { OPENERS } from "../src/core/openers";
import { SCENARIO_MODULES } from "../src/core/scenarios";
import { STRUCTURES } from "../src/core/structures";
import { BASIC_T_SPIN_SOURCE } from "../src/core/tSpinDrill";
import { OpenersMet } from "../src/ui/FoeSection";
import { LessonRecognize } from "../src/ui/LessonRecognize";
import { PuzzlePanel } from "../src/ui/PuzzlePanel";
import { OpenerScreen } from "../src/ui/OpenerScreen";
import { ScenarioScreen } from "../src/ui/ScenarioScreen";
import { SourceNote } from "../src/ui/SourceNote";
import { TSpinDrillScreen } from "../src/ui/TSpinDrillScreen";

const plain = (html: string) => html.replace(/<!-- -->/g, "");
const note = (sources: BoardSource[]) => plain(renderToString(createElement(SourceNote, { sources })));
const panel = (def: PuzzleDef) => plain(renderToString(createElement(PuzzlePanel, {
  def, progress: new PuzzleSession(def, 1, defaultSettings()).progress, pieces: 0, seconds: 0,
  hintShown: false, onHint: () => {}, settings: defaultSettings(),
})));

describe("where a board comes from", () => {
  it("links the page of the wiki and names its licence", () => {
    const html = note([hardDrop("Super T-Spin Double"), realMatch("X+", "December 2026")]);
    expect(html).toContain('href="https://harddrop.com/wiki/Super_T-Spin_Double"');
    expect(html).toContain("Hard Drop: Super T-Spin Double</a>");
    expect(html).toContain(`href="${LICENSE.url}"`);
    expect(html).toContain("a real TETRA LEAGUE match, X+ rank, December 2026");
  });
  it("names no licence for a board of our own", () => {
    expect(note([realMatch("S", "November 2026")])).not.toContain(LICENSE.name);
  });
  it("puts the licence behind the pages it is for, and not behind a match", () => {
    const text = (sources: BoardSource[]) => note(sources).replace(/<[^>]+>/g, "");
    const match = realMatch("X+", "December 2026");
    const said = `Board from Hard Drop: Hook, Hard Drop: Nuki (${LICENSE.name}), ${match.title}`;
    expect(text([hardDrop("Hook"), match, hardDrop("Nuki")])).toBe(said);
    expect(text([match])).toBe(`Board from ${match.title}`);
  });
});

describe("credit for the boards of the wiki", () => {
  it("is on every structure", () => {
    for (const s of STRUCTURES) expect(s.source.url, s.id).toMatch(/^https:\/\/harddrop\.com\/wiki\/./);
  });
  it("is beside every puzzle", () => {
    for (const s of STRUCTURES)
      // A Kaidan is only in the lessons.
      expect(PUZZLES.find((p) => p.id === s.id)?.from, s.id).toEqual(s.id === "kaidan" ? undefined : s.source);
    expect(PUZZLES).toHaveLength(10);
    for (const def of PUZZLES) {
      expect(def.from!.url, def.id).toMatch(/^https:\/\/harddrop\.com\/wiki\/./);
      expect(panel(def), def.id).toContain(`href="${def.from!.url}"`);
      expect(panel(def), def.id).toContain(LICENSE.name);
    }
  });
  it("is beside every build and practice of a lesson, mirrored too", () => {
    const defs = LESSONS.flatMap((l) => l.steps.flatMap((s) =>
      s.kind === "guided" ? [s.puzzle] : s.kind === "practice" ? practiceQueue(s.puzzles) : []));
    expect(defs).toHaveLength(23);
    for (const def of defs) {
      expect(panel(def), def.id).toContain(`href="${def.from!.url}"`);
      expect(panel(def), def.id).toContain(LICENSE.name);
    }
    const page = (id: string) => defs.find((d) => d.id === `lesson-overhangs-${id}`)!.from!.title;
    expect([..."IJLSZ"].map(page)).toEqual([
      "Hard Drop: T-Spin Double Overhang Setups",
      "Hard Drop: T-Spin Double Overhang Setups",
      "Hard Drop: T-Spin Triple Overhang Setups",
      "Hard Drop: T-Spin Double Overhang Setups",
      "Hard Drop: T-Spin Double Overhang Setups",
    ]);
  });
  it("is on every opener drill, in both of its screens", () => {
    const props = { settings: defaultSettings(), onHome: () => {} };
    for (const [id, module] of Object.entries(SCENARIO_MODULES)) {
      expect(module.source.url, id).toMatch(/^https:\/\/harddrop\.com\/wiki\/./);
      const html = plain(renderToString(createElement(ScenarioScreen, { module, ...props })));
      expect(html, id).toContain(`href="${module.source.url}"`);
      expect(html, id).toContain(LICENSE.name);
    }
    for (const { id, canonical } of OPENERS)
      // The list of first bags, and a due one that starts right away.
      for (const initialItem of [undefined, itemId({ opener: id, bag: canonical[0], mirror: false })]) {
        const html = renderToString(createElement(OpenerScreen, { id, initialItem, ...props }));
        expect(html.includes("choose a first bag"), id).toBe(!initialItem);
        expect(html, id).toContain(`href="${SCENARIO_MODULES[id].source.url}"`);
        expect(html, id).toContain(LICENSE.name);
      }
  });
  it("is on the T-spin drill, for its board and for the example", () => {
    const html = ([1, 2, 3, 4] as const).map((firstStep) =>
      renderToString(createElement(TSpinDrillScreen, { firstStep, settings: defaultSettings(), onHome: () => {} })));
    const { url } = SCENARIO_MODULES["tki-opener"].source;
    expect(html.map((h) => h.includes(`href="${BASIC_T_SPIN_SOURCE.url}"`))).toEqual([true, true, false, false]);
    expect(html.map((h) => h.includes(`href="${url}"`))).toEqual([false, false, true, false]);
    expect(html.map((h) => h.includes(LICENSE.name))).toEqual([true, true, true, false]);
  });
  it("is under the first bags of openers met in a match", () => {
    const met = Object.fromEntries(OPENER_CARDS.map(({ id }) => [id, { rounds: 1, won: 1, lost: 0 }]));
    const html = renderToString(createElement(OpenersMet, { openers: { rounds: 11, met }, title: "", text: "", enough: 1, onStart: () => {} }));
    for (const { sources } of OPENER_CARDS) expect(html).toContain(`href="${sources[0].url}"`);
  });
  it("is under the four boards of a round, in an order that gives nothing away", () => {
    for (const lesson of LESSONS)
      for (const step of lesson.steps) {
        if (step.kind !== "recognize") continue;
        for (const { sources } of step.rounds) {
          expect(sources).toHaveLength(4);
          expect(sources.map((s) => s.title)).toEqual(sources.map((s) => s.title).sort());
        }
        const html = plain(renderToString(createElement(LessonRecognize, { rounds: step.rounds, name: "", active: true, onDone: () => {} })));
        for (const { url } of step.rounds[0].sources) expect(html).toContain(`href="${url}"`);
      }
  });
});

/** Every source that a screen names. */
const sources = [
  ...STRUCTURES.map((s) => s.source),
  ...PUZZLES.flatMap((p) => p.from ?? []),
  ...Object.values(SCENARIO_MODULES).map((m) => m.source),
  BASIC_T_SPIN_SOURCE,
  ...LESSONS.flatMap((l) => l.steps.flatMap((s) => (s.kind === "guided" && s.puzzle.from ? [s.puzzle.from] : []))),
  ...DONATION_CARDS.flatMap((c) => c.examples.map((e) => e.source)),
  ...OPENER_CARDS.flatMap((c) => c.sources),
  ...GUIDES.flatMap((g) => guideExamples(g).map((e) => e.source)),
];

it("docs/SOURCES.md lists every page of the wiki that the app has a board from", () => {
  const doc = readFileSync("docs/SOURCES.md", "utf8");
  const cited = readFileSync("src/core/openerNames.ts", "utf8").match(/harddrop\.com\/wiki\/[^,\s]+/g)!.map((url) => `https://${url}`);
  const urls = new Set([...sources.flatMap((s) => s.url ?? []), ...cited]);
  expect(urls.size).toBeGreaterThan(20);
  for (const url of urls) expect(doc).toContain(`(${url})`);
  expect(doc).toContain(LICENSE.url);
});

it("every board is from the Hard Drop wiki or from a real match", () => {
  for (const { title, url } of sources)
    if (url) expect(url).toMatch(/^https:\/\/harddrop\.com\/wiki\/./);
    else expect(title).toMatch(/^a real TETRA LEAGUE match, /);
});

it("nothing in the app names a page or database that allows no reuse", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css|json)$/.test(f));
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((f) => /four\.lol|eyevy|winternebs\.github|tetrio\.wiki/i.test(readFileSync(`src/${f}`, "utf8")))).toEqual([]);
});
