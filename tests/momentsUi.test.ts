import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRun, finishRun } from "../src/core/drillRun";
import { beats, HARD_MOMENTS } from "../src/core/hardMoments";
import type { HardMoment } from "../src/core/hardMoments";
import { loadMoments, MOMENTS_KEY, saveMoments } from "../src/core/momentStore";
import { emptyProgress } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";
import { DrillIntro } from "../src/ui/DrillIntro";
import { DrillResults } from "../src/ui/DrillResults";
import { DrillScreen } from "../src/ui/DrillScreen";
import { FoundMoments, YourMoments } from "../src/ui/HardMoments";
import { memory } from "./support/memory";

const noop = () => {};
const html = (node: ReturnType<typeof createElement>) => renderToString(node).replace(/<!-- -->/g, "");
const NOON = new Date(2026, 11, 20, 12).getTime();
const hard = (id: string, over: Partial<HardMoment> = {}): HardMoment => ({
  id, at: NOON, round: 3, rows: "XXXX.XXXXX", queue: "TIOSZJLTIOSZJLTIOSZJL", hold: null, b2b: -1, combo: -1,
  incoming: [], later: [], then: { pieces: 14, attack: 9, dug: 4, lost: false }, ...over,
});
const LOST = { then: { pieces: 6, attack: 1, dug: 0, lost: true } };
const browser = (...moments: HardMoment[]) => {
  const s = memory();
  saveMoments(s, moments);
  vi.stubGlobal("localStorage", s);
  return s;
};
/** A run of three pieces, so that it ends alive. */
function finished(moment: HardMoment, s: ReturnType<typeof memory>, before?: (run: ReturnType<typeof createRun>) => void) {
  const run = createRun({ ...HARD_MOMENTS, end: { pieces: 3 }, moments: [moment] }, 1, defaultSettings());
  before?.(run);
  while (run.session.status === "playing") {
    run.session.keyDown("hardDrop");
    run.session.keyUp("hardDrop");
  }
  const outcome = finishRun(s, run, "run", NOON);
  return { run, outcome };
}
const results = ({ run: { session }, outcome }: ReturnType<typeof finished>) =>
  html(createElement(DrillResults, {
    session, stage: null, outcome, before: [], onRetry: noop, onRepeat: noop, onRetryFrom: noop, onPractise: () => "none" as const,
  }));
afterEach(() => vi.unstubAllGlobals());

describe("a run on a hard moment", () => {
  it("marks it beaten, but not with help", () => {
    const s = browser(hard("a", LOST), hard("b"));
    expect(finished(hard("a", LOST), s, (run) => run.markPeeked()).outcome.beaten).toBe(false);
    const undone = finished(hard("a", LOST), s, ({ session, controller }) => {
      session.keyDown("hardDrop");
      session.keyUp("hardDrop");
      controller.undo();
    });
    expect(undone.outcome).toMatchObject({ assisted: true, beaten: false });
    expect(loadMoments(s).some((m) => m.beaten)).toBe(false);
    expect(finished(hard("a", LOST), s).outcome.beaten).toBe(true);
    expect(loadMoments(s).map((m) => [m.id, !!m.beaten])).toEqual([["a", true], ["b", false]]);
    // Three pieces without a line are not better than 9 lines sent.
    expect(finished(hard("b"), s).outcome.beaten).toBe(false);
    expect(beats(hard("b"), { survived: true, attack: 10, dug: 4 })).toBe(true);
  });

  it("says so when the browser did not save that it is beaten", () => {
    const s = browser(hard("a", LOST));
    const setItem = (k: string, v: string) => { if (k === MOMENTS_KEY) throw new Error("quota"); return s.setItem(k, v); };
    const run = finished(hard("a", LOST), { ...s, setItem });
    expect(run.outcome).toMatchObject({ beaten: true, saved: false });
    expect(results(run)).toContain("progress was not saved");
  });

  it("shows you then and now, and what is left to beat", () => {
    const s = browser(hard("a", LOST), hard("b"));
    const won = results(finished(hard("a", LOST), s));
    expect(won).toMatch(/<h2[^>]*>Beaten</);
    expect(won).toContain("Then: 1 line of attack and 0 garbage lines dug in 6 pieces, and you lost the round.");
    expect(won).toContain("Now: 0 lines of attack and 0 garbage lines dug in 3 pieces.");
    expect(won).toContain("1 of 2 still to beat.");
    const not = results(finished(hard("b"), s));
    expect(not).toMatch(/<h2[^>]*>Not beaten yet</);
    expect(not).toMatch(/Attack and garbage dug<.*?>0<.*?goal: more than 13</);
    const helped = results(finished(hard("b"), s, (run) => run.markPeeked()));
    expect(helped).toContain("You looked at the best move");
    for (const out of [won, not, helped]) {
      for (const text of ["Next board", "Same board again"]) expect(out).toContain(text);
      // Nothing of the stages, and no best over boards that differ.
      for (const text of ["Gates for", "Best before", "New best", "Goals of"]) expect(out).not.toContain(text);
    }
  });
});

describe("where hard moments are found", () => {
  const intro = (moments: HardMoment[]) =>
    html(createElement(DrillIntro, { def: { ...HARD_MOMENTS, moments }, stage: null, progress: emptyProgress(), active: true, onStart: noop }));

  it("has an intro that says when one is beaten", () => {
    const out = intro([hard("a", { beaten: true }), hard("b"), hard("c")]);
    expect(out).toContain("2 of 3 still to beat");
    expect(out).toContain("Stay alive, and send and dig more lines in total than you did then. Where you lost the round, staying alive is enough.");
    expect(out).toContain(">Start</button>");
    for (const text of ["Gates for", "Personal best"]) expect(out).not.toContain(text);
  });

  const screen = () =>
    html(createElement(DrillScreen, { id: HARD_MOMENTS.id, player: { version: 1, rank: null }, settings: defaultSettings(), onHome: noop }));

  it("says where they come from when there are none", () => {
    browser();
    // The Progress tab has a button for it instead.
    expect(html(createElement(YourMoments, { moments: [], onStart: noop }))).toBe("");
    for (const out of [intro([]), screen()]) {
      expect(out).toContain("Review a replay");
      expect(out).not.toContain(">Start");
    }
  });

  it("opens the drill with those of this browser", () => {
    browser(hard("a", { beaten: true }));
    for (const text of ["All beaten.", ">Start</button>"]) expect(screen()).toContain(text);
  });

  it("lists what a replay gave, and counts all on the Progress tab", () => {
    const list = html(createElement(FoundMoments, { moments: [hard("r/3/31"), hard("r/5/20", LOST)] }));
    expect(list).toContain("Round 3, from piece 32");
    expect(list).toContain("9 lines of attack and 4 garbage lines dug in 14 pieces.");
    expect(list).toContain("1 line of attack and 0 garbage lines dug in 6 pieces, and you lost the round.");
    expect(list.match(/<svg[^>]*mini-board/g)).toHaveLength(2);
    // Its button is the main one of the review, above it.
    expect(list).not.toContain("<button");
    expect(html(createElement(FoundMoments, { moments: [] }))).toContain("no stretch that cost you much");
    const all = html(createElement(YourMoments, { moments: [hard("a", { beaten: true }), hard("b")], onStart: noop }));
    expect(all).toContain("1 of 2 still to beat");
    expect(all).toContain("Play your hard moments");
  });
});
