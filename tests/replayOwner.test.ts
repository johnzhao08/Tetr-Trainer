import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportBackup, emptyData, importBackup } from "../src/core/backup";
import { addEntry, COACH_KEY, emptyHistory, isMine, keepMine, loadHistory, parseHistory, playerId, replayId } from "../src/core/coachHistory";
import type { HistoryEntry } from "../src/core/coachHistory";
import { loadMoments, MOMENTS_KEY } from "../src/core/momentStore";
import type { ReplayFile } from "../src/core/replayFile";
import type { Verdict } from "../src/core/verdict";
import { claim, countReplay, markMine, startReview } from "../src/ui/openReplay";
import type { OpenReplay } from "../src/ui/openReplay";
import { memory } from "./support/memory";
import { MATCH } from "./support/replays";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
/** Both players lose it, so both have a hard moment. */
const file: ReplayFile = { ...MATCH, players: MATCH.players.map((p) => ({ ...p, games: p.games.map((g) => ({ ...g, won: false })) })) };
const [me, other] = file.players;
const fresh: OpenReplay = { id: "", file, match: null, picked: 0, counted: true };
const pick = async (player = me, from = fresh) => claim((await startReview({ ...from, match: null }, player)) as OpenReplay);
/** The coach has read all of it and found two mistakes. */
function read(replay: OpenReplay) {
  for (let ask; (ask = replay.match!.next(0, new Set())); ) {
    const { index, landing } = ask.entry.placement;
    const loss = index === 16 || index === 17 ? 9 : 0;
    const line = { score: 0, moves: [{ piece: landing }] };
    const facts = loss ? [{ kind: "hole", cells: 1 }] : [];
    ask.log.settle(ask.entry, { index, loss, facts, yours: {}, mine: line, best: line } as unknown as Verdict);
  }
  expect(countReplay(replay, NOW)).toBe(true);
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

describe("whose games are saved", () => {
  it("tells the players apart without their names", () => {
    expect(mine).not.toBe(theirs);
    expect(playerId({ ...me, name: "someone else" })).toBe(mine);
  });

  it("takes out what was saved for the wrong player as soon as you pick the right one", async () => {
    const wrong = read(await pick(other));
    expect(saved()).toEqual([[theirs], 1]);
    const right = await pick(me, wrong);
    expect(saved()).toEqual([[], 0]);
    read(right);
    expect(saved()).toEqual([[mine], 1]);
    // The same when the file is opened again later.
    await pick(other);
    expect(saved()).toEqual([[], 0]);
  });

  it("keeps yours while the same player is read again", async () => {
    read(await pick());
    const again = await pick();
    expect(saved()).toEqual([[mine], 1]);
    // One saved before it said whose it is may be anybody's.
    const [old] = loadHistory(s).entries;
    delete old.who;
    s.setItem(COACH_KEY, JSON.stringify(addEntry(emptyHistory(), old)));
    await pick(other);
    expect(saved()).toEqual([[undefined], 1]);
    markMine(again, false, NOW);
    expect(saved()).toEqual([[], 0]);
  });

  it("puts yours back when you only looked at the other player", async () => {
    read(await pick());
    const before = [loadHistory(s).entries, loadMoments(s)];
    const looked = read(await pick(other, await pick()));
    expect(saved()).toEqual([[theirs], 1]);
    expect(markMine(looked, false, NOW)).toMatchObject({ counted: false, refused: false });
    expect([loadHistory(s).entries, loadMoments(s)]).toEqual(before);
    // More pieces read, or the box changed twice, lose nothing either.
    countReplay({ ...looked, counted: false }, NOW);
    expect(saved()).toEqual([[mine], 1]);
    markMine(looked, true, NOW);
    expect(saved()).toEqual([[theirs], 1]);
    markMine(looked, false, NOW);
    expect(saved()).toEqual([[mine], 1]);
    // Back to yourself, without waiting for the coach to read it all again.
    markMine(looked, true, NOW);
    await pick(me, looked);
    expect(saved()).toEqual([[mine], 1]);
  });

  it("does so too when their box was off and is only tried out", async () => {
    read(await pick());
    markMine(await pick(other), false, NOW);
    const later = await pick(other);
    expect([later.counted, saved()]).toEqual([false, [[mine], 1]]);
    const tried = { ...later, ...markMine(later, true, NOW) };
    expect(saved()).toEqual([[], 0]);
    markMine(tried, false, NOW);
    expect(saved()).toEqual([[mine], 1]);
  });

  it("still has yours when the other player is picked twice", async () => {
    read(await pick());
    const twice = await pick(other, await pick(other));
    expect(saved()).toEqual([[], 0]);
    markMine(twice, false, NOW);
    expect(saved()).toEqual([[mine], 1]);
  });

  it("changes nothing for a replay that is still opening when you leave", async () => {
    read(await pick());
    await startReview(fresh, other);
    expect(saved()).toEqual([[mine], 1]);
  });

  it("takes yours out again when the other player's are ticked before they are read", async () => {
    read(await pick());
    const looked = await pick(other);
    expect(saved()).toEqual([[], 0]);
    markMine(looked, false, NOW);
    expect(saved()).toEqual([[mine], 1]);
    markMine(looked, true, NOW);
    expect(saved()).toEqual([[], 0]);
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
    vi.stubGlobal("localStorage", { ...s, setItem: (k: string, v: string) => { if (k === COACH_KEY) throw new Error("quota"); s.setItem(k, v); } });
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
