import { describe, expect, it } from "vitest";
import { emptyData, exportBackup, importBackup, restoreBoth } from "../src/core/backup";
import {
  addEntry, COACH_KEY, drillReview, emptyHistory, keepReview, leakReport, leakText, loadHistory, parseHistory,
  recentPlay, replayId, replayReview, reviewLog, SKILL_FOR, suggestion,
} from "../src/core/coachHistory";
import type { HistoryEntry } from "../src/core/coachHistory";
import { CoachLog } from "../src/core/coachLog";
import type { Totals } from "../src/core/coachSummary";
import { FACT_LABELS } from "../src/core/coachText";
import { findDrill } from "../src/core/drillLookup";
import { createRun } from "../src/core/drillRun";
import { emptyProgress } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";
import { addPlay, noPlay } from "../src/core/situations";
import { skillsFor } from "../src/core/skills";
import type { Fact, Verdict } from "../src/core/verdict";
import { MATCH, SOLO } from "./support/replays";

const DAY = 86_400_000;
const NOW = 100 * DAY;
const memory = (failKey = "") => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (k === failKey) throw new Error("quota"); m.set(k, v); },
    removeItem: (k: string) => void m.delete(k),
  };
};
const entry = (id: string, over: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id, at: NOW, source: { kind: "freeplay" }, judged: 100, asGood: 60, leaks: { hole: 3 }, attackMissed: 4, ...over,
});
const history = (...entries: HistoryEntry[]) => entries.reduce(addEntry, emptyHistory());

/** `read` of the `total` pieces have a verdict, and every 5th read one buries a gap. */
const fill = (log: CoachLog, total: number, read = total) => {
  for (let index = 0; index < total; index++) {
    const leaky = index % 5 === 0;
    const facts = leaky ? [{ kind: "hole", cells: 1 } as Fact] : [];
    const verdict = { index, loss: leaky ? 2 : 0, missed: 0, facts, best: { moves: [] } } as unknown as Verdict;
    log.entries.push({ placement: { index }, verdict: index < read ? verdict : undefined } as CoachLog["entries"][0]);
  }
  return log;
};
const freeplay = { id: "f", at: NOW, source: { kind: "freeplay" } } as const;

describe("coach history store", () => {
  it("replaces an entry with the same id, and drops the oldest past 300", () => {
    const twice = history(entry("a"), entry("b"), entry("a", { judged: 50 }));
    expect(twice.entries.map((e) => [e.id, e.judged])).toEqual([["b", 100], ["a", 50]]);
    const many = history(...Array.from({ length: 305 }, (_, i) => entry(`${i}`, { at: 1000 - i })));
    expect(many.entries).toHaveLength(300);
    expect([many.entries[0].at, many.entries[299].at]).toEqual([701, 1000]);
  });

  it("keeps the good entries of a damaged store", () => {
    const good = [entry("a", { source: { kind: "drill", id: "flat-stack" } }), entry("b", { source: { kind: "replay" } })];
    const bad = [null, 7, {}, entry("", {}), entry("c", { judged: -1 }), entry("d", { at: NaN }), entry("e", { asGood: 101 }),
      entry("f", { source: { kind: "drill" } as never }), entry("g", { leaks: { hole: "x" } as never }), entry("h", { leaks: null as never }),
      // More mistakes than pieces.
      entry("a", { leaks: { hole: 101 } }), entry("i", { leaks: { hole: 1e308 } }), entry("j", { judged: 1e308 })];
    const raw = JSON.stringify({ version: 1, entries: [bad[0], good[0], ...bad.slice(1), good[1]] });
    expect(loadHistory({ getItem: () => raw }).entries).toEqual(good);
    // A kind of leak that no longer exists costs only itself.
    const old = entry("a", { leaks: { hole: 1, gone: 2 } as never });
    expect(parseHistory({ version: 1, entries: [old] })!.entries[0].leaks).toEqual({ hole: 1 });
  });

  it("starts empty when missing, corrupt or blocked", () => {
    for (const raw of [null, "{", "7", "null", "[]", '{"version":1}', '{"version":2,"entries":[]}'])
      expect(loadHistory({ getItem: () => raw }), String(raw)).toEqual(emptyHistory());
    expect(loadHistory({ getItem: () => { throw new Error("blocked"); } })).toEqual(emptyHistory());
    expect(keepReview(memory(COACH_KEY), "a", entry("a"))).toBe(false);
  });

  it("saves a run once, and takes it out when it no longer counts", () => {
    const s = memory();
    keepReview(s, "a", entry("a"));
    keepReview(s, "a", entry("a", { judged: 120 }));
    expect(loadHistory(s).entries.map((e) => e.judged)).toEqual([120]);
    keepReview(s, "a", null);
    expect(loadHistory(s).entries).toEqual([]);
  });
});

