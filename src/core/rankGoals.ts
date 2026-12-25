// What players of each rank reach, and how a run compares with the next rank.
import { estimateRank, RANK_BENCHMARKS } from "./curriculum";
import type { Rank } from "./curriculum";
import type { DrillDef } from "./drill";
import { recentSkill } from "./level";
import { matchRank, PAST_OPENER, PAST_OPENING } from "./matchOpenings";
import type { MetricId, Progress } from "./progress";

/**
 * wastedT and plainClears are shares (0-1), lastingHoles is per 100 pieces,
 * best7 is the most attack in any 7 pieces, answer7 the next 7 with 8+ lines
 * on the way, digAttack14 the attack over 14 pieces with 4+ garbage rows.
 */
export type RankNumbers = { rank: Rank } & Record<
  | "wastedT" | "plainClears" | "lastingHoles" | "app"
  | "digPerPiece" | "best7" | "answer7" | "digAttack14",
  number
>;

// From 300 real TETRA LEAGUE Season 2 matches (December 2026): 20 for each
// rank from B to X and 180 for X+. Speed and 40 lines are in RANK_BENCHMARKS.
// Lasting holes: A (0.8) and S (0.9) share their average, as do X and X+,
// because the small samples put them out of order.
export const RANK_NUMBERS: readonly RankNumbers[] = [
  { rank: "B", wastedT: 0.93, plainClears: 0.85, lastingHoles: 1.6, app: 0.31, digPerPiece: 0.1, best7: 9, answer7: 2.2, digAttack14: 5.8 },
  { rank: "A", wastedT: 0.89, plainClears: 0.81, lastingHoles: 0.9, app: 0.36, digPerPiece: 0.11, best7: 10, answer7: 2.7, digAttack14: 6.4 },
  { rank: "S", wastedT: 0.79, plainClears: 0.77, lastingHoles: 0.9, app: 0.45, digPerPiece: 0.15, best7: 12, answer7: 3.8, digAttack14: 8.2 },
  { rank: "SS", wastedT: 0.66, plainClears: 0.64, lastingHoles: 0.5, app: 0.57, digPerPiece: 0.16, best7: 13.5, answer7: 4.6, digAttack14: 10.1 },
  { rank: "U", wastedT: 0.55, plainClears: 0.55, lastingHoles: 0.4, app: 0.66, digPerPiece: 0.16, best7: 14, answer7: 5.2, digAttack14: 12.2 },
  { rank: "X", wastedT: 0.49, plainClears: 0.48, lastingHoles: 0.4, app: 0.76, digPerPiece: 0.17, best7: 16, answer7: 6.6, digAttack14: 14.6 },
  { rank: "X+", wastedT: 0.41, plainClears: 0.38, lastingHoles: 0.4, app: 0.88, digPerPiece: 0.18, best7: 20, answer7: 8.5, digAttack14: 16.8 },
];

export type CoachNumbers = { rank: Rank; asGood: number; buriedHole: number };

// The coach's own verdicts on 1,520 pieces per rank from the same matches, to be
// measured again when its verdicts change: `asGood` is the share played as well
// as the best move, `buriedHole` how often that leak comes up per 100 pieces,
// counted as in `summarize`. The other leaks are too rare, or alike at every rank.
export const COACH_NUMBERS: readonly CoachNumbers[] = [
  { rank: "B", asGood: 0.56, buriedHole: 3.7 },
  { rank: "A", asGood: 0.57, buriedHole: 2.9 },
  { rank: "S", asGood: 0.6, buriedHole: 3.2 },
  { rank: "SS", asGood: 0.63, buriedHole: 3.2 },
  { rank: "U", asGood: 0.68, buriedHole: 2.5 },
  { rank: "X", asGood: 0.72, buriedHole: 2.2 },
  { rank: "X+", asGood: 0.74, buriedHole: 1.2 },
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

/** The drill as this player runs it: a "next" pace becomes a real target, and an opening is one of their rank. */
export function forPlayer(def: DrillDef, rank: Rank, atPace = false): DrillDef {
  if (def.opener) return { ...def, opener: matchRank(rank) };
  if (!atPace && def.pace !== "next") return def;
  const paceRank = nextRank(rank);
  return { ...def, paceRank, targetPps: benchmark(paceRank).pps };
}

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
  const { cheese, bot, opponent } = def.options ?? {};
  const garbage = !!(cheese || bot || opponent || def.start);
  return def.metrics.flatMap((id) => {
    const you = metrics[id];
    if (you === undefined) return [];
    switch (id) {
      case "wastedT":
        return `${next} rank players waste ${share(goal.wastedT)} of their T pieces. You wasted ${share(you)}.`;
      case "plainClears":
        return `At ${next} rank, ${share(goal.plainClears)} of clears are singles, doubles or triples without a spin. Yours: ${share(you)}.`;
      case "lastingHoles":
        // Without garbage all ranks leave more, 1.7 to 3.3, and rank matters little.
        return garbage
          ? `${next} rank players leave ${goal.lastingHoles.toFixed(1)} lasting holes per 100 pieces in matches. You left ${you.toFixed(1)}.`
          : `Without garbage on the board, U rank and up leave about 2 lasting holes per 100 pieces. You left ${you.toFixed(1)}.`;
      case "timeMs":
        return def.end.lines === 40
          ? `The typical ${next} rank player's best 40 lines is ${minutes(benchmark(next).median40LSec)}.`
          : [];
      case "attack":
        return def.opener
          ? `When ${def.opener} rank players got past ${def.against ? "one of these openers" : "such an opener"}, half the time they made ${(def.against ? PAST_OPENER : PAST_OPENING)[matchRank(def.opener)]} or more lines of attack in 35 pieces. You made ${you} in ${metrics.pieces}.`
          : [];
      default:
        return [];
    }
  });
}
