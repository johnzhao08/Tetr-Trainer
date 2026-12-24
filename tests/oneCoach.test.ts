// The older coach no longer speaks during puzzles, lessons and openers.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { OpenerRun } from "../src/core/openerRun";
import { openerById } from "../src/core/openers";
import { PuzzleSession } from "../src/core/puzzle";
import type { PuzzleDef } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { OpenerResult } from "../src/ui/OpenerScreen";
import { PuzzlePanel } from "../src/ui/PuzzlePanel";

const noop = () => {};
const html = (node: ReturnType<typeof createElement>) => renderToString(node).replace(/<!-- -->/g, "");
const settings = defaultSettings();
const def: PuzzleDef = {
  id: "a", title: "Flat", themes: ["x"], prompt: "Place it well.", explanation: "e",
  position: { rows: [], queue: ["O", "I"], hold: null },
  goal: { kind: "tspin", lines: 2 }, pieceLimit: 2, guide: [],
};

it("grades no puzzle piece while you solve", () => {
  const session = new PuzzleSession(def, 1, settings);
  session.keyDown("hardDrop");
  expect(session.reviews).toHaveLength(1);
  const props = { def, progress: session.progress, pieces: 1, seconds: 0, hintShown: false, onHint: noop, settings };
  const panel = html(createElement(PuzzlePanel, { ...props, review: session.reviews[0] } as typeof props));
  expect(panel).toContain("Place it well.");
  expect(panel).not.toMatch(/Coach|puzzle-chip/);
});

it("says how an opener went without grading its pieces", () => {
  const run = new OpenerRun(1, settings, openerById("tki-opener")!, "ILZOSJT");
  Object.assign(run, { stage: "done", buildPieces: 7, buildMs: 5000 });
  expect(html(createElement(OpenerResult, { run }))).toBe(
    "Build succeeded in 5.0s with 7 pieces. Continuation: APP 0.00 over 0 pieces.");
});
