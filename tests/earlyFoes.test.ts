import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addEntry, againstEarly, emptyHistory, parseHistory, replayReview } from "../src/core/coachHistory";
import type { HistoryEntry } from "../src/core/coachHistory";
import { parseFoe, strikesEarly } from "../src/core/foes";
import type { Early, Foe } from "../src/core/foes";
import { MatchReview } from "../src/core/matchReview";
import type { ReplayFile, ReplayGame } from "../src/core/replayFile";
import { FoeSection, RecentFoes } from "../src/ui/FoeSection";
import { MATCH, SOLO } from "./support/replays";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const noop = () => {};
const html = (node: ReturnType<typeof createElement>) => renderToString(node).replace(/<!-- -->/g, "");
const [me, other] = MATCH.players;
/** An opponent with `mean` lines in each of `rounds` starts, who hardly digs. */
const foe = (mean: number, rounds: number, over: Partial<Foe> = {}, early: Partial<Early> = {}): Foe =>
  ({ attack: 100, dug: 5, won: 2, lost: 7, early: { rounds, attack: mean * rounds, won: 0, lost: 4, unsure: 0, ...early }, ...over });
const entry = (id: string, days: number, over: Partial<HistoryEntry> = {}): HistoryEntry =>
  ({ id, at: NOW - days * 86_400_000, source: { kind: "replay" }, judged: 50, asGood: 25, leaks: {}, attackMissed: 0, ...over });
const history = (...foes: Foe[]) => foes.reduce((all, f, i) => addEntry(all, entry(`${i}`, i, { foe: f })), emptyHistory());

describe("the start of the rounds of an opponent", () => {
  it("counts their attack in 28 pieces and your rounds that ended by piece 35", () => {
    // They made 17 lines in 19 pieces and topped out at 31; you made 20, the last 5 after piece 28.
    expect(new MatchReview(MATCH, me).foe!.early).toEqual({ rounds: 1, attack: 17, won: 1, lost: 0, unsure: 0 });
    expect(new MatchReview(MATCH, other).foe!.early).toEqual({ rounds: 1, attack: 15, won: 0, lost: 1, unsure: 0 });
    expect(new MatchReview(SOLO, SOLO.players[0]).foe).toBeNull();
  });

  it("pairs the rounds by number, and says when a length is not known", () => {
    const long: ReplayGame = { ...me.games[0], won: false };
    const theirs = other.games[0];
    // The engine refuses these rules, so such a round has no pieces to count.
    const odd = (game: ReplayGame, round: number) => ({ ...game, round, options: { ...game.options, kickset: "NONE" } });
    const early = (mine: ReplayGame[], games: ReplayGame[]) => {
      const file = { ...MATCH, players: [{ ...me, games: mine }, { ...other, games }] } satisfies ReplayFile;
      return new MatchReview(file, file.players[0]).foe!.early;
    };
    const [won, lost] = [{ ...long, won: true, round: 0 }, { ...long, round: 1 }];
    // Their first round is missing. Yours has 35 pieces, so it ended in time all the same.
    expect(early([won, lost], [{ ...theirs, round: 1 }])).toEqual({ rounds: 1, attack: 17, won: 1, lost: 1, unsure: 0 });
    expect(early([odd(won, 0), lost], [theirs, odd(theirs, 1)])).toEqual({ rounds: 1, attack: 17, won: 1, lost: 1, unsure: 0 });
    // Nobody can say how long a round was that neither side can play again.
    expect(early([odd(won, 0), lost], [odd(theirs, 0), { ...theirs, round: 1 }])).toEqual({ rounds: 1, attack: 17, won: 0, lost: 1, unsure: 1 });
    // Their start still counts when nobody won.
    expect(early([{ ...won, won: null }], [theirs])).toEqual({ rounds: 1, attack: 17, won: 0, lost: 0, unsure: 0 });
    expect(early([won], [odd(theirs, 0)])).toBeUndefined();
  });

  it("is an early striker when 85 of 100 players of the rank make less, over 3 rounds or more", () => {
    expect(strikesEarly(foe(17, 3), "S")).toBe(true);
    expect(strikesEarly(foe(16, 3), "S")).toBe(false);
    expect(strikesEarly(foe(17, 2), "S")).toBe(false);
    expect(strikesEarly(foe(10, 5), "D")).toBe(true);
    expect(strikesEarly(foe(17, 5), "X+")).toBe(false);
    expect(strikesEarly({ attack: 300, dug: 0, won: 1, lost: 1 }, "D")).toBe(false);
  });
});

