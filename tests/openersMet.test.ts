import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addEntry, emptyHistory, openersMet, parseHistory, replayReview } from "../src/core/coachHistory";
import type { HistoryEntry } from "../src/core/coachHistory";
import { parseFoe } from "../src/core/foes";
import type { Foe, Openers } from "../src/core/foes";
import { MatchReview } from "../src/core/matchReview";
import type { ReplayFile, ReplayGame } from "../src/core/replayFile";
import { FoeSection, RecentFoes } from "../src/ui/FoeSection";
import { ReplayScreen } from "../src/ui/ReplayScreen";
import { MATCH, SOLO } from "./support/replays";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const noop = () => {};
const html = (node: ReturnType<typeof createElement>) => renderToString(node).replace(/<!-- -->/g, "");
const [me, other] = MATCH.players;
const foe = (openers?: Openers, won = 3, lost = 6): Foe => ({ attack: 100, dug: 5, won, lost, ...(openers && { openers }) });
const entry = (id: string, days: number, f: Foe): HistoryEntry =>
  ({ id, at: NOW - days * 86_400_000, source: { kind: "replay" }, judged: 50, asGood: 25, leaks: {}, attackMissed: 0, foe: f });
const history = (...foes: Foe[]) => foes.reduce((all, f, i) => addEntry(all, entry(`${i}`, i, f)), emptyHistory());
const met = (rounds: number, won: number, lost: number) => ({ rounds, won, lost });

describe("the openers of an opponent", () => {
  it("counts your rounds against each", () => {
    // You built a Reliable TSD, they a Stray Cannon.
    expect(new MatchReview(MATCH, me).foe!.openers).toEqual({ rounds: 1, met: { "stray-cannon": met(1, 1, 0) } });
    expect(new MatchReview(MATCH, other).foe!.openers).toEqual({ rounds: 1, met: { tki: met(1, 0, 1) } });
    expect(new MatchReview(MATCH, me).theirOpeners).toEqual(["stray-cannon"]);
    expect(new MatchReview(SOLO, SOLO.players[0]).theirOpeners).toEqual([]);
  });

  it("pairs the rounds by number, and leaves out those nobody can see", () => {
    const [mine, theirs] = [me.games[0], other.games[0]];
    const odd = (game: ReplayGame) => ({ ...game, options: { ...game.options, kickset: "NONE" } });
    const short = (game: ReplayGame) => ({ ...game, events: game.events.filter(({ frame }) => frame < 200) });
    const games = [{ ...theirs, round: 4 }, odd({ ...theirs, round: 1 }), { ...theirs, round: 0 }, { ...me.games[0], round: 2 }, short({ ...theirs, round: 3 })];
    const file = {
      ...MATCH,
      players: [{ ...me, games: [true, false, false, true, null].map((won, round) => ({ ...mine, won, round })) }, { ...other, games }],
    } satisfies ReplayFile;
    const review = new MatchReview(file, file.players[0]);
    expect(review.theirOpeners).toEqual(["stray-cannon", null, "tki", null, "stray-cannon"]);
    // Who won the fifth is not known, the second cannot be played again, and the fourth was over too soon.
    expect(review.foe!.openers).toEqual({ rounds: 3, met: { "stray-cannon": met(2, 1, 0), tki: met(1, 0, 1) } });
  });
});

