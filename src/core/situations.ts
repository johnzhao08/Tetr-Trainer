// How fast, how cleanly and how hard a player attacks in calm play, while
// digging and under attack, next to what players of each rank do there.
import { estimateRank, RANK_BENCHMARKS } from "./curriculum";
import type { Rank } from "./curriculum";
import { findDrill } from "./drillLookup";
import { hasGarbage } from "./garbage";
import type { Progress } from "./progress";
import { nextRank } from "./rankGoals";
import type { ReplayTurn } from "./replayTurns";
import { trainSkill } from "./skills";
import type { Start } from "./skills";

export const SITUATIONS = ["calm", "dig", "attack"] as const;
export type Situation = (typeof SITUATIONS)[number];

/** Sums over the pieces placed in one situation. */
export type Part = {
  pieces: number;
  ms: number;
  /** Pieces placed without an extra key. */
  clean: number;
  /** Lines of attack made. */
  attack: number;
  /** Garbage rows cleared. */
  dug: number;
};
export type PlayTotals = Record<Situation, Part>;

/** Garbage rows on the board from which a piece counts as digging. */
export const DIG_ROWS = 4;
/** Lines on their way from which a piece counts as under attack. */
export const ATTACK_LINES = 4;

const emptyPart = (): Part => ({ pieces: 0, ms: 0, clean: 0, attack: 0, dug: 0 });
export const noPlay = (): PlayTotals => ({ calm: emptyPart(), dig: emptyPart(), attack: emptyPart() });

function add(to: Part, more: Part) {
  for (const key of Object.keys(to) as (keyof Part)[]) to[key] += more[key];
}

function situationOf({ view, facing }: ReplayTurn): Situation {
  if (facing >= ATTACK_LINES) return "attack";
  return view.board.filter(hasGarbage).length >= DIG_ROWS ? "dig" : "calm";
}

export function playTotals(turns: readonly ReplayTurn[]): PlayTotals {
  const totals = noPlay();
  // The first piece waits for the round to start, so its time says nothing.
  for (const [i, turn] of turns.entries()) {
    if (!i) continue;
    const { atMs, keys, optimalKeys, attack, garbageCleared: dug } = turn.placement;
    const ms = atMs - turns[i - 1].placement.atMs;
    add(totals[situationOf(turn)], { pieces: 1, ms, clean: Number(keys <= optimalKeys), attack, dug });
  }
  return totals;
}

export function addPlay(list: readonly PlayTotals[]): PlayTotals {
  const totals = noPlay();
  for (const one of list) for (const situation of SITUATIONS) add(totals[situation], one[situation]);
  return totals;
}

/** Null when these are no such totals, as in a damaged store. */
export function parsePlay(value: unknown): PlayTotals | null {
  const totals = noPlay();
  for (const situation of SITUATIONS) {
    const part = (value as Partial<PlayTotals> | null | undefined)?.[situation];
    for (const key of Object.keys(totals[situation]) as (keyof Part)[]) {
      const n = part?.[key];
      if (!Number.isSafeInteger(n) || n! < 0) return null;
      totals[situation][key] = n!;
    }
    if (totals[situation].clean > totals[situation].pieces) return null;
  }
  return totals;
}

/** Pieces per second, share of pieces without an extra key (0 to 1) and attack per piece. */
type Level = { pps: number; clean: number; app: number };
export type SituationNumbers = {
  rank: Rank;
  calm: Level;
  /** `dug` is garbage rows cleared per piece. */
  dig: Level & { dug: number };
  attack: Level;
};

// Averages over 300 real TETRA LEAGUE Season 2 matches (December 2026): 20 for
// each rank from B to X and 180 for X+.
export const SITUATION_NUMBERS: readonly SituationNumbers[] = [
  { rank: "B", calm: { pps: 1.07, clean: 0.61, app: 0.23 }, dig: { pps: 1.03, clean: 0.58, app: 0.39, dug: 0.17 }, attack: { pps: 1.07, clean: 0.62, app: 0.44 } },
  { rank: "A", calm: { pps: 1.33, clean: 0.64, app: 0.27 }, dig: { pps: 1.25, clean: 0.63, app: 0.44, dug: 0.19 }, attack: { pps: 1.17, clean: 0.65, app: 0.54 } },
  { rank: "S", calm: { pps: 1.68, clean: 0.75, app: 0.31 }, dig: { pps: 1.55, clean: 0.73, app: 0.56, dug: 0.24 }, attack: { pps: 1.44, clean: 0.71, app: 0.63 } },
  { rank: "SS", calm: { pps: 1.94, clean: 0.83, app: 0.41 }, dig: { pps: 1.9, clean: 0.8, app: 0.69, dug: 0.25 }, attack: { pps: 1.8, clean: 0.8, app: 0.77 } },
  { rank: "U", calm: { pps: 2.37, clean: 0.88, app: 0.47 }, dig: { pps: 2.2, clean: 0.86, app: 0.8, dug: 0.26 }, attack: { pps: 2.04, clean: 0.86, app: 0.92 } },
  { rank: "X", calm: { pps: 2.96, clean: 0.91, app: 0.53 }, dig: { pps: 2.81, clean: 0.89, app: 0.95, dug: 0.3 }, attack: { pps: 2.54, clean: 0.89, app: 1 } },
  { rank: "X+", calm: { pps: 3.54, clean: 0.93, app: 0.59 }, dig: { pps: 3.37, clean: 0.92, app: 1.12, dug: 0.31 }, attack: { pps: 3.03, clean: 0.92, app: 1.24 } },
];

