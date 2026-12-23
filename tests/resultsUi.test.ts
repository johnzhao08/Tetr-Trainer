import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { recommendedStage, STAGES, STRETCH } from "../src/core/curriculum";
import { drillGates, gateText } from "../src/core/drillLookup";
import type { Outcome } from "../src/core/drillRun";
import { DrillSession } from "../src/core/drillSession";
import { firstUnpassedDrill } from "../src/core/level";
import { emptyProgress, recordSession } from "../src/core/progress";
import type { MetricId, Progress } from "../src/core/progress";
import { PuzzleSession } from "../src/core/puzzle";
import { PUZZLES } from "../src/core/puzzles";
import { defaultSettings } from "../src/core/settings";
import { DrillResults } from "../src/ui/DrillResults";
import { PuzzleResult } from "../src/ui/PuzzleResult";

const noop = () => {};
const strip = (html: string) => html.replace(/<!-- -->/g, "");
const clean = STAGES.find((s) => s.id === "clean-stacking")!;
const quads = clean.drills.find((d) => d.id === "quads-40l")!;
const controls = STAGES.find((s) => s.id === "controls")!;

const add = (p: Progress, drillId: string, metrics: Partial<Record<MetricId, number>>) =>
  recordSession(p, {
    id: `${drillId}-${p.sessions.length}`,
    drillId,
    endedAt: p.sessions.length + 1,
    durationMs: 1000,
    completed: true,
    metrics,
  });

// Renders the results screen for a finished quads run with the given progress.
function results(progress: Progress, onNext?: (id: string) => void, def = quads, assisted = false): string {
  const session = new DrillSession(def, 1, defaultSettings());
  session.status = "complete";
  const outcome: Outcome = { progress, priorBest: null, newBest: false, assisted, saved: true };
  return strip(
    renderToString(
      createElement(DrillResults, {
        session, stage: clean, outcome, before: [], onRetry: noop, onRetryFrom: noop,
        onPractise: () => ({ ok: false, reason: "n/a" }) as never, onNext, onHome: noop,
      }),
    ),
  );
}

// The button whose label starts with `text`, as rendered markup.
const button = (html: string, text: string) =>
  html.match(new RegExp(`<button class="[^"]*"[^>]*>(?:<svg.*?</svg>)?${text}`))?.[0] ?? "";

describe("drill results actions", () => {
  const passed = add(emptyProgress(), quads.id, { timeMs: 80000, violations: 0 });
  const failed = add(emptyProgress(), quads.id, { timeMs: 120000, violations: 0 });

  it("leads with the next unpassed drill after a pass", () => {
    const next = firstUnpassedDrill(passed, recommendedStage(passed));
    expect(next.id).not.toBe(quads.id);
    const html = results(passed, noop);
    expect(html).toContain(`Passed. Up next: ${next.title}.`);
    expect(button(html, `Next: ${next.title}`)).toContain("button primary");
    expect(button(html, "Retry<")).not.toContain("primary");
    expect(html).not.toContain("Retry drill");
    expect(html).toContain(">Home</button>");
  });

  it("makes retry primary after a pass when there is nowhere to go next", () => {
    const html = results(passed);
    expect(html).toContain("Passed. Run it again to push your best");
    expect(html).not.toContain("Next:");
    expect(button(html, "Retry drill")).toContain("button primary");
  });

  it("makes retry primary and offers no next drill before the gate is met", () => {
    const html = results(failed, noop);
    expect(html).toContain("Not passed yet. Another run counts toward the gate.");
    expect(html).not.toContain("Next:");
    expect(button(html, "Retry drill")).toContain("button primary");
  });

  it("mentions no gate after a drill that has none", () => {
    const sprint = clean.drills.find((d) => d.id === "sprint-40")!;
    const html = results(emptyProgress(), noop, sprint);
    expect(html).not.toContain("counts toward the gate");
    expect(html).toContain("Not passed yet. Finish one run to pass it.");
    expect(results(emptyProgress(), noop, sprint, true)).toContain(
      "Not passed yet. Finish one run without undo or retry from here to pass it.",
    );
  });

  it("lists the drill's own gate on the results screen", () => {
    const html = results(failed, noop);
    expect(html).toContain(`aria-label="What passes ${quads.title}"`);
    expect(html).toContain(gateText(clean.gates[0]));
  });
});

describe("drillGates", () => {
  it("returns only the required gates for that drill", () => {
    const gates = drillGates(controls, "finesse-live");
    expect(gates.length).toBeGreaterThan(0);
    expect(gates.every((g) => g.drillId === "finesse-live" && g.label !== STRETCH)).toBe(true);
    expect(controls.gates.some((g) => g.drillId === "finesse-live" && g.label === STRETCH)).toBe(true);
    expect(drillGates(clean, "slow-room")).toEqual([]);
  });
});

describe("puzzle result actions", () => {
  const def = PUZZLES[0];
  const render = (status: "solved" | "failed", onNext: (() => void) | null) => {
    const session = new PuzzleSession(def, 1, defaultSettings());
    session.status = status;
    return strip(
      renderToString(
        createElement(PuzzleResult, { session, def, canUndo: false, onRetry: noop, onUndo: noop, onNext }),
      ),
    );
  };

  it("makes retry primary after a failed puzzle", () => {
    expect(button(render("failed", noop), "Retry")).toContain("button primary");
  });

  it("makes next primary and retry secondary after a solve", () => {
    const html = render("solved", noop);
    expect(button(html, "Next puzzle")).toContain("button primary");
    expect(button(html, "Retry")).not.toContain("primary");
  });

  it("keeps retry primary after a solve with no next puzzle", () => {
    expect(button(render("solved", null), "Retry")).toContain("button primary");
  });
});
