import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MATCH_PUZZLES } from "../src/core/matchPuzzles";
import { emptyProgress, recordSession } from "../src/core/progress";
import type { Progress } from "../src/core/progress";
import { TIERS } from "../src/core/spinVision";
import { HomeScreen } from "../src/ui/HomeScreen";
import { SpinMenu } from "../src/ui/SpinMenu";
import { SpinRushResults } from "../src/ui/SpinRushResults";

const noop = () => {};
const menu = (progress: Progress) =>
  renderToStaticMarkup(createElement(SpinMenu, { progress, onTier: noop, onRush: noop, onGuide: noop }));
const results = (props: Partial<Parameters<typeof SpinRushResults>[0]>) =>
  renderToStaticMarkup(
    createElement(SpinRushResults, {
      score: 5, priorBest: 3, saved: true, missed: MATCH_PUZZLES.slice(0, 2),
      onTry: noop, onAgain: noop, onMenu: noop, ...props,
    }),
  );
const tries = (marks: number[]) =>
  marks.reduce((acc, ok, i) => recordSession(acc, {
    id: `s${i}`, drillId: "spin:hand", endedAt: i, durationMs: 1, completed: true,
    metrics: { score: ok, accuracy: ok },
  }), emptyProgress());

describe("spin vision screens", () => {
  it("shows every tier with its status and the rush card", () => {
    const html = menu(emptyProgress());
    for (const { title, description } of TIERS) {
      expect(html).toContain(title);
      expect(html).toContain(description);
    }
    expect(html.match(/class="mini-board"/g)).toHaveLength(TIERS.length);
    expect(html).toContain("Rush");
    expect(html).toContain("No runs yet");
    expect(menu(tries([1, 1, 1, 1, 1, 1, 1, 0, 0, 0]))).toContain("7 of the last 10 on the first try");
    expect(menu(tries([1, 1, 1, 1, 1, 1, 1, 1, 0, 0]))).toContain("Passed");
  });
  it("puts the donations in a part of their own", () => {
    const html = menu(emptyProgress());
    const at = html.indexOf('id="spin-donations"');
    expect(at).toBeGreaterThan(html.indexOf("All clears"));
    for (const { id, title } of TIERS)
      expect(html.indexOf(`<strong>${title}</strong>`) > at, id).toBe(id.startsWith("donate-"));
  });
  it("lists the score, best score and missed puzzles", () => {
    const html = results({});
    expect(html).toContain("New best");
    expect(html).toContain("Best score: 5");
    expect(html.match(/>Try it</g)).toHaveLength(2);
    // The titles can be the same, so the number tells them apart.
    for (const i of [0, 1])
      expect(html).toContain(
        `aria-label="Try missed puzzle ${i + 1} of 2: ${MATCH_PUZZLES[i].title}"`,
      );
    const lower = results({ priorBest: 9, missed: [], saved: false });
    expect(lower).toContain("Best score: 9");
    expect(lower).not.toContain("New best");
    expect(lower).toContain("not saved");
  });
  it("opens from the Puzzles tab on home", () => {
    const html = renderToStaticMarkup(
      createElement(HomeScreen, {
        tab: "puzzles", onTab: noop, player: { version: 1, rank: null }, onPlayer: noop, onStart: noop, freeplayActive: false, onFreeplay: noop, onReplay: noop, onOpen: noop,
        instantSoftDrop: false, onReviewOpener: noop, onHandling: noop, onDecision: noop,
        onDrill: noop, onVision: noop, onPuzzle: noop, onPuzzleSet: noop, onLesson: noop,
        onSettings: noop, onSpinVision: noop,
      }),
    );
    expect(html).toContain("Open Spin vision");
    expect(html.indexOf("Spin vision")).toBeLessThan(html.indexOf("Your puzzles"));
  });
});