describe("what a review saves", () => {
  it("keeps numbers only, from the pieces read so far", () => {
    expect(reviewLog(fill(new CoachLog(), 40, 20), freeplay)).toEqual(
      { ...freeplay, judged: 20, asGood: 16, leaks: { hole: 4 }, attackMissed: 0 });
    expect(reviewLog(fill(new CoachLog(), 9), freeplay)).toBeNull();
    expect(reviewLog(fill(new CoachLog(), 10), freeplay)).not.toBeNull();
  });

  it("saves a drill run only when all of it was read, without the best move", () => {
    const run = (total: number, read: number) => {
      const made = createRun(findDrill("flat-stack")!.drill, 1, defaultSettings());
      fill(made.coach, total, read);
      return made;
    };
    expect(drillReview(run(20, 20), "r", NOW)).toMatchObject(
      { id: "r", at: NOW, source: { kind: "drill", id: "flat-stack" }, judged: 20 });
    expect(drillReview(run(20, 19), "r", NOW)).toBeNull();
    const peeked = run(20, 20);
    peeked.markPeeked();
    expect(drillReview(peeked, "r", NOW)).toBeNull();
  });

  it("counts a replay on the day it was played, and once however often it is opened", () => {
    const today = Date.parse("2026-12-24T12:00:00.000Z");
    const file = { ...MATCH, playedAt: "2026-12-20T10:00:00.000Z" };
    const total: Totals = { judged: 70, asGood: 0.5, leaks: [{ kind: "wastedT", count: 3 }], attackMissed: 4 };
    const entry = replayReview(total, file, today)!;
    expect(entry).toEqual({
      id: replayId(file), at: Date.parse(file.playedAt), source: { kind: "replay" },
      judged: 70, asGood: 35, leaks: { wastedT: 3 }, attackMissed: 4,
    });
    expect(replayReview(total, file, today + 5)).toEqual(entry);
    // The other player of the same match takes its place, since you are only one of them.
    expect(replayId({ ...file, players: [...file.players].reverse() })).toBe(entry.id);
    expect(replayId({ ...file, playedAt: "2026-12-21T10:00:00.000Z" })).not.toBe(entry.id);
    expect(entry.id).not.toContain(file.players[0].name);
    // Two runs on the same pieces, by files that do not say when, are still two.
    const [undated, other] = [{ ...SOLO, playedAt: "" }, structuredClone({ ...SOLO, playedAt: "" })];
    expect(replayId(other)).toBe(replayId(undated));
    // One key pressed instead of another.
    const { events } = other.players[0].games[0];
    const at = events.findIndex(({ type, data }) => type === "keydown" && data.key === "moveRight");
    events[at] = { ...events[at], type: "keydown", data: { key: "moveLeft", subframe: 0, hoisted: false } };
    expect(replayId(other)).not.toBe(replayId(undated));
    // Without a date, or with one still to come, it is as if played now.
    for (const playedAt of ["", "2999-01-01T00:00:00.000Z"])
      expect(replayReview(total, { ...file, playedAt }, today)!.at).toBe(today);
    expect(replayReview({ ...total, judged: 9 }, file, today)).toBeNull();
    expect(parseHistory({ version: 1, entries: [entry] })!.entries).toEqual([entry]);
  });
});

describe("how matches were played", () => {
  const part = (pieces: number) => ({ pieces, ms: pieces * 500, clean: pieces - 1, attack: 2, dug: 1 });
  const play = { calm: part(60), dig: part(40), attack: part(5) };
  const total: Totals = { judged: 70, asGood: 0.5, leaks: [], attackMissed: 0 };

  it("is saved with the match, in whole milliseconds, and read back", () => {
    const saved = replayReview(total, MATCH, NOW, { ...play, calm: { ...part(60), ms: 1000.4 } })!;
    expect(saved.play).toEqual({ ...play, calm: { ...part(60), ms: 1000 } });
    expect(parseHistory({ version: 1, entries: [saved] })!.entries).toEqual([saved]);
    // A run nobody attacks in is another game.
    expect(replayReview(total, SOLO, NOW)).not.toHaveProperty("play");
  });

  it("costs only itself when it is damaged", () => {
    const odd = [7, null, {}, { calm: part(3) }, { ...play, dig: { ...part(4), clean: 5 } }, { ...play, dig: { ...part(4), ms: -1 } },
      { ...play, dig: { ...part(4), pieces: 1.5 } }, { ...play, attack: { ...part(4), dug: "1" } }, { ...play, attack: { ...part(4), attack: Infinity } }];
    for (const bad of odd) {
      const { entries } = parseHistory({ version: 1, entries: [entry("a", { play: bad as never })] })!;
      expect(entries, JSON.stringify(bad)).toEqual([entry("a")]);
    }
  });

  it("belongs to a match, not to a drill or freeplay", () => {
    for (const source of [{ kind: "drill", id: "spar" }, { kind: "freeplay" }] as const) {
      const { entries } = parseHistory({ version: 1, entries: [entry("a", { source, play })] })!;
      expect(entries).toEqual([entry("a", { source })]);
    }
  });

  it("adds up over the last 4 weeks", () => {
    const on = (days: number) => entry(`${days}`, { at: NOW - days * DAY, play });
    const report = recentPlay(history(on(0), on(27), on(28), on(-9), entry("drill")), NOW);
    expect(report).toEqual({ matches: 2, play: addPlay([play, play]) });
    expect(recentPlay(emptyHistory(), NOW)).toEqual({ matches: 0, play: noPlay() });
  });
});

