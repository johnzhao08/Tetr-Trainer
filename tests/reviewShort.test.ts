// A replay review, a decision and the end of a quick run at first sight: the answer, one main
// button, and the rest one click away.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compare } from "../src/core/decision";
import { DECISIONS, lessonFor } from "../src/core/decisions";
import type { Foe } from "../src/core/foes";
import { MatchReview } from "../src/core/matchReview";
import { defaultSettings } from "../src/core/settings";
import type { Verdict } from "../src/core/verdict";
import { DecisionScreen, Result } from "../src/ui/DecisionScreen";
import { FoeSection } from "../src/ui/FoeSection";
import type { OpenReplay } from "../src/ui/openReplay";
import { ReplayScreen } from "../src/ui/ReplayScreen";
import { SpinRushResults } from "../src/ui/SpinRushResults";
import { MATCH_PUZZLES } from "../src/core/matchPuzzles";
import { MATCH } from "./support/replays";
import { closed, visible, wordCount } from "./support/visible";

const noop = () => {};
const html = (node: ReturnType<typeof createElement>) =>
  renderToString(node).replace(/<!-- -->/g, "").replaceAll("&#x27;", "'");
const nested = (page: string) => {
  let [depth, most] = [0, 0];
  for (const [tag] of page.matchAll(/<\/?details/g)) most = Math.max(most, (depth += tag === "<details" ? 1 : -1));
  return most > 1;
};

/** Checks that all of them are on the page, in this order. */
function inOrder(page: string, ...texts: string[]) {
  let from = 0;
  for (const text of texts) {
    const at = page.indexOf(text, from);
    expect(at, text).toBeGreaterThanOrEqual(from);
    from = at + text.length;
  }
}

/** Two rounds, one won and one lost, read to the end, with a costly stretch in each. */
function read(done = true): OpenReplay {
  const [{ name, games: [game] }] = MATCH.players;
  const match = new MatchReview(MATCH, { name, games: [true, false].map((won, round) => ({ ...game, won, round })) });
  for (const round of match.rounds) {
    if ("error" in round) throw new Error(round.error);
    for (const entry of done ? round.log.entries : []) {
      const { index, landing } = entry.placement;
      const loss = [16, 17].includes(index) ? 9 : 0;
      const line = { score: 0, moves: [{ piece: landing }] };
      round.log.settle(entry, { index, loss, facts: loss ? [{ kind: "hole", cells: 1 }] : [], yours: {}, mine: line, best: line } as unknown as Verdict);
    }
  }
  return { id: "r", file: MATCH, match, picked: 0, counted: true };
}
const review = (replay: OpenReplay) =>
  html(createElement(ReplayScreen, { replay, rank: "S", onReplay: noop, onStart: noop, onHome: noop, onSettings: noop }));

describe("a replay review", () => {
  const page = review(read());

  it("says how the match went, what to fix and what to do, in few words", () => {
    // A real match had 492 words in 13 blocks.
    expect(wordCount(page), visible(page)).toBeLessThan(210);
    expect(page).toMatch(/<h2[^>]*>You won 1 of 2 rounds<\/h2>/);
    expect(visible(page)).toContain("Your biggest leak");
    expect(page.match(/button primary/g)).toHaveLength(1);
    expect(page).toMatch(/button primary[^>]*>Play your hard moments/);
  });
  it("shows the picked round right below the rounds", () => {
    inOrder(page, 'aria-label="Rounds"', "Round 1</h2>", "Speed and finesse");
  });
  it("folds the rest, each named by what it says", () => {
    const parts = closed(page);
    for (const start of ["Your hard moments", "Speed and finesse"])
      expect(parts.filter((title) => title.startsWith(start) && title.length > start.length + 5), start).toHaveLength(1);
    expect(nested(page)).toBe(false);
  });
  it("says where the games are counted, and when they are too few pieces for it", () => {
    expect(visible(page)).toContain("Count them on the Progress tab");
    const few = read();
    for (const round of few.match!.rounds) if (!("error" in round)) round.log.truncate(4);
    expect(few.match!.total().judged).toBe(8);
    const why = "Fewer than 10 pieces were checked, too few to count.";
    expect(review(few)).toContain(why);
    expect(review({ ...few, counted: false })).not.toContain(why);
    expect(page).not.toContain(why);
  });
  it("has no main button while the coach is still reading", () => {
    const early = review(read(false));
    expect(early).toContain("<progress");
    expect(early).not.toContain("button primary");
  });
  it("tells on the closed rows how you did against such a player, and what they opened with", () => {
    const openers = { rounds: 9, met: { pco: { rounds: 2, won: 2, lost: 0 }, "sdpc-c-spin": { rounds: 5, won: 0, lost: 5 } } };
    const foe: Foe = { attack: 100, dug: 52, won: 2, lost: 7, openers };
    const rows = closed(html(createElement(FoeSection, { foe, rank: "S", onStart: noop })));
    expect(rows).toEqual(["Their openers SDPC C-Spin, Perfect clear opener", "Against downstackers You won 2 of 9 rounds."]);
  });
});

describe("break or keep", () => {
  const screen = html(createElement(DecisionScreen, { settings: defaultSettings(), onHome: noop }));
  const after = (index: number, pick: "break" | "keep") =>
    html(createElement(Result, { outcome: compare(DECISIONS[index]), pick, lesson: lessonFor(index), last: false, onNext: noop }));

  it("asks one question, with both boards above the answers", () => {
    // It had 160 words, and the other board below the buttons on a phone.
    expect(wordCount(screen), visible(screen)).toBeLessThan(85);
    inOrder(screen, "Opponent board:", "Break now");
    expect(visible(screen)).toContain("simulated, not a rule");
    expect(closed(screen)).toEqual(["How the answer is found"]);
  });
  it("answers with the verdict, the reason and the next one, and folds the table", () => {
    DECISIONS.forEach((_, i) => {
      const { answer } = compare(DECISIONS[i]);
      const right = after(i, answer);
      expect(wordCount(right), visible(right)).toBeLessThan(90);
      expect(right).toMatch(/<h3[^>]*class="right"[^>]*>Right/);
      expect(after(i, answer === "break" ? "keep" : "break")).toMatch(/<h3[^>]*class="wrong"/);
      expect(visible(right)).toContain(lessonFor(i));
      inOrder(right, "Next", "<table");
      expect(closed(right)).toEqual(["Both lines in numbers"]);
    });
  });
});

it("puts the next rush above the puzzles that were missed", () => {
  const page = html(createElement(SpinRushResults, {
    score: 5, priorBest: 3, saved: true, missed: MATCH_PUZZLES.slice(0, 3), onTry: noop, onAgain: noop, onMenu: noop,
  }));
  inOrder(page, "Play again", "Missed");
});
