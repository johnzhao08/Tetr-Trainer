import { describe, expect, it } from "vitest";
import { emptyBoard } from "../src/core/board";
import type { Board } from "../src/core/board";
import type { Placement } from "../src/core/game";
import type { PlayerView } from "../src/core/playerView";
import type { ReplayTurn } from "../src/core/replayTurns";
import { playGame } from "../src/core/replayTurns";
import { emptyProgress } from "../src/core/progress";
import { findDrill } from "../src/core/drillLookup";
import { addPlay, compare, MEASURES, noPlay, playTotals, rankOf, SITUATION_NUMBERS, sprintGoal, trainFor, weakest } from "../src/core/situations";
import type { PlayTotals } from "../src/core/situations";
import { MATCH } from "./support/replays";

const garbage = (rows: number): Board =>
  emptyBoard().map((row, y) => (y < rows ? row.map((_, x) => (x === 3 ? null : "X")) : row));
type Given = { atMs: number; rows?: number; facing?: number; extra?: number; attack?: number; dug?: number };
const turn = ({ atMs, rows = 0, facing = 0, extra = 0, attack = 0, dug = 0 }: Given, index: number): ReplayTurn => ({
  view: { board: garbage(rows) } as PlayerView,
  placement: { index, atMs, keys: 3 + extra, optimalKeys: 3, attack, garbageCleared: dug } as Placement,
  facing,
});
const part = (pieces: number, ms = 0, clean = pieces, attack = 0, dug = 0) => ({ pieces, ms, clean, attack, dug });

describe("what a piece was placed in", () => {
  it("tells calm play, digging and being attacked apart", () => {
    const turns = [
      { atMs: 9000 }, // The first piece waits for the start.
      { atMs: 9400, rows: 3, facing: 3, attack: 2 },
      { atMs: 10_000, rows: 4, facing: 3, dug: 2, extra: 1 },
      { atMs: 10_500, rows: 4, facing: 4, attack: 4, dug: 1 },
      { atMs: 11_500, facing: 9 },
    ].map(turn);
    expect(playTotals(turns)).toEqual({
      calm: part(1, 400, 1, 2),
      dig: part(1, 600, 0, 0, 2),
      attack: part(2, 1500, 2, 4, 1),
    });
    expect(playTotals([])).toEqual(noPlay());
  });

  it("adds games up, without changing them", () => {
    const one: PlayTotals = { calm: part(3, 900, 2, 1), dig: part(1, 500), attack: part(0) };
    const before = structuredClone(one);
    expect(addPlay([one, one, noPlay()])).toEqual({ calm: part(6, 1800, 4, 2), dig: part(2, 1000), attack: part(0) });
    expect(one).toEqual(before);
  });

  it("knows what was waiting when the piece came, not what came during it", () => {
    for (const { games: [game] } of MATCH.players) {
      const played = playGame(game, MATCH);
      if ("error" in played) throw new Error(played.error);
      const waiting = played.turns.map(({ view }) => view.incoming.reduce((sum, g) => sum + g.lines, 0));
      expect(played.turns.every(({ facing }, i) => facing <= waiting[i])).toBe(true);
      expect(played.turns.some(({ facing }) => facing > 0)).toBe(true);
      expect(played.turns.some(({ facing }, i) => facing < waiting[i])).toBe(true);
    }
  });
});

describe("the numbers of each rank", () => {
  it("get better with every rank", () => {
    const list = SITUATION_NUMBERS.map(({ calm, dig, attack }) =>
      [calm.pps, calm.clean, calm.app, dig.pps, dig.clean, dig.app, dig.dug, attack.pps, attack.clean, attack.app]);
    expect(SITUATION_NUMBERS.map((n) => n.rank)).toEqual(["B", "A", "S", "SS", "U", "X", "X+"]);
    for (const [i, row] of list.entries())
      if (i) expect(row.every((n, at) => n >= list[i - 1][at]), SITUATION_NUMBERS[i].rank).toBe(true);
  });
});

