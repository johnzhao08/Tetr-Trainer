import type { BotConfig } from "./bot";
import type { DrillDef } from "./drill";
import { estimateRank, RANK_BENCHMARKS } from "./curriculum";
import { FREEPLAY_ID, recentAverage } from "./progress";
import type { Progress } from "./progress";
import type { Rank } from "./curriculum";

/** Freeplay games averaged to measure the player. */
export const CALIBRATION_GAMES = 10;
/** The bot plays a touch faster than the player, so it stays just within reach. */
export const PPS_MARGIN = 1.05;
const MIN_PPS = 0.5;
const MAX_PPS = 4;
const DEFAULT_RANK: Rank = "B";

/**
 * Where a bot should sit for this player: the rank closest to their recent
 * freeplay PPS and APP (B without saves), at their recent PPS times
 * PPS_MARGIN (the rank's own PPS without saves).
 */
export function calibrateBot(progress: Progress, seed = 1): BotConfig {
  const pps = recentAverage(progress, FREEPLAY_ID, "pps", CALIBRATION_GAMES);
  const app = recentAverage(progress, FREEPLAY_ID, "app", CALIBRATION_GAMES);
  const rank =
    pps !== null && app !== null ? estimateRank({ pps, app }) : DEFAULT_RANK;
  const own = RANK_BENCHMARKS.find((row) => row.rank === rank)!.pps;
  return {
    seed,
    rank,
    pps: Math.min(MAX_PPS, Math.max(MIN_PPS, pps === null ? own : pps * PPS_MARGIN)),
  };
}

/**
 * Digging pays more in these matches than its share of the rank's strength, and
 * the X+ players who dig most place 3.1 pieces per second where others place 3.4.
 */
const DIG_PACE = 0.9;

/** The drill with its bot calibrated to the player; other drills pass through. */
export function calibrateDrill(def: DrillDef, progress: Progress): DrillDef {
  if (!def.calibrated) return def;
  const bot = calibrateBot(progress);
  const style = def.options?.bot?.style;
  return {
    ...def,
    options: { ...def.options, bot: style ? { ...bot, style, pps: bot.pps * DIG_PACE } : bot },
  };
}