describe("saved with the match", () => {
  const openers: Openers = { rounds: 8, met: { "sdpc-c-spin": met(5, 1, 4), pco: met(1, 1, 0) } };

  it("is kept", () => {
    const total = { judged: 50, asGood: 0.5, leaks: [], attackMissed: 0 };
    const saved = addEntry(emptyHistory(), replayReview(total, MATCH, NOW, undefined, foe(openers))!);
    expect(parseHistory(JSON.parse(JSON.stringify(saved)))!.entries[0].foe).toEqual(foe(openers));
  });

  it("costs only itself when damaged, and forgets an opener the app no longer has", () => {
    const parsed = (bad: unknown) => parseFoe({ ...foe(), openers: bad });
    for (const bad of [7, null, {}, [], { rounds: 3 }, { rounds: -1, met: {} }, { rounds: 8, met: [] }, { rounds: 8, met: 3 },
      { rounds: 8, met: { pco: met(5, 3, 3) } }, { rounds: 8, met: { pco: { rounds: 2, won: "1", lost: 0 } } }, { rounds: 8, met: { pco: null } },
      // More than there were rounds, or than you won or lost in all.
      { rounds: 2, met: { pco: met(3, 0, 0) } }, { rounds: 8, met: { pco: met(3, 2, 0), lst: met(3, 2, 0) } }, { rounds: 9, met: { pco: met(8, 0, 7) } }])
      expect(parsed(bad), JSON.stringify(bad)).toEqual(foe());
    expect(parsed({ rounds: 8, met: { ...openers.met, gone: met(1, 0, 1), toString: met(1, 0, 1) } })).toEqual(foe(openers));
  });

  it("adds up the last 4 weeks", () => {
    const old = entry("old", 28, foe(openers));
    const list = addEntry(history(foe(openers), foe({ rounds: 4, met: { pco: met(2, 0, 2) } }), foe()), old);
    expect(openersMet(list, NOW)).toEqual({ matches: 2, rounds: 12, met: { "sdpc-c-spin": met(5, 1, 4), pco: met(3, 1, 2) } });
    expect(openersMet(emptyHistory(), NOW)).toEqual({ matches: 0, rounds: 0, met: {} });
  });
});

describe("what it says", () => {
  const after = (f: Foe) => html(createElement(FoeSection, { foe: f, rank: "S", onStart: noop }));
  const recent = (...foes: Foe[]) => html(createElement(RecentFoes, { history: history(...foes), now: NOW, rank: "S", onStart: noop }));
  const practise = (name: string) => `aria-label="Practise against it: ${name}"`;

  it("lists them after the match, most met first, with a drill for those you lose to", () => {
    const out = after(foe({ rounds: 9, met: { pco: met(2, 2, 0), "sdpc-c-spin": met(5, 1, 4) } }));
    expect(out).toContain("Their openers");
    expect(out).toContain("SDPC C-Spin: 5 rounds, you won 1");
    expect(out).toContain("Perfect clear opener: 2 rounds, you won 2");
    expect(out.indexOf("SDPC")).toBeLessThan(out.indexOf("Perfect"));
    expect(out).toContain(practise("SDPC C-Spin"));
    expect(out).not.toContain(practise("Perfect clear opener"));
    expect(out).toContain("In the other 2 rounds they started with a rarer opener, or with none.");
  });

  it("says nothing it does not know", () => {
    expect(after(foe())).toBe("");
    expect(after(foe({ rounds: 5, met: {} }))).toBe("");
    const out = after(foe({ rounds: 1, met: { pco: met(1, 0, 0) } }, 0, 0));
    expect(out).toContain("Perfect clear opener: 1 round<");
    expect(out).not.toContain("other");
    expect(out).not.toContain("<button");
    // One won and four nobody knows of are not four lost.
    const some = after(foe({ rounds: 5, met: { pco: met(5, 1, 0) } }));
    expect(some).toContain("Perfect clear opener: 5 rounds, you won 1 and lost 0 (4 unknown)<");
  });

  it("adds up the last weeks, and waits for 5 rounds before it offers a drill", () => {
    const sdpc = (rounds: number, won: number, lost: number) => foe({ rounds, met: { "sdpc-c-spin": met(rounds, won, lost) } });
    const few = recent(sdpc(4, 0, 4));
    expect(few).toContain("Openers you met");
    expect(few).toContain("In your match of the last 4 weeks");
    expect(few).not.toContain("<button");
    const out = recent(sdpc(4, 0, 4), sdpc(3, 1, 2));
    expect(out).toContain("In your 2 matches of the last 4 weeks");
    expect(out).toContain("SDPC C-Spin: 7 rounds, you won 1");
    expect(out).toContain(practise("SDPC C-Spin"));
    expect(recent(foe())).toBe("");
  });

  it("names the opener of the round on screen", () => {
    const match = new MatchReview(MATCH, me);
    const page = html(createElement(ReplayScreen, {
      replay: { id: "a", file: MATCH, match, picked: 0, counted: true }, rank: "S",
      onReplay: noop, onStart: noop, onHome: noop, onSettings: noop,
    }));
    expect(page).toContain("Their opener: Stray Cannon.");
    expect(page).toContain("Stray Cannon: 1 round, you won 1");
  });
});