const S = SITUATION_NUMBERS.find((n) => n.rank === "S")!;
/** A player exactly like the average at S, on `pieces` pieces of each kind. */
const like = (pieces: number): PlayTotals => {
  const of = ({ pps, clean, app, dug = 0 }: { pps: number; clean: number; app: number; dug?: number }) =>
    part(pieces, (pieces * 1000) / pps, clean * pieces, app * pieces, dug * pieces);
  return { calm: of(S.calm), dig: of(S.dig), attack: of(S.attack) };
};
const ids = (total: PlayTotals) => compare(total, "A").map((r) => r.id);

describe("the rank a match looks like", () => {
  it("goes by speed and attack over all pieces", () => {
    for (const { rank, calm, dig } of SITUATION_NUMBERS) {
      const of = ({ pps, app }: { pps: number; app: number }) => part(500, 500_000 / pps, 0, app * 500);
      expect(rankOf({ ...noPlay(), calm: of(calm), dig: of(dig) })).toBe(rank);
    }
    expect(rankOf(noPlay())).toBe("D");
  });
});

describe("next to the rank above", () => {
  it("compares each kind of play with it", () => {
    const rows = compare(like(1000), "A");
    expect(rows.map((r) => r.id)).toEqual([
      "calm-pps", "calm-clean", "calm-app", "dig-pps", "dig-clean", "dig-app", "dig-dug",
      "attack-pps", "attack-clean", "attack-app",
    ]);
    for (const { you, next } of rows) expect(you).toBeCloseTo(next, 6);
    // D and C aim at B, and X+ at itself.
    expect(compare(like(1000), "D")[0].next).toBe(SITUATION_NUMBERS[0].calm.pps);
    expect(compare(like(1000), "X+")[0].next).toBe(SITUATION_NUMBERS.at(-1)!.calm.pps);
  });

  it("waits for as many pieces as each number needs to settle", () => {
    const quick = ["calm-pps", "calm-clean", "dig-pps", "dig-clean", "attack-pps", "attack-clean"];
    expect(ids(like(300)).filter((id) => !quick.includes(id))).toEqual(["calm-app", "dig-app", "attack-app"]);
    expect(ids(like(50))).toEqual(quick);
    expect(ids(like(49))).toEqual([]);
    expect(ids({ ...like(50), attack: part(49, 9000) })).toEqual(quick.slice(0, 4));
    expect(ids(noPlay())).toEqual([]);
  });

  it("names what is furthest off, and nothing when all is reached", () => {
    const total = like(1000);
    expect(weakest(total, "A")).toBeNull();
    const slow = { ...total, dig: { ...total.dig, ms: total.dig.ms * 1.2 } };
    expect(weakest(slow, "A")).toMatchObject({ id: "dig-pps", next: S.dig.pps });
    // Clean calm play does not make up for extra keys under attack.
    const messy = { ...total, calm: { ...total.calm, clean: 1000 }, attack: { ...total.attack, clean: 0 } };
    expect(weakest(messy, "A")).toMatchObject({ id: "attack-clean", you: 0, next: S.attack.clean });
    // Measured on the way from B to X+, since ranks differ more in some numbers.
    const both = { ...slow, dig: { ...slow.dig, dug: total.dig.dug * 0.8 } };
    expect(weakest(both, "A")).toMatchObject({ id: "dig-dug" });
    expect(weakest(noPlay(), "A")).toBeNull();
  });

  it("sends each number to the drill that trains it", () => {
    const starts = MEASURES.map(({ id }) => [id, trainFor(id, "A", emptyProgress())] as const);
    for (const [id, { title, start }] of starts) {
      expect(title, id).not.toBe("");
      expect(start.kind === "drill" && findDrill(start.id), id).toBeTruthy();
      // A match trains everything, so it says nothing about what to do.
      expect(start, id).not.toEqual({ kind: "drill", id: "spar" });
    }
    expect(Object.fromEntries(starts.map(([id, { start }]) => [id, start.kind === "drill" && start.id]))).toMatchObject({
      "calm-pps": "sprint-40", "dig-pps": "match-dig", "attack-app": "match-survive",
      "calm-clean": "finesse-live", "dig-clean": "finesse-live", "attack-clean": "finesse-live",
    });
  });
});

it("sets a 40 line run next to the rank above, from C on", () => {
  expect((["D", "C", "S", "X", "X+"] as const).map((rank) => sprintGoal(rank).rank)).toEqual(["C", "B", "SS", "X+", "X+"]);
});
