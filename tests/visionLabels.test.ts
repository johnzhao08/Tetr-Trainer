import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaultSettings } from "../src/core/settings";
import { LICENSE } from "../src/core/sources";
import { STRUCTURES } from "../src/core/structures";
import { generateQuestion } from "../src/core/vision";
import type { VisionKind } from "../src/core/vision";
import { VisionRun } from "../src/core/visionRun";
import { VisionPlay } from "../src/ui/VisionPlay";

const html = (kind: VisionKind, seed: number, feedback = false) => {
  const run = new VisionRun(`practice:${kind}`, seed, 0, generateQuestion);
  const out = renderToString(
    createElement(VisionPlay, {
      run, now: 0, settings: defaultSettings(), suspended: false,
      feedback: feedback ? { right: true, detail: "" } : null,
      onAnswer: () => {}, onNext: () => {}, onQuit: () => {},
    }),
  );
  return { run, out: out.replace(/<!-- -->/g, "") };
};

/** The page, its link and the licence. */
const expectCredit = (out: string, id: string) => {
  const { title, url } = STRUCTURES.find((s) => s.id === id)!.source;
  for (const text of [`>${title}</a>`, `href="${url}"`, `href="${LICENSE.url}"`]) expect(out).toContain(text);
};

/** The wiki and its licence, but no page: that would tell the answer. */
const expectWiki = (out: string) => {
  expect(out.match(/harddrop\.com\/wiki\/[^"]*/g)).toEqual(["harddrop.com/wiki/"]);
  expect(out).toContain(`href="${LICENSE.url}"`);
};

describe("vision source labels", () => {
  it("labels generated positions and cites sourced ones", () => {
    const seen = { generated: 0, drawn: 0, built: 0 };
    for (const kind of ["findSlot", "whichPiece"] as const)
      for (let seed = 1; seed < 12; seed++) {
        const { run, out } = html(kind, seed);
        const { source } = run.question;
        if (source === "generated") {
          seen.generated++;
          expect(out).toContain("Generated position");
          expect(out).not.toContain("Hard Drop");
          continue;
        }
        seen[source.built ? "built" : "drawn"]++;
        expect(out).not.toContain("Generated position");
        expect(out).toContain(source.built ? "Random pieces on a position from the" : "Position from the");
        expectWiki(out);
        const { out: after } = html(kind, seed, true);
        expect(after).toContain(source.built ? "Random pieces on a board from" : "Board from");
        expectCredit(after, source.structure);
      }
    for (const [name, count] of Object.entries(seen)) expect(count, name).toBeGreaterThan(0);
  });

  it("says the same before every yes or no, as only a yes is built on the wiki", () => {
    const before: Record<string, Set<string>> = { true: new Set(), false: new Set() };
    for (let seed = 1; seed < 25; seed++) {
      const { run: { question: q }, out } = html("noSlot", seed);
      if (q.kind !== "noSlot") throw new Error("expected a yes or no question");
      before[String(q.answer)].add(out.match(/<p[^>]*vision-source.*?<\/p>/)![0]);
      expectWiki(out);
      const { out: after } = html("noSlot", seed, true);
      if (q.source === "generated") expect(after).toContain("Generated position");
      else expectCredit(after, q.source.structure);
    }
    expect(before.true.size).toBe(1);
    expect(before.false).toEqual(before.true);
  });

  it("structure questions offer four named choices and hide the answer", () => {
    const { run, out } = html("structure", 4);
    const q = run.question;
    if (q.kind !== "structure") throw new Error("expected a structure question");
    expect(out).toContain("Which structure is this?");
    expect(out).not.toContain("Generated position");
    expect(out.match(/<kbd>/g)).toHaveLength(4);
    // The page is called like the answer.
    expectWiki(out);
    expectCredit(html("structure", 4, true).out, q.answer);
  });
});
