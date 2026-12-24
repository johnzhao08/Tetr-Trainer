import { describe, expect, it } from "vitest";
import { exportBackup, emptyData, importBackup, restoreBoth } from "../src/core/backup";
import { DrillSession } from "../src/core/drillSession";
import { beats, findMoments, HARD_MOMENTS, SPAN } from "../src/core/hardMoments";
import type { HardMoment } from "../src/core/hardMoments";
import { keepMoments, loadMoments, markBeaten, MOMENTS_KEY } from "../src/core/momentStore";
import { replayId } from "../src/core/coachHistory";
import { MatchReview } from "../src/core/matchReview";
import type { ReplayGame } from "../src/core/replayFile";
import { encodeReplay } from "../src/core/replayFormat";
import { defaultSettings } from "../src/core/settings";
import type { Verdict } from "../src/core/verdict";
import { MATCH as file, SOLO } from "./support/replays";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
/** The match of the fixture, as often as asked, with a loss for some pieces of each round; every other move was the best. */
function judged(losses: Record<number, number>[], over: Partial<ReplayGame> = {}) {
  const [{ name, games: [game] }] = file.players;
  const review = new MatchReview(file, { name, games: losses.map((_, round) => ({ ...game, ...over, round })) });
  for (const [at, round] of review.rounds.entries()) {
    if ("error" in round) throw new Error(round.error);
    for (const entry of round.log.entries) {
      const { index } = entry.placement;
      const loss = losses[at][index] ?? 0;
      const facts = loss ? [{ kind: "hole", cells: 1 }] : [];
      round.log.settle(entry, { index, loss, facts, best: { score: 0, moves: [] } } as unknown as Verdict);
    }
  }
  return review;
}
const find = (losses: Record<number, number>[], over?: Partial<ReplayGame>) =>
  findMoments(judged(losses, over).rounds, file, NOW);
const roundOf = (review: MatchReview) => {
  const [round] = review.rounds;
  if ("error" in round) throw new Error(round.error);
  return round;
};
const WON = { won: true };
const LOST = { won: false };

describe("finding hard moments", () => {
  it("takes the stretches that cost most, from the first mistake on", () => {
    // 16 in all, and the next one is a stretch later.
    const [first, ...others] = find([{ 16: 8, 20: 8 }], WON);
    expect(others).toEqual([]);
    expect(first).toMatchObject({ id: `${replayId(file)}/1/16`, round: 1, then: { pieces: SPAN, lost: false } });
    expect(find([{ 16: 7, 20: 7 }], WON)).toEqual([]);
    // One blunder counts for so much only.
    expect(find([{ 16: 1_000_000 }], WON)).toEqual([]);
  });

  it("takes five of a match at most, no two of them over the same pieces", () => {
    const rounds = Array.from({ length: 7 }, (_, i) => ({ 15: 8, 16: 8 + i / 10, 17: 2 }));
    const found = find(rounds, WON);
    expect(found.map((m) => m.round)).toEqual([7, 6, 5, 4, 3]);
    expect(new Set(found.map((m) => m.id)).size).toBe(5);
  });

  it("leaves out the opener, a round won too soon, and runs nobody lost", () => {
    expect(find([{ 13: 9, 14: 9, 15: 9 }], WON).map((m) => m.id.split("/")[2])).toEqual(["14"]);
    // 35 pieces: from the 26th on there are 10 left.
    expect(find([{ 25: 9, 26: 9 }], WON)).toEqual([]);
    expect(find([{ 25: 9, 26: 9 }], LOST)[0]).toMatchObject({ then: { pieces: 10, lost: true } });
    expect(find([{ 33: 9, 34: 9 }], LOST)).toEqual([]);
    expect(findMoments(new MatchReview(SOLO, SOLO.players[0]).rounds, SOLO, NOW)).toEqual([]);
  });

  it("keeps what the player did then", () => {
    const round = roundOf(judged([{}], WON));
    const span = round.log.entries.slice(16, 16 + SPAN).map((e) => e.placement);
    const sum = (of: (p: (typeof span)[0]) => number) => span.reduce((n, p) => n + of(p), 0);
    const [{ then, at }] = find([{ 16: 8, 20: 8 }], WON);
    expect(then).toEqual({ pieces: SPAN, attack: sum((p) => p.attack), dug: sum((p) => p.garbageCleared), lost: false });
    expect(at).toBe(Date.parse(file.playedAt));
  });
});

