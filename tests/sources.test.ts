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
import { STRUCTURES } from "../src/core/structures";
import { LessonRecognize } from "../src/ui/LessonRecognize";
import { PuzzlePanel } from "../src/ui/PuzzlePanel";
import { SourceNote } from "../src/ui/SourceNote";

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
});

describe("credit for the boards of the wiki", () => {
  it("is on every structure", () => {
    for (const s of STRUCTURES) expect(s.source.url, s.id).toMatch(/^https:\/\/harddrop\.com\/wiki\/./);
  });
  it("is beside every structure puzzle", () => {
    for (const s of STRUCTURES) {
      const def = PUZZLES.find((p) => p.id === s.id);
      if (def) expect(panel(def), s.id).toContain(`href="${s.source.url}"`);
    }
  });
  it("is beside every build and practice of a structure lesson, mirrored too", () => {
    const defs = LESSONS.filter((l) => l.id !== "overhangs").flatMap((l) => l.steps.flatMap((s) =>
      s.kind === "guided" ? [s.puzzle] : s.kind === "practice" ? practiceQueue(s.puzzles) : []));
    expect(defs).toHaveLength(18);
    for (const def of defs) {
      expect(panel(def), def.id).toMatch(/href="https:\/\/harddrop\.com\/wiki\//);
      expect(panel(def), def.id).toContain(LICENSE.name);
    }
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

it("docs/SOURCES.md lists every page of the wiki that the app has a board from", () => {
  const doc = readFileSync("docs/SOURCES.md", "utf8");
  const sources = [
    ...STRUCTURES.map((s) => s.source),
    ...LESSONS.flatMap((l) => l.steps.flatMap((s) => (s.kind === "guided" && s.puzzle.from ? [s.puzzle.from] : []))),
    ...DONATION_CARDS.flatMap((c) => c.examples.map((e) => e.source)),
    ...OPENER_CARDS.flatMap((c) => c.sources),
    ...GUIDES.flatMap((g) => guideExamples(g).map((e) => e.source)),
  ];
  const cited = readFileSync("src/core/openerNames.ts", "utf8").match(/harddrop\.com\/wiki\/[^,\s]+/g)!.map((url) => `https://${url}`);
  const urls = new Set([...sources.flatMap((s) => s.url ?? []), ...cited]);
  expect(urls.size).toBeGreaterThan(20);
  for (const url of urls) expect(doc).toContain(`(${url})`);
  expect(doc).toContain(LICENSE.url);
});

it("nothing in the app comes from a site that allows no reuse", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css|json)$/.test(f));
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((f) => /four\.lol/i.test(readFileSync(`src/${f}`, "utf8")))).toEqual([]);
});
