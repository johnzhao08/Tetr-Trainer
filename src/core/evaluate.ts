// Features and default weights adapted from Afterline (MIT), see THIRD_PARTY_NOTICES.md.
import { HEIGHT, WIDTH } from "./board";
import type { Tetromino } from "./board";
import { columnHeights, FULL_ROW } from "./fastBoard";
import type { FastBoard } from "./fastBoard";

/** One weight per feature returned by `boardFeatures` and `moveFeatures`. */
export type Weights = Record<
  | keyof ReturnType<typeof boardFeatures>
  | keyof ReturnType<typeof moveFeatures>,
  number
>;

/** Scores are in attack lines: one line of attack is worth `attack`. */
export const DEFAULT_WEIGHTS: Weights = {
  holes: -1.6,
  coveredDepth: -0.25,
  height: -0.06,
  danger: -0.08,
  bumpiness: -0.12,
  extraWells: -0.3,
  tSlot: 0.4,
  tSlotLines: 0.9,
  readyLines: 0.15,
  heldT: 0.3,
  b2bChain: 0.9,
  attack: 1,
  cancel: 0.6,
  tanked: -0.5,
  b2bKeep: 0.6,
  b2bBreak: -1.5,
  b2bLost: -0.15,
  combo: 0.15,
  wastedClear: -0.4,
  perfectClear: 4,
};

export const DANGER_HEIGHT = 12;
/** Columns a T can be centred on when it points down. */
const MIDDLES = FULL_ROW & ~1 & ~(1 << (WIDTH - 1));

export function weigh(features: Partial<Weights>, weights: Weights): number {
  let sum = 0;
  for (const name in features) {
    const key = name as keyof Weights;
    sum += features[key]! * weights[key];
  }
  return sum;
}

/** What one lock did, as named numbers. */
export function moveFeatures(move: {
  lines: number;
  attack: number;
  cancelled: number;
  tanked: number;
  allClear: boolean;
  b2bBefore: number;
  b2b: number;
  combo: number;
}) {
  const clear = move.lines > 0;
  const broke = clear && move.b2b < 0 && move.b2bBefore >= 0;
  return {
    attack: move.attack,
    cancel: move.cancelled,
    tanked: move.tanked,
    // Clears that extend B2B, break it (losing the level) or send nothing.
    b2bKeep: clear && move.b2b > move.b2bBefore ? 1 : 0,
    b2bBreak: broke ? 1 : 0,
    b2bLost: broke ? move.b2bBefore : 0,
    combo: clear ? Math.max(0, move.combo) : 0,
    wastedClear: clear && move.attack === 0 ? 1 : 0,
    perfectClear: move.allClear ? 1 : 0,
  };
}

/** What the position looks like after a line, as named numbers. */
export function boardFeatures(
  board: FastBoard,
  rise: number,
  hold: Tetromino | null,
  b2b: number,
) {
  const { rows } = board;
  const heights = columnHeights(board);
  const top = Math.max(...heights);
  let holes = 0;
  let coveredDepth = 0;
  let well = 0;
  for (let x = 0; x < WIDTH; x++) {
    if (heights[x] < heights[well]) well = x;
    let above = 0;
    for (let y = heights[x] - 1; y >= 0; y--) {
      if (rows[y] & (1 << x)) above++;
      else {
        holes++;
        coveredDepth += Math.min(above, 6);
      }
    }
  }
  let bumpiness = 0;
  let extraWells = 0;
  for (let x = 0; x < WIDTH; x++) {
    if (x + 1 < WIDTH && x !== well && x + 1 !== well)
      bumpiness += Math.abs(heights[x] - heights[x + 1]);
    if (x === well) continue;
    const depth =
      Math.min(heights[x - 1] ?? HEIGHT, heights[x + 1] ?? HEIGHT) - heights[x];
    if (depth > 2) extraWells += depth;
  }
  let readyLines = 0;
  for (let y = 0; y < top; y++) {
    const gap = FULL_ROW & ~rows[y];
    if (gap && !(gap & (gap - 1)) && heights[31 - Math.clz32(gap)] <= y)
      readyLines++;
  }
  const slot = bestTSlot(board, top);
  const height = top + rise;
  return {
    // Empty cells with something above, and the cells stacked over them.
    holes,
    coveredDepth,
    // Tallest column plus garbage risen, and rows past the danger line squared.
    height,
    danger: Math.max(0, height - DANGER_HEIGHT) ** 2,
    // Steps between neighbours and other deep wells, the lowest column aside.
    bumpiness,
    extraWells,
    // A T-spin double shaped slot and the lines it would clear.
    tSlot: slot < 0 ? 0 : 1,
    tSlotLines: Math.max(0, slot),
    // Rows one cell short whose gap is open from above.
    readyLines,
    heldT: hold === "T" ? 1 : 0,
    // The chain is stored attack. `attackFor` pays it out as surge on a break.
    b2bChain: Math.max(0, b2b),
  };
}

/**
 * The most lines a T-spin double shaped slot would clear, or -1 with no slot:
 * a 3-wide gap over a notch, both lower corners filled, an overhang on exactly
 * one side, and open air above the middle or the other side to get in.
 * Each row is tested for all ten columns at once; bit x is the slot's middle.
 */
function bestTSlot({ rows }: FastBoard, top: number): number {
  let best = -1;
  let above = 0;
  for (let y = top - 2; y >= 1; y--) {
    const over = rows[y + 1];
    const row = rows[y];
    const under = rows[y - 1];
    above |= over;
    const left = over << 1; // Set where the cell up and to the left is filled.
    const right = over >> 1;
    const wayIn = ~above | (left & ~(above >> 1)) | (right & ~(above << 1));
    let slots =
      ~(row | (row << 1) | (row >> 1) | under | over) &
      ((under << 1) & (under >> 1)) &
      (left ^ right) &
      wayIn &
      MIDDLES;
    for (; slots; slots &= slots - 1) {
      const middle = slots & -slots;
      const wide = middle | (middle << 1) | (middle >> 1);
      const lines =
        Number((under | middle) === FULL_ROW) +
        Number((row | wide) === FULL_ROW);
      best = Math.max(best, lines);
    }
  }
  return best;
}
