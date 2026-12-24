import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addEntry, againstDiggers, emptyHistory, parseHistory, replayReview } from "../src/core/coachHistory";
import type { HistoryEntry } from "../src/core/coachHistory";
import { digsALot, foeOf, parseFoe } from "../src/core/foes";
import type { Foe } from "../src/core/foes";
import type { ReplayGame } from "../src/core/replayFile";
import { FoeSection, RecentFoes } from "../src/ui/FoeSection";
import { MATCH, SOLO } from "./support/replays";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const noop = () => {};
const html = (node: ReturnType<typeof createElement>) => renderToString(node).replace(/<!-- -->/g, "");
const [me, other] = MATCH.players;
const foe = (attack: number, dug: number, won = 1, lost = 1): Foe => ({ attack, dug, won, lost });
const entry = (id: string, days: number, over: Partial<HistoryEntry> = {}): HistoryEntry =>
  ({ id, at: NOW - days * DAY, source: { kind: "replay" }, judged: 50, asGood: 25, leaks: {}, attackMissed: 0, ...over });
const history = (...list: HistoryEntry[]) => list.reduce(addEntry, emptyHistory());

describe("the opponent in a replay", () => {
  it("is the other player, by what TETR.IO counted", () => {
    expect(foeOf(MATCH, me)).toEqual({ attack: 17, dug: 4, won: 1, lost: 0 });
    expect(foeOf(MATCH, other)).toEqual({ attack: 20, dug: 8, won: 0, lost: 1 });
    expect(foeOf(SOLO, SOLO.players[0])).toBeNull();
    expect(foeOf({ ...MATCH, players: [me, other, other] }, me)).toBeNull();
  });

  it("adds the rounds up, and leaves out counts that cannot be right", () => {
    const stats = (garbage: unknown) => ({ ...other.games[0], stats: { garbage } }) as ReplayGame;
    const games = [stats({ attack: 30, cleared: 10 }), stats({ attack: 5, cleared: 2 }), stats({ attack: -1, cleared: 2 }),
      stats({ attack: "9", cleared: 2 }), stats(null), { ...other.games[0], stats: null }];
    const file = { ...MATCH, players: [{ ...me, games: [me.games[0], { ...me.games[0], won: false }] }, { ...other, games }] };
    expect(foeOf(file, file.players[0])).toEqual({ attack: 35, dug: 12, won: 1, lost: 1 });
    // Without any count, nothing is known of how they play.
    expect(foeOf({ ...MATCH, players: [me, { ...other, games: games.slice(2) }] }, me)).toBeNull();
  });

  it("digs a lot when 85 of 100 players of the rank dig less, once there is enough to go by", () => {
    expect(digsALot(foe(100, 25), "X+")).toBe(true);
    expect(digsALot(foe(100, 24), "X+")).toBe(false);
    expect(digsALot(foe(100, 25), "S")).toBe(false);
    expect(digsALot(foe(100, 44), "D")).toBe(true);
    expect(digsALot(foe(29, 29), "S")).toBe(false);
  });
});

describe("saved with the match", () => {
  const total = { judged: 50, asGood: 0.5, leaks: [], attackMissed: 0 };
  it("is kept, and a damaged one costs only itself", () => {
    const saved = replayReview(total, MATCH, NOW, undefined, foe(40, 20))!;
    expect(saved.foe).toEqual(foe(40, 20));
    expect(parseHistory(JSON.parse(JSON.stringify(history(saved))))!.entries[0].foe).toEqual(foe(40, 20));
    expect("foe" in replayReview(total, MATCH, NOW)!).toBe(false);
    for (const bad of [7, {}, foe(-1, 2), foe(1.5, 2), { ...foe(1, 2), won: "1" }, null]) {
      expect(parseFoe(bad)).toBeNull();
      expect(parseHistory({ version: 1, entries: [entry("a", 1, { foe: bad as never })] })!.entries).toEqual([entry("a", 1)]);
    }
    const drill = { source: { kind: "drill", id: "spar" } } as const;
    expect(parseHistory({ version: 1, entries: [entry("a", 1, { ...drill, foe: foe(40, 20) })] })!.entries).toEqual([entry("a", 1, drill)]);
  });

  it("adds up the last 4 weeks, those who dig a lot apart", () => {
    const list = history(
      entry("a", 1, { foe: foe(100, 50, 2, 5) }), entry("b", 20, { foe: foe(100, 60, 1, 3) }),
      entry("c", 2, { foe: foe(100, 20, 6, 2) }), entry("old", 28, { foe: foe(100, 50, 0, 9) }), entry("drill", 1),
      // Too little to say how they play, so on neither side.
      entry("short", 1, { foe: foe(12, 9, 0, 1) }),
    );
    expect(againstDiggers(list, NOW, "S")).toEqual({ matches: 3, diggers: { matches: 2, won: 3, lost: 8 }, others: { won: 6, lost: 2 } });
    expect(againstDiggers(emptyHistory(), NOW, "S").diggers.matches).toBe(0);
  });
});

describe("what it says", () => {
  const recent = (...foes: Foe[]) =>
    html(createElement(RecentFoes, { history: history(...foes.map((f, i) => entry(`${i}`, i, { foe: f }))), now: NOW, rank: "S", onStart: noop }));

  it("offers the drill to who keeps losing to downstackers", () => {
    const out = recent(foe(100, 50, 2, 5), foe(100, 20, 6, 2));
    expect(out).toContain("In 1 of your 2 matches of the last 4 weeks");
    expect(out).toContain("You won 2 of 7 rounds against them, and 6 of 8 against the others.");
    expect(out).toContain("Start Against a downstacker");
  });

  it("only counts while you win, after a few rounds, or against others", () => {
    expect(recent(foe(100, 50, 5, 2))).toContain("You won 5 of 7 rounds against them.");
    expect(recent(foe(100, 50, 5, 2))).not.toContain("<button");
    expect(recent(foe(100, 50, 1, 3))).not.toContain("<button");
    expect(recent(foe(100, 20, 1, 9))).toBe("");
    expect(recent()).toBe("");
  });

  it("names a downstacker after the match", () => {
    const after = (f: Foe) => html(createElement(FoeSection, { foe: f, rank: "S", onStart: noop }));
    const out = after(foe(100, 52, 2, 7));
    expect(out).toContain("cleared 52 garbage rows for 100 lines of attack");
    expect(out).toContain("You won 2 of 9 rounds.");
    expect(out).toContain("Start Against a downstacker");
    expect(after(foe(100, 20))).toBe("");
    // A file does not have to say who won.
    for (const text of [after(foe(100, 52, 0, 0)), recent(foe(100, 52, 0, 0))]) {
      expect(text).toContain("lived off digging");
      expect(text).not.toContain("You won");
    }
  });
});
