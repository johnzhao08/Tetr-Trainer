// What players of each rank reach, and how a run compares with the next rank.
import { estimateRank, RANK_BENCHMARKS } from "./curriculum";
import type { Rank } from "./curriculum";
import type { DrillDef } from "./drill";
import { recentSkill } from "./level";
import type { MetricId, Progress } from "./progress";

export type RankNumbers = {
  rank: Rank;
  /** Share of T pieces placed without a clearing spin, 0-1. */
  wastedT: number;
  /** Share of clears that are 1-3 lines without a spin, 0-1. */
  plainClears: number;
  /** Holes still there 14 pieces later, per 100 pieces. */
  lastingHoles: number;
  app: number;
  /** Garbage rows cleared per piece. */
  digPerPiece: number;
  /** Most attack in any 7 pieces of a round. */
  best7: number;
  /** Attack in the next 7 pieces with 8 or more lines on the way. */
  answer7: number;
  /** Attack over 14 pieces with 4 or more garbage rows. */
  digAttack14: number;
};

// From 300 real TETRA LEAGUE Season 2 matches (December 2026): 20 for each
// rank from B to X and 180 for X+. Speed and 40 lines are in RANK_BENCHMARKS.
export const RANK_NUMBERS: readonly RankNumbers[] = [
  { rank: "B", wastedT: 0.93, plainClears: 0.85, lastingHoles: 1.9, app: 0.31, digPerPiece: 0.1, best7: 9, answer7: 2.2, digAttack14: 5.8 },
  { rank: "A", wastedT: 0.89, plainClears: 0.81, lastingHoles: 0.9, app: 0.36, digPerPiece: 0.11, best7: 10, answer7: 2.7, digAttack14: 6.4 },
  { rank: "S", wastedT: 0.79, plainClears: 0.77, lastingHoles: 0.9, app: 0.45, digPerPiece: 0.15, best7: 12, answer7: 3.8, digAttack14: 8.2 },
  { rank: "SS", wastedT: 0.66, plainClears: 0.64, lastingHoles: 0.6, app: 0.57, digPerPiece: 0.16, best7: 13.5, answer7: 4.6, digAttack14: 10.1 },
  { rank: "U", wastedT: 0.55, plainClears: 0.55, lastingHoles: 0.6, app: 0.66, digPerPiece: 0.16, best7: 14, answer7: 5.2, digAttack14: 12.2 },
  { rank: "X", wastedT: 0.49, plainClears: 0.48, lastingHoles: 0.4, app: 0.76, digPerPiece: 0.17, best7: 16, answer7: 6.6, digAttack14: 14.6 },
  { rank: "X+", wastedT: 0.41, plainClears: 0.38, lastingHoles: 0.4, app: 0.88, digPerPiece: 0.18, best7: 20, answer7: 8.5, digAttack14: 16.8 },
];

/** The rank to aim at: the one above, at least B and at most X+. */
export function nextRank(rank: Rank): Rank {
  const above = RANK_BENCHMARKS.findIndex((b) => b.rank === rank) + 1;
  const lowest = RANK_BENCHMARKS.findIndex((b) => b.rank === "B");
  const i = Math.min(Math.max(above, lowest), RANK_BENCHMARKS.length - 1);
  return RANK_BENCHMARKS[i].rank;
}

/** The rank the recent runs look like; B before there are any. */
export function playerRank(progress: Progress): Rank {
  const skill = recentSkill(progress);
  return skill ? estimateRank(skill) : "B";
}

const benchmark = (rank: Rank) => RANK_BENCHMARKS.find((b) => b.rank === rank)!;

/** The drill as this player runs it: a "next" pace becomes a real target. */
export const forPlayer = (def: DrillDef, rank: Rank): DrillDef =>
  def.pace === "next"
    ? { ...def, targetPps: benchmark(nextRank(rank)).pps }
    : def;

const share = (n: number) => `${Math.round(n * 100)}%`;
const minutes = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

/** Plain-words lines comparing the run with the next rank. */
export function rankLine(
  def: DrillDef,
  metrics: Partial<Record<MetricId, number>>,
  rank: Rank,
): string[] {
  if (!def.compare) return [];
  const next = nextRank(rank);
  const goal = RANK_NUMBERS.find((r) => r.rank === next)!;
  const { pps, median40LSec } = benchmark(next);
  return def.metrics.flatMap((id) => {
    const you = metrics[id];
    if (you === undefined) return [];
    switch (id) {
      case "wastedT":
        return `${next} rank players waste ${share(goal.wastedT)} of their T pieces. You wasted ${share(you)}.`;
      case "plainClears":
        return `At ${next} rank, ${share(goal.plainClears)} of clears are singles, doubles or triples without a spin. Yours: ${share(you)}.`;
      case "lastingHoles":
        return `${next} rank players leave ${goal.lastingHoles.toFixed(1)} lasting holes per 100 pieces in matches. You left ${you.toFixed(1)}.`;
      case "app":
        return `${next} rank players send ${goal.app.toFixed(2)} attack per piece in matches. You sent ${you.toFixed(2)}.`;
      case "pps":
        return `${next} rank players average ${pps.toFixed(2)} pieces per second. You played at ${you.toFixed(2)}.`;
      case "timeMs":
        return def.end.lines === 40
          ? `Median 40 lines at ${next} rank: ${minutes(median40LSec)}.`
          : [];
      default:
        return [];
    }
  });
}
