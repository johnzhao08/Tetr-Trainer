import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { sourceText } from "../src/core/matchStarts";
import { emptyProgress } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";
import { DrillResults } from "../src/ui/DrillResults";
import { closed } from "./support/visible";

const noop = () => {};
function results(id: string) {
  const { drill, stage } = findDrill(id)!;
  const session = new DrillSession(drill, 2, defaultSettings());
  session.status = "failed";
  const html = renderToString(
    createElement(DrillResults, {
      session, stage, before: [], onRetry: noop, onRetryFrom: noop,
      onPractise: () => "none" as const,
      outcome: { progress: emptyProgress(), priorBest: null, newBest: false, assisted: false, saved: true },
    }),
  ).replace(/<!-- -->/g, "");
  return { session, html };
}

describe("match drill results", () => {
  it("compares you with the pro and offers the pro's moves", () => {
    const { session, html } = results("match-dig");
    expect(closed(html)).toContain("Compare with the pro");
    expect(html).toContain(`${session.start!.rank} player: ${session.start!.pieces} pieces`);
    expect(html).toContain(sourceText(session.start!));
    expect(html).toContain("Watch how the pro did it");
    expect(html).toContain(`Move 1 of ${session.start!.pieces}`);
    expect(html).toContain(">Previous</button>");
    expect(html).toContain(">Next</button>");
    expect(html).toContain("Next board");
    expect(html).not.toContain("Retry drill");
  });
  it("has no viewer when the start has no moves", () => {
    const { html } = results("match-survive");
    expect(closed(html)).toContain("Compare with the pro");
    expect(html).not.toContain("Watch how the pro did it");
  });
  it("leaves other drills alone", () => {
    const { html } = results("cheese-10");
    expect(html).not.toContain("Compare with the pro");
    expect(html).toContain("Retry");
  });
});
