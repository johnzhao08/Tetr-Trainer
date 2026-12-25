// What players who strike early, or start with a known opener, did in real rounds, to train against.
import { RANK_BENCHMARKS } from "./curriculum";
import type { Rank } from "./curriculum";
import data from "./matchOpenings.json";
import rounds from "./openerRounds.json";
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

/** The cards of `openerCards.ts` that have recorded rounds. */
export type OpenerName = keyof typeof rounds;

/**
 * From the same matches: the first 48 pieces of rounds in which the opener was
 * carried out at an even speed. Up to five each, by different players, from B to
 * SS, from U and X, and from X+: those closest to the middle attack after 14, 21,
 * 28 and 35 pieces. A part with fewer than three has none. In one or more of five
 * perfect clear openers the first all clear comes within 11 pieces.
 */
export const OPENER_ROUNDS = rounds as unknown as Record<OpenerName, readonly (Opening & { rank: MatchRank })[]>;

/** Like PAST_OPENING, of all who placed 35 pieces against one of these openers. */
export const PAST_OPENER: Record<MatchRank, number> = { B: 8, A: 11, S: 15, SS: 18, U: 20, X: 22, "X+": 23 };

const part = (rank: MatchRank) => (rank === "X+" ? 2 : rank === "U" || rank === "X" ? 1 : 0);

/** A round of someone near the player's rank if there is one, played at the average speed of that rank. */
export function pickRound(name: OpenerName, rank: Rank, seed: number): Opening & { rank: MatchRank } {
  const own = matchRank(rank);
  const near = OPENER_ROUNDS[name].filter((r) => part(r.rank) === part(own));
  const pool = near.length ? near : OPENER_ROUNDS[name];
  const real = pool[(seed >>> 0) % pool.length];
  const { pps } = RANK_BENCHMARKS.find((b) => b.rank === own)!;
  const slower = real.pps / pps;
  return {
    ...real,
    pps,
    apm: real.apm / slower,
    clears: real.clears.map(([at, attack, cleared, b2b]) => [at * slower, attack, cleared, b2b]),
  };
}
