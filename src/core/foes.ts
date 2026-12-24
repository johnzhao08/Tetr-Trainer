// Opponents who live off digging or win with their opener, and how your rounds against them went.
import type { Rank } from "./curriculum";
import type { ReplayFile, ReplayPlayer } from "./replayFile";

export type Early = {
  /** Lines of attack they made in their first `EARLY_PIECES` pieces, over so many rounds. */
  attack: number;
  rounds: number;
  /** Your rounds in which one of you placed no more than `SOON_OVER`, and those where that is not known. */
  won: number;
  lost: number;
  unsure: number;
};
export const EARLY_PIECES = 28;
export const SOON_OVER = 35;

export type Foe = {
  /** Lines of attack they made, and garbage rows they cleared, over the match. */
  attack: number;
  dug: number;
  /** Your rounds. */
  won: number;
  lost: number;
  early?: Early;
};

/**
 * Garbage rows cleared per line of attack that about 85 of 100 players of a rank
 * stay under in a match, from 300 real TETRA LEAGUE matches of B to X+ rank; D
 * and C are taken to be like B.
 * Somebody past it in half of a match's rounds is past it in the other half too
 * in 4 of 10 cases, so one match says something and several say more.
 */
const LIMITS: Record<Rank, number> = {
  D: 0.44, C: 0.44, B: 0.44, A: 0.44, S: 0.44, SS: 0.36, U: 0.3, X: 0.28, "X+": 0.25,
};
/** Lines of attack below which the share says nothing. */
const ENOUGH = 30;

/**
 * Lines of attack in the first 28 pieces of a round, on average over a match,
 * that about 85 of 100 players of a rank stay under in the same matches.
 */
const EARLY_LIMITS: Record<Rank, number> = {
  D: 9.2, C: 9.2, B: 9.2, A: 12.6, S: 16.4, SS: 17, U: 17, X: 18.7, "X+": 18.9,
};
const ENOUGH_ROUNDS = 3;

/** Whether enough rounds say how they start. */
export const isStartKnown = ({ early }: Foe) => !!early && early.rounds >= ENOUGH_ROUNDS;
export const strikesEarly = (foe: Foe, rank: Rank) =>
  isStartKnown(foe) && foe.early!.attack / foe.early!.rounds >= EARLY_LIMITS[rank];

/** Whether the match was long enough to say how they play. */
export const isKnown = ({ attack }: Foe) => attack >= ENOUGH;
export const digsALot = (foe: Foe, rank: Rank) => isKnown(foe) && foe.dug / foe.attack >= LIMITS[rank];

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

/** Null unless the file is a match of two and has the opponent's counts. */
export function foeOf({ players }: ReplayFile, player: ReplayPlayer): Foe | null {
  const [other, more] = players.filter((p) => p !== player);
  if (!other || more) return null;
  const foe: Foe = { attack: 0, dug: 0, won: 0, lost: 0 };
  for (const { won } of player.games) if (won !== null) foe[won ? "won" : "lost"]++;
  let counted = false;
  for (const { stats } of other.games) {
    const { attack, cleared } = (stats?.garbage ?? {}) as Record<string, unknown>;
    if (!isCount(attack) || !isCount(cleared)) continue;
    foe.attack += attack;
    foe.dug += cleared;
    counted = true;
  }
  return counted ? foe : null;
}

/** Null when this is no such count, as in a damaged store. */
export function parseFoe(value: unknown): Foe | null {
  const { attack, dug, won, lost, early } = (value ?? {}) as Record<string, unknown>;
  if (!isCount(attack) || !isCount(dug) || !isCount(won) || !isCount(lost)) return null;
  const start = parseEarly(early);
  return { attack, dug, won, lost, ...(start && start.won <= won && start.lost <= lost && { early: start }) };
}

function parseEarly(value: unknown): Early | null {
  const { attack, rounds, won, lost, unsure } = (value ?? {}) as Record<string, unknown>;
  if (!isCount(attack) || !isCount(rounds) || !isCount(won) || !isCount(lost) || !isCount(unsure)) return null;
  return { attack, rounds, won, lost, unsure };
}
