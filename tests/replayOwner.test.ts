import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportBackup, emptyData, importBackup } from "../src/core/backup";
import { addEntry, COACH_KEY, emptyHistory, isMine, keepMine, loadHistory, parseHistory, playerId, replayId } from "../src/core/coachHistory";
import type { HistoryEntry } from "../src/core/coachHistory";
import { loadMoments, MOMENTS_KEY } from "../src/core/momentStore";
import type { ReplayFile } from "../src/core/replayFile";
import type { Verdict } from "../src/core/verdict";
import { DataSection } from "../src/ui/DataSection";
import { countReplay, markMine, pieceRead, startReview } from "../src/ui/openReplay";
import type { OpenReplay } from "../src/ui/openReplay";
import { memory } from "./support/memory";
import { MATCH } from "./support/replays";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
/** Both players lose it, so both have a hard moment. */
const file: ReplayFile = { ...MATCH, players: MATCH.players.map((p) => ({ ...p, games: p.games.map((g) => ({ ...g, won: false })) })) };
const [me, other] = file.players;
const fresh: OpenReplay = { id: "", file, match: null, picked: 0, counted: true };
const pick = async (player = me, from = fresh) => (await startReview({ ...from, match: null }, player)) as OpenReplay;
/** The coach has read all of it and found two mistakes. */
function read(replay: OpenReplay) {
  for (let ask; (ask = replay.match!.next(0, new Set())); ) {
    const { index, landing } = ask.entry.placement;
    const loss = index === 16 || index === 17 ? 9 : 0;
    const line = { score: 0, moves: [{ piece: landing }] };
    const facts = loss ? [{ kind: "hole", cells: 1 }] : [];
    ask.log.settle(ask.entry, { index, loss, facts, yours: {}, mine: line, best: line } as unknown as Verdict);
    expect(pieceRead(replay, NOW)).toBe(true);
  }
  return replay;
}
let s = memory();
beforeEach(() => {
  s = memory();
  vi.stubGlobal("localStorage", s);
});
afterEach(() => vi.unstubAllGlobals());
/** Whose review and how many hard moments are saved. */
const saved = () => [loadHistory(s).entries.map((e) => e.who), loadMoments(s).length];
const [mine, theirs] = [playerId(me), playerId(other)];
/** The browser no longer saves what is under `key`. */
const refuse = (key: string) =>
  vi.stubGlobal("localStorage", { ...s, setItem: (k: string, v: string) => { if (k === key) throw new Error("quota"); s.setItem(k, v); } });

describe("whose games are saved", () => {
  it("tells the players apart without their names", () => {
    expect(mine).not.toBe(theirs);
    expect(playerId({ ...me, name: "someone else" })).toBe(mine);
    // Also when neither did anything in the first round.
    const idle = [me, other].map((p) => ({ ...p, games: [{ ...p.games[0], events: [] }, ...p.games] }));
    expect(playerId(idle[0])).not.toBe(playerId(idle[1]));
  });

  it("asks before the other player's games take the place of yours", async () => {
    read(await pick());
    const before = [loadHistory(s).entries, loadMoments(s)];
    // Only looking at the opponent changes nothing, however often and also in a file opened again.
    const looked = read(await pick(other));
    expect(looked).toMatchObject({ counted: false, yours: me.name });
    read(await pick(other, looked));
    expect([loadHistory(s).entries, loadMoments(s)]).toEqual(before);
    expect(await pick(me, looked)).toMatchObject({ counted: true, yours: undefined });
  });

  it("takes out the wrong player's at once when you say so", async () => {
    read(await pick(other));
    expect(saved()).toEqual([[theirs], 1]);
    const right = await pick();
    const ticked = { ...right, ...markMine(right, true, NOW) };
    expect(ticked).toMatchObject({ counted: true, refused: false, yours: undefined });
    expect(saved()).toEqual([[], 0]);
    read(ticked);
    expect(saved()).toEqual([[mine], 1]);
    expect(await pick(other)).toMatchObject({ counted: false, yours: me.name });
    // Said once all is read, they are saved at once.
    const late = read(await pick(other));
    markMine(late, true, NOW);
    expect(saved()).toEqual([[theirs], 1]);
    markMine(late, false, NOW);
    expect(saved()).toEqual([[], 0]);
  });

  it("leaves what is not known to be the opponent's alone while their box is off", async () => {
    read(await pick());
    const [old] = loadHistory(s).entries;
    keepMine(s, `${old.id}/${theirs}`, false);
    // Saved before it said whose it is, or already forgotten while the hard moments are not.
    delete old.who;
    for (const entries of [[old], []]) {
      s.setItem(COACH_KEY, JSON.stringify({ ...loadHistory(s), entries }));
      const looked = read(await pick(other));
      expect([looked.counted, loadHistory(s).entries, loadMoments(s).length]).toEqual([false, entries, 1]);
    }
  });

  it("replaces a review that does not say whose it is, or takes it out when asked", async () => {
    read(await pick());
    const [old] = loadHistory(s).entries;
    delete old.who;
    s.setItem(COACH_KEY, JSON.stringify(addEntry(emptyHistory(), old)));
    const again = await pick(other);
    expect(again).toMatchObject({ counted: true, yours: undefined });
    expect(saved()).toEqual([[undefined], 1]);
    markMine(again, false, NOW);
    expect(saved()).toEqual([[], 0]);
  });

  it("keeps trying, and says so, while the browser refuses to take them out", async () => {
    read(await pick(other));
    for (const refuses of [COACH_KEY, MOMENTS_KEY]) {
      refuse(refuses);
      const right = await pick();
      const ticked = { ...right, ...markMine(right, true, NOW) };
      expect(ticked, refuses).toMatchObject({ counted: true, refused: true });
      expect(pieceRead(ticked, NOW), refuses).toBe(false);
      vi.stubGlobal("localStorage", s);
      expect(pieceRead(ticked, NOW)).toBe(true);
      expect(saved(), refuses).toEqual([[], 0]);
      markMine(ticked, false, NOW);
      markMine(read(await pick(other)), true, NOW);
    }
  });
});