describe("saved with the match", () => {
  it("is kept, and a damaged one costs only itself", () => {
    const total = { judged: 50, asGood: 0.5, leaks: [], attackMissed: 0 };
    const f = foe(17, 5);
    const saved = addEntry(emptyHistory(), replayReview(total, MATCH, NOW, undefined, f)!);
    expect(parseHistory(JSON.parse(JSON.stringify(saved)))!.entries[0].foe).toEqual(f);
    const { early, ...rest } = f;
    for (const bad of [7, {}, null, { ...early, attack: -1 }, { ...early, rounds: 1.5 }, { ...early, won: "1" }, { ...early, unsure: -1 },
      // More than all your rounds against them.
      { ...early, won: 3 }, { ...early, lost: 8 }])
      expect(parseFoe({ ...rest, early: bad })).toEqual(rest);
  });

  it("adds up the last 4 weeks, those who strike early apart", () => {
    const calm = foe(5, 6, { won: 6, lost: 2 }, { won: 1, lost: 1 });
    const unknown = foe(17, 5, { early: undefined });
    expect(againstEarly(history(foe(17, 5), foe(20, 6, { won: 1, lost: 3 }, { won: 1, lost: 2, unsure: 1 }), calm, foe(20, 2), unknown), NOW, "S")).toEqual({
      matches: 3, them: { matches: 2, won: 3, lost: 10 }, soon: { won: 1, lost: 6, unsure: 1 }, others: { won: 6, lost: 2 },
    });
    expect(againstEarly(emptyHistory(), NOW, "S").them.matches).toBe(0);
  });
});

describe("what it says", () => {
  const after = (f: Foe) => html(createElement(FoeSection, { foe: f, rank: "S", onStart: noop }));
  const recent = (...foes: Foe[]) => html(createElement(RecentFoes, { history: history(...foes), now: NOW, rank: "S", onStart: noop }));

  it("names one after the match, with your record early and overall", () => {
    const out = after(foe(17.5, 6));
    expect(out).toContain("made 17.5 lines of attack in their first 28 pieces of a round on average");
    expect(out).toContain("You won 2 of 9 rounds, and 0 of the 4 that ended by piece 35.");
    expect(out).toContain("Start Survive the opener");
    expect(after(foe(8, 6))).toBe("");
  });

  it("offers the drill to who loses early or overall, not to who wins both", () => {
    const early = (won: number, lost: number) => ({ won, lost });
    expect(after(foe(17, 6, { won: 6, lost: 3 }, early(1, 3)))).toContain("<button");
    expect(after(foe(17, 6, { won: 6, lost: 3 }, early(2, 1)))).not.toContain("<button");
    const none = after(foe(17, 6, { won: 6, lost: 3 }, early(0, 0)));
    expect(none).toContain("You won 6 of 9 rounds, and none ended by piece 35.");
    const unsure = { won: 0, lost: 0, unsure: 1 };
    expect(after(foe(17, 6, { won: 6, lost: 3 }, unsure))).toContain("none is known to have ended by piece 35.");
    expect(after(foe(17, 6, { won: 6, lost: 3 }, { ...unsure, lost: 2 }))).toContain("0 of the 2 known to have ended by piece 35.");
    // A file does not have to say who won.
    expect(after(foe(17, 6, { won: 0, lost: 0 }, early(0, 0)))).not.toContain("You won");
  });

  it("adds up the last weeks, and says both when somebody also digs a lot", () => {
    const out = recent(foe(17, 6), foe(8, 6, { won: 6, lost: 2 }));
    expect(out).toContain("In 1 of your 2 matches of the last 4 weeks the opponent struck early");
    expect(out).toContain("You won 2 of 9 rounds against them, 0 of the 4 that ended by piece 35, and 6 of 8 against the others.");
    expect(out).toContain("Start Survive the opener");
    expect(out).not.toContain("downstacker");
    expect(recent(foe(17, 6, { won: 1, lost: 3 }))).not.toContain("<button");
    expect(recent(foe(8, 6))).toBe("");
    const both = after(foe(17, 6, { dug: 60 }));
    expect(both).toContain("Start Survive the opener");
    expect(both).toContain("Start Against a downstacker");
    expect(new Set([...both.matchAll(/id="([^"]+)"/g)].map(([, id]) => id)).size).toBe(2);
  });
});
