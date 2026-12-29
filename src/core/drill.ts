import type { Rank } from "./curriculum";
import type { HardMoment } from "./hardMoments";
import type { GameOptions } from "./incoming";
import type { OpenerName } from "./matchOpenings";
import type { StartKind } from "./matchStarts";
import type { MetricId } from "./progress";

/** One short stretch of random-bag play toward a narrow objective. */
export type DrillDef = {
  id: string;
  title: string;
  /** One line. */
  summary: string;
  /** One to three sentences on why this drill matters, grounded in the research. */
  why: string;
  /** Short tips shown before starting. */
  how: readonly string[];
  /** The id of a page that explains it (see guides.ts). */
  guide?: string;
  /** Gravity, lock delay, cheese, opponent, garbageCap... */
  options?: Partial<GameOptions>;
  /** Start from a real match position of this kind, picked by the run's seed. */
  start?: StartKind;
  /** Start from one of these stretches of the player's own matches, picked by the seed. */
  moments?: readonly HardMoment[];
  /** `options.opponent` repeats a recorded opening of this rank, picked by the seed; `forPlayer` sets the player's. */
  opener?: Rank;
  /** With `opener`: rounds that start with this one, at the speed of the rank. */
  against?: OpenerName;
  /** The hold key does nothing; each attempt is a violation. */
  noHold?: boolean;
  /** Any 1-3 line clear, spins included, is a violation. */
  quadsOnly?: boolean;
  /** Replace `options.bot` with a bot calibrated to the player (see `calibrateBot`). */
  calibrated?: true;
  /** Shows a pacer; sessions below it do not count for gates with minPps. */
  targetPps?: number;
  /** The rank whose average speed `targetPps` is, when it is one. */
  paceRank?: Rank;
  /** `targetPps` becomes the average PPS of `nextRank` (see `forPlayer`). */
  pace?: "next";
  /** Results compare the run with the next rank (see `rankLine`). */
  compare?: true;
  /** The first condition reached completes the drill. */
  end: {
    pieces?: number;
    lines?: number;
    /** No garbage row left, once all cheese (if any) is dealt. */
    garbage?: true;
    /** No empty cell has a filled cell above it. */
    clean?: true;
    timeMs?: number;
    /** The simulated opponent tops out (you win). */
    opponentKO?: true;
  };
  /** Garbage queued at the start of every run: lines landing after delayMs. */
  startIncoming?: readonly { lines: number; delayMs: number }[];
  /** B2B counter every run starts with (-1 is none), as Game stores it. */
  startB2b?: number;
  /** Topping out fails the drill unless `topOut` is false (then it just ends). */
  failOn?: {
    violations?: number;
    topOut?: boolean;
    /** Fails at this many times the pro's pieces with the goal not met. */
    overPro?: number;
  };
  /** The headline score. */
  primary: MetricId;
  /** Overrides the primary metric's usual direction (fewer pieces is better). */
  better?: "higher" | "lower";
  /** Shown in results. */
  metrics: readonly MetricId[];
};
