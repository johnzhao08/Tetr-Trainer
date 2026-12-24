// How much a placement hurts the shape of the stack, for boards that are made
// or played by simple rules: vision boards (stackGen.ts) and the two lines of
// a decision (decision.ts). The coach does not use it.
// Grounded in: covered holes and height differences (Hard Drop wiki), piece
// dependencies such as 2-wide and I-only wells (winterNebs), matched edges and
// new holes (Lindstedt & Gray 2013), and T-spin double readiness.
import { analyzeBoard, findTsdSlots, newCovers } from "./boardFacts";
import type { BoardShape } from "./boardFacts";
import { WIDTH } from "./board";
import type { Board } from "./board";

const WEIGHTS = {
  /** Penalty per newly covered hole, and the most they cost together. */
  holeWeight: 3,
  holeCap: 9,
  /**
   * Covered cells pieces can still reach: a dependency, not a hole.
   * Covered cells a T can fill with a spin (a T-slot under construction) are
   * free, since building that overhang is the point of a spin setup.
   */
  overhangWeight: 1,
  /** Adjacent height difference that counts as a spike, and its penalty. */
  spikeDiff: 4,
  spikeWeight: 2,
  /** Both columns of a 2-wide gap must sit this far below the outer neighbours. */
  twoWideDepth: 3,
  twoWideWeight: 2,
  /** A well this deep can only be filled by an I piece. */
  iWellDepth: 3,
  /** Penalty per I-only well beyond the first. */
  iDependencyWeight: 1,
  /** Penalty for destroying the last T-spin double slot. */
  lostTsdWeight: 2,
  /** Stack height at which the board is in danger, and its penalty. */
  highHeight: 14,
  highWeight: 1,
} as const;

// Deepest well column; ties go rightmost. -1 when there is none.
function deepestWell(shape: BoardShape): number {
  let best = -1;
  let depth = 0;
  for (const w of shape.wells)
    if (w.depth >= depth) {
      best = w.x;
      depth = w.depth;
    }
  return best;
}

// Adjacent height difference per column pair, or -1 for pairs touching the well.
function pairDiffs(heights: number[], well: number): number[] {
  const out: number[] = [];
  for (let x = 0; x < WIDTH - 1; x++)
    out.push(
      x === well || x + 1 === well ? -1 : Math.abs(heights[x] - heights[x + 1]),
    );
  return out;
}

// Whether a pair that may count is a spike now and grew.
const newSpike = (before: number[], after: number[]) =>
  after.some((diff, x) => diff >= WEIGHTS.spikeDiff && diff > before[x]);

// Left x of each 2-wide gap: both columns well below both outer neighbours.
function twoWides(heights: number[]): number[] {
  const out: number[] = [];
  for (let x = 0; x < WIDTH - 1; x++) {
    const outer = Math.min(
      x > 0 ? heights[x - 1] : Infinity,
      x + 2 < WIDTH ? heights[x + 2] : Infinity,
    );
    const low = Math.max(heights[x], heights[x + 1]);
    if (outer - low >= WEIGHTS.twoWideDepth) out.push(x);
  }
  return out;
}

const iWells = (s: BoardShape) =>
  s.wells.filter((w) => w.depth >= WEIGHTS.iWellDepth).length;

export type Fault = {
  kind: "hole" | "overhang" | "spike" | "two-wide" | "i-dependency" | "lost-tsd" | "high";
  cost: number;
};

/**
 * What one placement did wrong. `after` is the board after the lock and line
 * clears. `mainWell` defaults to the deepest well of `before` (ties go
 * rightmost). Only what this placement made counts, never older damage.
 */
export function stackFaults(
  before: Board,
  after: Board,
  opts: { cleared: number; spin?: boolean; mainWell?: number },
): Fault[] {
  const w = WEIGHTS;
  const b = analyzeBoard(before);
  const a = analyzeBoard(after);
  const well = opts.mainWell ?? deepestWell(b);
  const faults: Fault[] = [];
  const { sealed, overhang, spinCols } = newCovers(before, after, opts.cleared);
  if (sealed > 0) faults.push({ kind: "hole", cost: Math.min(w.holeCap, sealed * w.holeWeight) });
  if (overhang > 0) faults.push({ kind: "overhang", cost: w.overhangWeight });
  const slots = findTsdSlots(after);
  const oldSlots = new Set(findTsdSlots(before).map((p) => p.x));
  // A T-slot always sits next to a tall roof. The step that creates the setup
  // is not a spike, but growing the roof of an existing slot still can be.
  const slotCols = new Set([...spinCols, ...slots.map((p) => p.x).filter((x) => !oldSlots.has(x))]);
  const spiked = newSpike(
    pairDiffs(b.heights, well),
    pairDiffs(a.heights, well).map((d, x) => (slotCols.has(x) || slotCols.has(x + 1) ? -1 : d)),
  );
  if (spiked) faults.push({ kind: "spike", cost: w.spikeWeight });
  const oldWides = twoWides(b.heights);
  for (const x of twoWides(a.heights))
    if (!oldWides.includes(x)) faults.push({ kind: "two-wide", cost: w.twoWideWeight });
  const extraWells = iWells(a) - Math.max(1, iWells(b));
  if (extraWells > 0) faults.push({ kind: "i-dependency", cost: extraWells * w.iDependencyWeight });
  if (!slots.length && oldSlots.size && !(opts.spin && opts.cleared > 0))
    faults.push({ kind: "lost-tsd", cost: w.lostTsdWeight });
  // Only a placement that raised the stack into the danger zone is blamed.
  if (a.maxHeight >= w.highHeight && a.maxHeight > b.maxHeight) faults.push({ kind: "high", cost: w.highWeight });
  return faults;
}

export const stackPenalty = (...args: Parameters<typeof stackFaults>) =>
  stackFaults(...args).reduce((sum, { cost }) => sum + cost, 0);