/**
 * Pieces after which chance moves a number by no more than about one rank, from
 * how much the same player's rounds differ in those matches.
 */
const SETTLED = { pps: 50, clean: 50, app: 300, dug: 1000 };

type Measure = {
  id: string;
  situation: Situation;
  label: string;
  /** Inside a sentence. */
  name: string;
  settled: number;
  you: (part: Part) => number;
  them: (numbers: SituationNumbers) => number;
  /** The skill, or else the drill, that trains it. */
  trains: { skill: string } | { drill: string };
};
const PLACES = { calm: "in calm play", dig: "while digging", attack: "under attack" };
const pps = (situation: Situation, skill: string): Measure => ({
  id: `${situation}-pps`, situation, label: "Pieces per second", name: `speed ${PLACES[situation]}`,
  settled: SETTLED.pps, trains: { skill },
  you: ({ pieces, ms }) => (pieces * 1000) / ms, them: (n) => n[situation].pps,
});
const clean = (situation: Situation): Measure => ({
  id: `${situation}-clean`, situation, label: "Pieces without an extra key", name: `finesse ${PLACES[situation]}`,
  settled: SETTLED.clean, trains: { drill: "finesse-live" },
  you: ({ pieces, clean }) => clean / pieces, them: (n) => n[situation].clean,
});
const app = (situation: Situation, skill: string): Measure => ({
  id: `${situation}-app`, situation, label: "Attack per piece", name: `attack ${PLACES[situation]}`,
  settled: SETTLED.app, trains: { skill },
  you: ({ pieces, attack }) => attack / pieces, them: (n) => n[situation].app,
});
export const MEASURES: readonly Measure[] = [
  pps("calm", "sprint"), clean("calm"), app("calm", "spike"),
  pps("dig", "dig"), clean("dig"), app("dig", "dig"),
  {
    id: "dig-dug", situation: "dig", label: "Garbage rows cleared per piece", name: "garbage cleared while digging",
    settled: SETTLED.dug, trains: { skill: "dig" },
    you: ({ pieces, dug }) => dug / pieces, them: (n) => n.dig.dug,
  },
  pps("attack", "survive"), clean("attack"), app("attack", "survive"),
];

export type Compared = { id: string; you: number; next: number };

/** As it is shown, so that two numbers that look alike count as the same. */
const shown = (n: number) => Math.round(n * 100) / 100;

/** The rank whose average speed and attack are closest to this. */
export function rankOf(totals: PlayTotals): Rank {
  const all = emptyPart();
  for (const situation of SITUATIONS) add(all, totals[situation]);
  const { pieces, ms, attack } = all;
  return estimateRank({ pps: (pieces * 1000) / ms, app: attack / pieces });
}
const numbersOf = (rank: Rank) => SITUATION_NUMBERS.find((n) => n.rank === rank)!;

/** Each number with enough pieces behind it, next to that of the rank above. */
export function compare(totals: PlayTotals, rank: Rank): Compared[] {
  const next = numbersOf(nextRank(rank));
  return MEASURES.flatMap(({ id, situation, settled, you, them }) => {
    const part = totals[situation];
    // Every piece takes time in a real game, but the numbers may come from storage.
    return part.pieces >= settled && part.ms > 0 ? [{ id, you: shown(you(part)), next: them(next) }] : [];
  });
}

/** What is furthest below the rank above, as a share of the way from B to X+; null when nothing is. */
export function weakest(totals: PlayTotals, rank: Rank): Compared | null {
  const [low, high] = [numbersOf("B"), numbersOf("X+")];
  let worst: Compared | null = null;
  let furthest = 1e-9;
  for (const row of compare(totals, rank)) {
    const { them } = MEASURES.find((m) => m.id === row.id)!;
    const gap = (row.next - row.you) / (them(high) - them(low));
    if (gap > furthest) [worst, furthest] = [row, gap];
  }
  return worst;
}

/** The best rank whose typical 40 line time this reaches. */
export const sprintRank = (ms: number): Rank =>
  RANK_BENCHMARKS.filter(({ median40LSec }) => ms <= median40LSec * 1000).at(-1)?.rank ?? "D";

/** The numbers to hold a 40 line run of this rank against: those of the rank above, at most X+. */
export const sprintGoal = (rank: Rank) =>
  RANK_BENCHMARKS[Math.min(RANK_BENCHMARKS.findIndex((b) => b.rank === rank) + 1, RANK_BENCHMARKS.length - 1)];

/** Where to train a number: the current level of its skill, or a drill of its own. */
export function trainFor(id: string, rank: Rank, progress: Progress): { title: string; start: Start } {
  const { trains } = MEASURES.find((m) => m.id === id)!;
  if ("drill" in trains) return { title: findDrill(trains.drill)!.drill.title, start: { kind: "drill", id: trains.drill } };
  const { skill, start } = trainSkill(trains.skill, rank, progress)!;
  return { title: skill.title, start };
}