describe("playing one again", () => {
  const play = (moment: HardMoment, seed = 3) => new DrillSession({ ...HARD_MOMENTS, moments: [moment] }, seed, defaultSettings());

  it("starts from the same board and brings the same pieces", () => {
    const { entries } = roundOf(judged([{}])).log;
    for (const from of [14, 16, 20]) {
      const [moment] = find([{ [from]: 9, [from + 1]: 9 }], LOST);
      const { game } = play(moment);
      const { view } = entries[from];
      expect(game.state.board).toEqual(view.board);
      expect(game.state).toMatchObject({ hold: view.hold, b2b: view.b2b, combo: view.combo });
      // What came to the player in that order, holds aside.
      const dealt = [game.state.active!.type, ...game.state.queue];
      const last = entries.at(-1)!.view;
      for (const { view: later } of entries.slice(from, from + SPAN)) {
        const at = dealt.join("").indexOf([later.current, ...later.queue].join(""));
        expect(at).toBeGreaterThanOrEqual(0);
      }
      expect(dealt.length).toBeGreaterThanOrEqual(last.queue.length);
    }
  });

  it("sends the same garbage before the same pieces", () => {
    const [moment] = find([{ 16: 9, 17: 9 }], LOST);
    const { entries } = roundOf(judged([{}])).log;
    const waiting = (lines: { lines: number }[]) => lines.reduce((n, g) => n + g.lines, 0);
    expect((moment.incoming ?? []).reduce((n, [lines]) => n + lines, 0)).toBe(waiting(entries[16].view.incoming));
    expect(moment.later!.length).toBeGreaterThan(0);
    const session = play({ ...moment, incoming: [], later: [[3, 1], [4, 2]] });
    const { game } = session;
    expect(waiting(game.state.incoming)).toBe(0);
    game.keyDown("hardDrop");
    expect(waiting(game.state.incoming)).toBe(3);
    // Also when the piece is taken back.
    session.undo();
    expect(waiting(game.state.incoming)).toBe(0);
    game.keyUp("hardDrop");
    game.keyDown("hardDrop");
    expect(waiting(game.state.incoming)).toBe(3);
    game.keyUp("hardDrop");
    game.keyDown("hardDrop");
    expect(waiting(game.state.incoming)).toBe(7);
  });

  it("ends after as many pieces, and is no replay that can be built again", () => {
    expect(HARD_MOMENTS.end).toEqual({ pieces: SPAN });
    const [moment] = find([{ 16: 9, 17: 9 }], LOST);
    const session = play(moment);
    expect(session.moment).toBe(moment);
    session.keyDown("hardDrop");
    expect(encodeReplay(session.def, 3, session.game.log)).toBeUndefined();
  });

  it("brings those not beaten yet first", () => {
    const [moment] = find([{ 16: 9, 17: 9 }], LOST);
    const moments = [{ ...moment, id: "a", beaten: true as const }, { ...moment, id: "b" }, { ...moment, id: "c", beaten: true as const }];
    const ids = (list: HardMoment[]) =>
      new Set(Array.from({ length: 30 }, (_, seed) => new DrillSession({ ...HARD_MOMENTS, moments: list }, seed, defaultSettings()).moment!.id));
    expect([...ids(moments)]).toEqual(["b"]);
    expect([...ids(moments.map((m) => ({ ...m, beaten: true as const })))].sort()).toEqual(["a", "b", "c"]);
  });

  it("is beaten by more lines, or by living through what you did not", () => {
    const [moment] = find([{ 16: 9, 17: 9 }], LOST);
    const then = { pieces: SPAN, attack: 3, dug: 2, lost: false };
    const with_ = (lost: boolean) => ({ ...moment, then: { ...then, lost } });
    expect(beats(with_(false), { survived: true, attack: 6, dug: 0 })).toBe(true);
    expect(beats(with_(false), { survived: true, attack: 5, dug: 0 })).toBe(false);
    expect(beats(with_(false), { survived: false, attack: 9, dug: 9 })).toBe(false);
    expect(beats(with_(true), { survived: true, attack: 0, dug: 0 })).toBe(true);
  });
});

