// What players who strike early did in real rounds, to train against.
import type { Rank } from "./curriculum";
import data from "./matchOpenings.json";
import type { ScriptedClear } from "./opponent";

/** The start of one real round of such a player. */
export type Opening = {
  /** "YYYY-MM" of the match. */
  month: string;
  /** Their pieces and lines of attack, per second and per minute. */
  pps: number;
  apm: number;
  clears: readonly ScriptedClear[];
};
type MatchRank = Exclude<Rank, "D" | "C">;

/**
 * From 300 real TETRA LEAGUE matches: ten rounds per rank of the 15% who attack
 * most in their first 28 pieces, up to when 95% of their opponents had placed 35.
 */
export const OPENINGS = data as unknown as Record<MatchRank, readonly Opening[]>;

/**
 * Lines of attack in the first 35 pieces of those who got past such an opening,
 * the middle value of each rank. X and X+ (24 and 23) share one.
 */
export const PAST_OPENING: Record<MatchRank, number> = { B: 9, A: 10, S: 14, SS: 19, U: 21, X: 23, "X+": 23 };

/** Match numbers start at B, so D and C take those. */
export const matchRank = (rank: Rank): MatchRank => (rank === "D" || rank === "C" ? "B" : rank);

export function pickOpening(rank: Rank, seed: number): Opening & { rank: MatchRank } {
  const own = matchRank(rank);
  return { rank: own, ...OPENINGS[own][(seed >>> 0) % OPENINGS[own].length] };
}
