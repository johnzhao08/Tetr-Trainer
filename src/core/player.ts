// The player's own settings: the rank they picked, if any.
import { RANK_BENCHMARKS } from "./curriculum";
import type { Rank } from "./curriculum";
import type { Progress } from "./progress";
import { playerRank } from "./rankGoals";

export type Player = { version: 1; rank: Rank | null };
export const PLAYER_KEY = "tetr-trainer.player.v1";
export const NO_PLAYER: Player = { version: 1, rank: null };

/** Null when this is not a saved player. An unknown rank counts as none. */
export function parsePlayer(value: unknown): Player | null {
  if (!value || typeof value !== "object") return null;
  const { version, rank } = value as Record<string, unknown>;
  if (version !== 1) return null;
  const known = RANK_BENCHMARKS.find((b) => b.rank === rank);
  return { version: 1, rank: known ? known.rank : null };
}

export function loadPlayer(storage: Pick<Storage, "getItem">): Player {
  try { return parsePlayer(JSON.parse(storage.getItem(PLAYER_KEY) ?? "null")) ?? NO_PLAYER; } catch { return NO_PLAYER; }
}

export function savePlayer(storage: Pick<Storage, "setItem">, player: Player): boolean {
  try { storage.setItem(PLAYER_KEY, JSON.stringify(player)); return true; } catch { return false; }
}

/** The picked rank, else the rank the recent runs look like. */
export const chosenRank = (player: Player, progress: Progress): Rank => player.rank ?? playerRank(progress);