describe("the saved ones", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  const [moment] = find([{ 16: 9, 17: 9 }], LOST);
  const of = (replay: string, piece: number, at = NOW): HardMoment => ({ ...moment, id: `${replay}/1/${piece}`, at });

  it("replaces those of the same match, and remembers which were beaten", () => {
    const s = memory();
    keepMoments(s, "one", [of("one", 14), of("one", 40)]);
    keepMoments(s, "one-two", [of("one-two", 14, NOW - 1)]);
    markBeaten(s, "one/1/14");
    keepMoments(s, "one", [of("one", 14), of("one", 60)]);
    expect(loadMoments(s).map((m) => [m.id, !!m.beaten])).toEqual([["one/1/14", true], ["one/1/60", false], ["one-two/1/14", false]]);
    keepMoments(s, "one", []);
    expect(loadMoments(s).map((m) => m.id)).toEqual(["one-two/1/14"]);
  });

  it("keeps the newest 40", () => {
    const s = memory();
    for (let i = 0; i < 45; i++) keepMoments(s, `r${i}`, [of(`r${i}`, 14, NOW + (i % 2 ? i : -i))]);
    const kept = loadMoments(s);
    expect(kept).toHaveLength(40);
    expect(kept[0].id).toBe("r43/1/14");
    expect(kept.map((m) => m.at)).toEqual([...kept.map((m) => m.at)].sort((a, b) => b - a));
  });

  it("reads back what it wrote, and leaves out what is damaged", () => {
    const s = memory();
    keepMoments(s, replayId(file), [moment]);
    expect(loadMoments(s)).toEqual([moment]);
    const odd: Partial<Record<keyof HardMoment, unknown>>[] = [
      { id: "" }, { at: -1 }, { round: 0 }, { rows: "" }, { rows: "XXX" }, { rows: Array(60).fill("..........").join("/") }, { rows: 7 },
      { queue: "" }, { queue: "Q" }, { queue: "T".repeat(500) }, { hold: "x" }, { b2b: 1.5 }, { combo: null }, { incoming: [[1]] }, { incoming: 7 },
      { incoming: [[1e9, 0]] }, { later: [[2, -1]] }, { then: null }, { then: { ...moment.then, attack: "1" } }, { then: { ...moment.then, lost: 1 } },
    ];
    const raw = JSON.stringify({ version: 1, moments: [null, ...odd.map((o) => ({ ...moment, ...o })), moment] });
    expect(loadMoments({ getItem: () => raw })).toEqual([moment]);
    for (const text of [null, "{", "[]", '{"version":2,"moments":[]}', '{"version":1}']) expect(loadMoments({ getItem: () => text })).toEqual([]);
    expect(loadMoments({ getItem: () => { throw new Error("blocked"); } })).toEqual([]);
  });

  it("is part of a backup and of a reset", () => {
    const { progress, training, puzzles, player, coach } = emptyData();
    const text = exportBackup(progress, training, puzzles, player, coach, [moment]);
    expect(importBackup(text)!.moments).toEqual([moment]);
    const old = JSON.parse(text);
    delete old.moments;
    expect(importBackup(JSON.stringify(old))!.moments).toBeNull();
    const s = memory();
    expect(restoreBoth(s, { progress, training, puzzles, moments: [moment] })).toBe(true);
    expect(loadMoments(s)).toEqual([moment]);
    expect(restoreBoth(s, emptyData())).toBe(true);
    expect(loadMoments(s)).toEqual([]);
    const full = { ...memory(), setItem: (k: string) => { if (k === MOMENTS_KEY) throw new Error("quota"); } };
    expect(restoreBoth(full, { progress, training, puzzles, moments: [moment] })).toBe(false);
  });
});