describe("leaks over time", () => {
  const ago = (days: number, judged: number, leaks: HistoryEntry["leaks"]) =>
    entry(`${days}-${judged}`, { at: NOW - days * DAY, judged, leaks });

  it("compares the last 7 days with the 3 weeks before, per 100 pieces", () => {
    const report = leakReport(history(
      ago(1, 150, { buriedHole: 4, hole: 2 }), ago(6, 50, { buriedHole: 2 }),
      ago(7, 100, { buriedHole: 5 }), ago(27, 100, { buriedHole: 5, wastedT: 3 }), ago(28, 900, { hole: 90 }),
    ), NOW);
    expect(report).toEqual({
      judged: 200, earlier: 200,
      leaks: [{ kind: "buriedHole", now: 3, before: 5 }, { kind: "hole", now: 1, before: 0 },
        { kind: "wastedT", now: 0, before: 1.5 }],
    });
    expect(leakText(report.leaks[0])).toBe("Garbage holes covered: 3 per 100 pieces, 5 before");
  });

  it("leaves out runs dated in the future, as after a wrong clock", () => {
    const soon = entry("soon", { at: NOW + 60_000 });
    expect(leakReport(history(soon, entry("far", { at: NOW + 300 * DAY })), NOW).judged).toBe(100);
  });

  it("needs 100 pieces on a side before it speaks of it", () => {
    const early = ago(10, 99, { hole: 9 });
    expect(leakReport(history(ago(1, 99, { hole: 9 }), ago(10, 500, { hole: 9 })), NOW).leaks).toEqual([]);
    const { leaks } = leakReport(history(ago(1, 100, { hole: 9 }), early), NOW);
    expect(leaks).toEqual([{ kind: "hole", now: 9, before: null }]);
    expect(leakText(leaks[0])).toBe("Gaps buried under blocks: 9 per 100 pieces");
    expect(leakText({ kind: "hole", now: 0.04, before: 3.333 })).toContain("under 0.1 per 100 pieces, 3.3 before");
  });

  it("maps kinds to real skills and leaves out the one that none trains", () => {
    const ids = skillsFor("B").map((s) => s.id);
    for (const id of Object.values(SKILL_FOR)) expect(ids).toContain(id);
    expect(Object.keys(FACT_LABELS).filter((k) => !(k in SKILL_FOR))).toEqual(["finish"]);
    expect(leakReport(history(ago(1, 100, { finish: 9, hole: 1 })), NOW).leaks.map((l) => l.kind)).toEqual(["hole"]);
  });

  it("suggests a drill for the most common leak, never a whole match", () => {
    const at = (leaks: HistoryEntry["leaks"]) => leakReport(history(ago(1, 100, leaks)), NOW);
    const pick = suggestion(at({ hole: 1, buriedHole: 2 }), "B", emptyProgress())!;
    expect(pick).toMatchObject({ kind: "buriedHole", skill: { id: "dig" }, start: { kind: "drill", id: "match-dig" } });
    expect(suggestion(at({}), "B", emptyProgress())).toBeNull();
    const passes = [0, 1].map((n) => ({ level: `dig ${n}`, rank: "B" as const, run: "r" }));
    const later = suggestion(at({ buriedHole: 2 }), "B", { ...emptyProgress(), passes })!;
    expect(later.start).toEqual({ kind: "drill", id: "match-dig" });
  });
});

describe("coach history in backups", () => {
  const { progress, training, puzzles, player } = emptyData();
  const coach = history(entry("a"));
  const text = exportBackup(progress, training, puzzles, player, coach);
  it("round-trips, and old backups keep the current history", () => {
    expect(importBackup(text)!.coach).toEqual(coach);
    const old = JSON.parse(text);
    delete old.coach;
    expect(importBackup(JSON.stringify(old))!.coach).toBeNull();
    expect(importBackup(JSON.stringify({ ...old, coach: 7 }))!.coach).toBeNull();
    const s = memory();
    keepReview(s, "a", entry("a"));
    expect(restoreBoth(s, { progress, training, puzzles })).toBe(true);
    expect(loadHistory(s)).toEqual(coach);
  });
  it("is cleared by a reset, and rolled back when a write fails", () => {
    const s = memory();
    keepReview(s, "a", entry("a"));
    expect(restoreBoth(s, emptyData())).toBe(true);
    expect(loadHistory(s)).toEqual(emptyHistory());
    const full = memory(COACH_KEY);
    expect(restoreBoth(full, { progress, training, puzzles, player, coach })).toBe(false);
    expect([...full.m]).toEqual([]);
  });
});