describe("when the browser saves only a part", () => {
  const boards = () => loadMoments(s).map((m) => m.rows);

  it("never keeps the review of one player with the hard moments of the other", async () => {
    read(await pick());
    const [review, moments] = [s.getItem(COACH_KEY)!, s.getItem(MOMENTS_KEY)!];
    const yours = boards();
    for (const key of [COACH_KEY, MOMENTS_KEY]) {
      s.setItem(COACH_KEY, review);
      s.setItem(MOMENTS_KEY, moments);
      const looked = read(await pick(other));
      refuse(key);
      expect(markMine(looked, true, NOW), key).toMatchObject({ refused: true });
      const [[who]] = saved() as [string[], number];
      expect(boards(), key).toEqual(who === mine && key === MOMENTS_KEY ? yours : []);
      vi.stubGlobal("localStorage", s);
    }
  });

  it("does not leave games counted with their box off", async () => {
    for (const key of [COACH_KEY, MOMENTS_KEY]) {
      const replay = read(await pick());
      refuse(key);
      expect(markMine(replay, false, NOW), key).toMatchObject({ refused: true });
      vi.stubGlobal("localStorage", s);
      // They are still saved, and the box says so.
      expect([saved()[0], (await pick()).counted], key).toEqual([[mine], true]);
      // The other way around, with the box on and nothing saved, they are saved once read.
      markMine(replay, false, NOW);
      refuse(key);
      expect(markMine(replay, true, NOW), key).toMatchObject({ refused: true });
      vi.stubGlobal("localStorage", s);
      const again = await pick();
      expect(saved()[0], key).toEqual(again.counted && key === MOMENTS_KEY ? [mine] : []);
      markMine(read(again), true, NOW);
      expect(saved(), key).toEqual([[mine], 1]);
    }
  });
});

describe("the box", () => {
  it("stays as you left it when the file is opened again", async () => {
    const first = read(await pick());
    expect(first.counted).toBe(true);
    markMine(first, false, NOW);
    expect(saved()).toEqual([[], 0]);
    const again = await pick();
    expect(again.counted).toBe(false);
    read(again);
    expect(saved()).toEqual([[], 0]);
    // That says nothing about the other player, or another match.
    expect((await pick(other)).counted).toBe(true);
    expect((await pick(me, { ...fresh, file: { ...file, playedAt: "2026-12-01T10:00:00.000Z" } })).counted).toBe(true);
    markMine(again, true, NOW);
    expect((await pick()).counted).toBe(true);
  });

  it("says when the browser did not save it", async () => {
    const replay = read(await pick());
    // What does fit is saved all the same.
    s.setItem(MOMENTS_KEY, "null");
    refuse(COACH_KEY);
    expect(countReplay(replay, NOW)).toBe(false);
    expect(loadMoments(s)).toHaveLength(1);
    expect(markMine(replay, false, NOW)).toMatchObject({ counted: false, refused: true });
  });
});

describe("saved with your history", () => {
  const entry: HistoryEntry = { id: "a", at: NOW, source: { kind: "replay" }, judged: 50, asGood: 25, leaks: {}, attackMissed: 0, who: mine };
  const key = `${replayId(file)}/${mine}`;

  it("survives new entries, a backup and a reload", () => {
    keepMine(s, key, false);
    s.setItem(COACH_KEY, JSON.stringify(addEntry(loadHistory(s), entry)));
    const history = loadHistory(s);
    expect([isMine(history, key), isMine(history, "another"), history.entries]).toEqual([false, true, [entry]]);
    const { progress, training, puzzles } = emptyData();
    expect(importBackup(exportBackup(progress, training, puzzles, undefined, history))!.coach).toEqual(history);
    keepMine(s, key, true);
    expect(loadHistory(s)).toEqual({ version: 1, entries: [entry] });
  });

  it("can be backed up when nothing else is saved", () => {
    const { progress, training } = emptyData();
    const off = () => renderToString(createElement(DataSection, { progress, training, onChange: () => {} })).split("disabled").length;
    const before = off();
    keepMine(s, key, false);
    expect(off()).toBeLessThan(before);
  });

  it("keeps the last 100, and costs only itself when damaged", () => {
    for (let i = 0; i < 105; i++) keepMine(s, `r${i}`, false);
    keepMine(s, "r104", false);
    expect([4, 5, 104].map((i) => isMine(loadHistory(s), `r${i}`))).toEqual([true, false, false]);
    for (const notMine of [7, null, {}, [7], [""], ["x".repeat(1000)]])
      expect(parseHistory({ version: 1, entries: [entry], notMine }), JSON.stringify(notMine)).toEqual({ version: 1, entries: [entry] });
    for (const who of [7, "", null, "x".repeat(1000)]) {
      const [read] = parseHistory({ version: 1, entries: [{ ...entry, who }] })!.entries;
      expect(read, String(who)).toEqual({ ...entry, who: undefined });
    }
  });
});
