import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { attackFor } from "../src/core/attack";
import { cells, lock, TYPES } from "../src/core/board";
import type { Board } from "../src/core/board";
import { readReplay } from "../src/core/replayFile";
import type { ReplayGame } from "../src/core/replayFile";
import { playGame } from "../src/core/replayTurns";
import type { PlayedGame } from "../src/core/replayTurns";
import { judge } from "../src/core/verdict";

/** A file, with one thing changed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (name: string, change: (raw: any) => void = () => {}) => {
  const raw = JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8"));
  change(raw);
  const read = readReplay(JSON.stringify(raw));
  if ("error" in read) throw new Error(read.error);
  return read;
};
const match = load("league-round.ttrm.json");
const solo = load("forty-lines.ttr.json");
const play = (game: ReplayGame, file = match) => {
  const played = playGame(game, file);
  if ("error" in played) throw new Error(played.error);
  return played;
};
const rounds = match.players.map((p) => ({ game: p.games[0], played: play(p.games[0]) }));
const run = play(solo.players[0].games[0], solo);
const all: PlayedGame[] = [...rounds.map((r) => r.played), run];
const rows = (board: Board) => board.map((row) => row.map((c) => c ?? ".").join("")).join("/");

describe("playing a replay", () => {
  it("places every piece TETR.IO counted", () => {
    for (const { game, played } of rounds) {
      expect(played.turns).toHaveLength(game.stats!.piecesplaced as number);
      expect(played.turns.filter((t) => t.placement.held)).toHaveLength(game.stats!.holds as number);
      const sum = (of: (t: PlayedGame["turns"][number]) => number) =>
        played.turns.reduce((n, t) => n + of(t), 0);
      expect(sum((t) => t.placement.cleared)).toBe(game.stats!.lines);
      const { attack, cleared } = game.stats!.garbage as Record<string, number>;
      expect(sum((t) => t.placement.attack)).toBe(attack);
      expect(sum((t) => t.placement.garbageCleared)).toBe(cleared);
    }
    expect(run.turns).toHaveLength(107);
    expect(run.turns.reduce((n, t) => n + t.placement.cleared, 0)).toBe(40);
  });

  it("puts each piece where the player had room for it", () => {
    for (const { turns } of all)
      for (const { view, placement } of turns) {
        const { landing } = placement;
        const own = cells(landing);
        expect(own.every(([x, y]) => view.board[y][x] === null)).toBe(true);
        // It rests on something.
        expect(own.some(([x, y]) => y === 0 || view.board[y - 1][x] !== null)).toBe(true);
        expect(landing.type).toBe(placement.type);
        expect(placement.held ? view.hold ?? view.queue[0] : view.current).toBe(landing.type);
      }
  });

  it("leads from each board to the next one, but for garbage that rose", () => {
    for (const { turns } of all)
      for (const [i, { view, placement }] of turns.entries()) {
        const next = turns[i + 1]?.view;
        if (!next) break;
        const after = lock(view.board, placement.landing).board;
        const risen = next.board.findIndex((_, n) => rows(next.board.slice(n)).startsWith(rows(after).slice(0, 210)));
        expect(risen, `piece ${i}`).toBeGreaterThanOrEqual(0);
        const garbage = next.board.slice(0, risen);
        expect(garbage.every((row) => row.filter((c) => c === "X").length === 9)).toBe(true);
        if (risen) expect(view.incoming.reduce((n, g) => n + g.lines, 0)).toBeGreaterThanOrEqual(risen);
      }
  });

  it("counts the bag the way the player could", () => {
    for (const { turns } of all) {
        const seen = turns.map(({ view: v }, i) => i + 1 + v.queue.length + (v.hold ? 1 : 0));
        // The first hold uses up two pieces at once.
        const dealt = [turns[0].view.current, ...turns[0].view.queue];
        for (const [i, { view }] of turns.entries())
          if (i) dealt.push(...view.queue.slice(-(seen[i] - seen[i - 1])));
        for (const [i, { view }] of turns.entries()) {
          const end = (Math.floor(seen[i] / TYPES.length) + 1) * TYPES.length;
          if (end > dealt.length) break;
          expect([...view.unseen].sort(), `piece ${i}`).toEqual(dealt.slice(seen[i], end).sort());
        }
      }
  });

  it("says when garbage can land: what rose was ready at that lock", () => {
    let ready = 0;
    for (const { turns } of rounds.map((r) => r.played))
      for (const [i, { view, placement }] of turns.entries()) {
        const next = turns[i + 1]?.view;
        if (!next || placement.cleared) continue;
        const due = view.incoming.filter((g) => g.readyAt <= view.lockedAt + 1e-6);
        const lines = Math.min(view.garbageCap, due.reduce((n, g) => n + g.lines, 0));
        const count = (b: Board) => b.filter((row) => row.includes("X")).length;
        expect(count(next.board) - count(view.board), `piece ${i}`).toBe(lines);
        ready += lines;
      }
    expect(ready).toBeGreaterThan(10);
  });

  it("knows when garbage on its way over is ready, once it was confirmed", () => {
    const FRAME = 1000 / 60;
    let unconfirmed = 0;
    for (const { game, played } of rounds) {
      const confirmed = game.events
        .filter(({ type, data }) => type === "ige" && (data as { type: string }).type === "interaction_confirm")
        .map(({ frame }) => (frame + 20) * FRAME);
      const end = game.events.at(-1)!.frame;
      for (const { view } of played.turns)
        for (const { readyAt } of view.incoming)
          // One the round ended before was not ready in it.
          if (!confirmed.includes(readyAt)) {
            expect(readyAt).toBeGreaterThanOrEqual((end + 20) * FRAME);
            unconfirmed++;
          }
    }
    // Arrived at frame 618, locked at 622, confirmed at 629.
    const { view } = rounds[1].played.turns[23];
    expect(view.lockedAt).toBeCloseTo(622 * FRAME);
    expect(view.incoming.at(-1)!.readyAt).toBeCloseTo(649 * FRAME);
    expect(unconfirmed).toBeLessThan(5);
  });

  it("knows the rules of the mode", () => {
    const [{ view }] = rounds[0].played.turns;
    expect(view).toMatchObject({ openerPhase: 14, garbageCap: 8, canHold: true, pieces: 0, b2b: -1, combo: -1 });
    expect(view.ramp).toEqual({ garbageMultiplier: 1, garbageIncrease: 0.008, garbageMarginMs: 180_000 });
    expect(view.ends).toBeUndefined();
    // A 40 line run ends at 40, whatever it sends.
    expect(run.turns[0].view.ends).toEqual({ lines: 40 });
    expect(run.turns.at(-1)!.view.ends!.lines).toBeLessThanOrEqual(4);
  });

  it("gives the time of each lock and what the pace was", () => {
    for (const { turns } of all) {
      const times = turns.map((t) => t.placement.atMs);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      for (const { view, placement } of turns) expect(placement.atMs).toBe(view.lockedAt);
    }
    const { finaltime } = solo.players[0].games[0].stats!;
    expect(run.turns.at(-1)!.placement.atMs).toBeCloseTo(finaltime as number, -2);
  });

  it("hands the coach turns it can judge", () => {
    const { turns } = rounds[0].played;
    const picks = [turns[3], turns[12], turns.at(-2)!, run.turns[20], run.turns.at(-1)!];
    for (const { view, placement } of picks) {
      const verdict = judge(view, placement, 600);
      expect(verdict, `piece ${placement.index}`).not.toBeNull();
      expect(verdict!.index).toBe(placement.index);
    }
  });

  it("plays a round the same after the opponent has left", () => {
    const read = load("league-round.ttrm.json", (raw) => (raw.replay.rounds[0][0].active = false));
    expect(play(read.players[0].games[0])).toEqual(rounds[1].played);
  });

  it("refuses a round that ends on another board or with other clears", () => {
    const [{ game }] = rounds;
    const refused = { error: expect.stringMatching(/replayed exactly/) };
    const ending = (change: (data: { game?: { board: (string | null)[][] } }) => void) =>
      playGame(load("league-round.ttrm.json", (raw) => change(raw.replay.rounds[0][0].replay.events.at(-1).data)).players[0].games[0], match);
    expect(ending(({ game }) => (game!.board.at(-1)![0] = game!.board.at(-1)![0] ? null : "gb"))).toEqual(refused);
    // Not every file has one.
    expect(ending((data) => delete data.game)).toHaveProperty("turns");
    const clears = game.stats!.clears as Record<string, number>;
    const other = { ...game.stats, clears: { ...clears, quads: clears.quads + 1 } };
    expect(playGame({ ...game, stats: other }, match)).toEqual(refused);
    // Without an opponent id there is still attack to compare.
    const alone = { ...game, opponents: [], stats: { ...game.stats, garbage: {} } };
    expect(playGame(alone, match)).toEqual(refused);
    // A run that went on after its goal.
    const [far] = solo.players[0].games;
    expect(playGame({ ...far, options: { ...far.options, objective_count: 20 } }, solo)).toEqual(refused);
  });

  it("does not count a hold that ends the round, as TETR.IO does not", () => {
    const [{ game }] = rounds;
    // Twelve pieces dropped where they start; the next one fits, but the one from hold does not.
    const keys = [...Array<string>(12).fill("hardDrop"), "hold"];
    const events = keys.map((key, i): ReplayGame["events"][number] => ({ frame: 10 * i, type: "keydown", data: { key, subframe: 0, hoisted: false } }));
    const ended = (holds: number) => {
      const stats = { piecesplaced: 12, lines: 0, holds, clears: {}, garbage: { attack: 0, cleared: 0 } };
      return playGame({ ...game, options: { ...game.options, seed: 6 }, events, endsOn: null, stats }, match);
    };
    expect(ended(0)).toHaveProperty("turns.length", 12);
    expect(ended(1)).toHaveProperty("error");
  });

  it("gives up on a round with more pieces or garbage than any real one", () => {
    const [{ game }] = rounds;
    const many = (event: object) => Array.from({ length: 60_000 }, () => ({ frame: 0, ...event })) as ReplayGame["events"];
    const start = performance.now();
    const drops = many({ type: "keydown", data: { key: "hardDrop", subframe: 0 } });
    expect(playGame({ ...game, events: drops }, match)).toHaveProperty("error");
    const packet = { type: "garbage", amt: 1, gameid: 2, iid: 1, ackiid: 0, cid: 1, size: 1, frame: 0 };
    const garbage = many({ type: "ige", data: { type: "interaction", data: packet } });
    expect(playGame({ ...game, events: garbage }, match)).toHaveProperty("error");
    // Dropping on after the end of the round, with counts to match.
    const piecesplaced = 4000;
    const waiting = garbage.slice(0, 900);
    const stats = { ...game.stats, piecesplaced, lines: 0, holds: 0, clears: {}, garbage: { attack: 0, cleared: 0 } };
    expect(playGame({ ...game, stats, events: [...waiting, ...drops.slice(0, piecesplaced)] }, match)).toHaveProperty("error");
    // It took over half a minute without a limit.
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it("gives the attack the rest of the app would give", () => {
    for (const { view, placement } of rounds.flatMap((r) => r.played.turns)) {
      const { cleared: lines, spin, garbageCleared, allClear = false } = placement;
      const { total } = attackFor({ lines, spin, b2b: view.b2b, combo: view.combo, garbageCleared: garbageCleared > 0, allClear });
      expect(placement.attack).toBe(total);
    }
  });

  it("counts the keys of each piece", () => {
    for (const [i, { game, played }] of rounds.entries()) {
      const pressed = game.events.filter((e) => e.type === "keydown").length;
      const counted = played.turns.reduce((n, t) => n + t.placement.keys, 0);
      // The last ones belong to a piece that never locked.
      expect(counted, `player ${i}`).toBeLessThanOrEqual(pressed);
      expect(counted, `player ${i}`).toBeGreaterThan(pressed - 8);
      expect(played.turns.every((t) => t.placement.optimalKeys === t.placement.keys)).toBe(true);
    }
  });

  it("refuses a round that does not add up to what TETR.IO counted", () => {
    const [{ game }] = rounds;
    const other = { ...game, options: { ...game.options, seed: game.options.seed + 1 } };
    expect(playGame(other, match)).toEqual({ error: expect.stringMatching(/replayed exactly/) });
    const off = { ...game, stats: { ...game.stats, piecesplaced: 2 } };
    expect(playGame(off, match)).toEqual({ error: expect.stringMatching(/replayed exactly/) });
    // Nothing to compare with: it cannot be trusted either.
    expect(playGame({ ...game, stats: null }, match)).toHaveProperty("error");
  });

  it("takes no other confirmation for that of garbage", () => {
    const read = load("league-round.ttrm.json", (raw) => {
      const { events } = raw.replay.rounds[0][1].replay;
      const { data } = events.find((event: { data?: { type?: string } }) => event.data?.type === "interaction");
      const odd = { type: "ige", data: { type: "interaction_confirm", data: { ...data.data, type: "other" } } };
      // After the real one, or it would be overwritten anyway, but before the end with its board.
      events.splice(-1, 0, { ...odd, frame: events.at(-1).frame });
    });
    expect(play(read.players[1].games[0])).toEqual(rounds[1].played);
  });

  it("does not throw on events that make no sense", () => {
    const [{ game }] = rounds;
    const events = [{ frame: 0, type: "keydown" }, { frame: 4, type: "ige", data: null }] as unknown as ReplayGame["events"];
    expect(playGame({ ...game, events }, match)).toHaveProperty("error");
  });
});
