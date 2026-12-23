// Some features adapted from Afterline (MIT), see THIRD_PARTY_NOTICES.md.
// What the evaluator looks at. The order of each list is the order of the
// numbers its function returns. The trained weights depend on the exact
// definitions, so changing one means training again.
import { TYPES, WIDTH } from "./board";
import type { Tetromino } from "./board";
import type { Spin } from "./attack";
import { columnHeights, FULL_ROW, stackHeight } from "./fastBoard";
import type { FastBoard } from "./fastBoard";

/** What one lock did. "Plain" means a clear made without a spin. */
export const MOVE_FEATURES = {
  attack: "lines of attack made",
  cancel: "pending lines cancelled",
  tanked: "garbage lines that rose",
  single: "plain single",
  double: "plain double",
  triple: "plain triple",
  quad: "quad",
  tMini: "T-spin mini that clears",
  tSingle: "T-spin single",
  tDouble: "T-spin double",
  tTriple: "T-spin triple",
  allSpin: "clearing spin with another piece",
  allClear: "board left empty",
  b2bBreak: "clear that ends a B2B chain",
  surge: "stored B2B attack released",
  combo: "combo count of this clear",
  garbageRows: "garbage rows cleared",
  wastedT: "T used without a clearing spin",
  wastedI: "I used without a quad or a clearing spin",
};

/** What the position looks like after a line. */
export const BOARD_FEATURES = {
  holes: "empty cells with something above",
  covered: "filled cells above each hole, at most 6 per hole",
  height: "tallest column plus garbage risen",
  danger: "rows of height past 11, squared, over 10",
  bumpiness: "height steps between neighbours, the lowest column aside",
  steps: "the same steps squared (each at most 25), over 4",
  extraWells: "depth of wells 3 or more deep (each at most 6), the lowest column aside",
  rowGaps: "changes between filled and empty along rows, over 4",
  colGaps: "filled cells with an empty cell right below",
  tSlot: "best T-spin double shape: 1, 0.5 or 0.25 for 2, 1 or 0 lines",
  tripleSlot: "a T-spin triple shape exists",
  readyLines: "rows one cell short with that gap open from above",
  checker: "imbalance between light and dark squares, over 2",
  holeOpen: "the hole of the highest garbage row is open from above",
  overHole: "rows still to clear before that hole opens",
  heldT: "a T is in hold",
  heldI: "an I is in hold",
  b2bAlive: "a B2B chain is running",
  b2bChain: "B2B level, at most 12, over 4",
  b2bCharged: "B2B level 4 or more",
  pendingHeight: "pending lines times height, over 40",
  ownRows: "rows below the top that are not garbage, over 4",
  towers: "columns standing 3 or more above both neighbours",
};

const EDGES = WIDTH - 1; // Pairs of neighbouring columns.
/**
 * The board numbers, then 16 that only the network sees: the signed step
 * between each pair of columns and one flag per piece type for hold.
 */
export const BOARD_INPUTS =
  Object.keys(BOARD_FEATURES).length + EDGES + TYPES.length;

/** Height above which the stack counts as dangerous. */
const DANGER_HEIGHT = 11;
/** B2B level from which breaking the chain pays a large surge. */
export const CHARGED_B2B = 4;
/** Training looked for slots no higher than this, so neither does this. */
const SLOT_CEILING = 30;
/** Columns a T can be centred on when it points down. */
const MIDDLES = FULL_ROW & ~1 & ~(1 << (WIDTH - 1));
const HOLD_ORDER: readonly Tetromino[] = ["I", "J", "L", "O", "S", "T", "Z"];
/** Set bits per possible row. */
const BITS = Uint8Array.from({ length: FULL_ROW + 1 }, (_, row) => {
  let count = 0;
  for (let bits = row; bits; bits &= bits - 1) count++;
  return count;
});

export type Move = {
  type: Tetromino;
  spin: Spin;
  lines: number;
  attack: number;
  cancelled: number;
  tanked: number;
  allClear: boolean;
  b2bBefore: number;
  b2b: number;
  surge: number;
  combo: number;
  /** Garbage rows cleared. */
  garbage: number;
};

/** Writes into `out`, so the search can reuse one buffer. */
export function moveFeatures(
  move: Move,
  out = new Float64Array(Object.keys(MOVE_FEATURES).length),
): Float64Array {
  const { type, spin, lines } = move;
  const clear = lines > 0;
  const plain = clear && spin === null;
  const spun = clear && spin !== null;
  const tSpin = type === "T" && spin === "full";
  let i = 0;
  out[i++] = move.attack;
  out[i++] = move.cancelled;
  out[i++] = move.tanked;
  out[i++] = +(plain && lines === 1);
  out[i++] = +(plain && lines === 2);
  out[i++] = +(plain && lines === 3);
  out[i++] = +(plain && lines === 4);
  out[i++] = +(clear && type === "T" && spin === "mini");
  out[i++] = +(tSpin && lines === 1);
  out[i++] = +(tSpin && lines === 2);
  out[i++] = +(tSpin && lines === 3);
  out[i++] = +(spun && type !== "T");
  out[i++] = +move.allClear;
  out[i++] = +(clear && move.b2b < 0 && move.b2bBefore >= 0);
  out[i++] = move.surge;
  out[i++] = clear ? Math.max(0, move.combo) : 0;
  out[i++] = move.garbage;
  out[i++] = +(type === "T" && !spun);
  out[i] = +(type === "I" && lines < 4 && !spun);
  return out;
}

/** `rise` is garbage risen but not in `board`; `pending` is still to come. */
export function boardFeatures(
  board: FastBoard,
  rise: number,
  hold: Tetromino | null,
  b2b: number,
  pending = 0,
  out = new Float64Array(BOARD_INPUTS),
): Float64Array {
  const { rows, garbage } = board;
  const heights = columnHeights(board);
  const top = stackHeight(board);
  // The lowest column is the one kept open for clearing, so it is not judged.
  let well = 0;
  for (let x = 1; x < WIDTH; x++) if (heights[x] < heights[well]) well = x;

  let holes = 0;
  let covered = 0;
  let extraWells = 0;
  let towers = 0;
  let bumpiness = 0;
  let steps = 0;
  for (let x = 0; x < WIDTH; x++) {
    const height = heights[x];
    let above = 0;
    for (let y = height - 1; y >= 0; y--)
      if (rows[y] & (1 << x)) above++;
      else {
        holes++;
        covered += Math.min(above, 6);
      }
    // A wall counts as a very tall neighbour.
    const left = x > 0 ? heights[x - 1] : 99;
    const right = x < EDGES ? heights[x + 1] : 99;
    const depth = Math.min(left, right) - height;
    if (x !== well && depth > 2) extraWells += Math.min(depth, 6);
    if (x > 0 && x < EDGES && height - Math.max(left, right) >= 3) towers++;
    if (x < EDGES && x !== well && x + 1 !== well) {
      const step = Math.abs(height - right);
      bumpiness += step;
      steps += Math.min(step * step, 25) / 4;
    }
  }

  let rowGaps = 0;
  let colGaps = 0;
  let readyLines = 0;
  let ownRows = 0;
  let garbageTop = 0;
  let checker = 0;
  for (let y = 0; y < top; y++) {
    const row = rows[y];
    // Walls count as filled.
    rowGaps += BITS[(row ^ (row >> 1)) & (FULL_ROW >> 1)];
    rowGaps += (row & 1 ? 0 : 1) + (row & (1 << EDGES) ? 0 : 1);
    if (y) colGaps += BITS[row & ~rows[y - 1] & FULL_ROW];
    const gap = FULL_ROW & ~row;
    if (gap && !(gap & (gap - 1)) && heights[31 - Math.clz32(gap)] <= y)
      readyLines++;
    if (garbage[y]) garbageTop = y + 1;
    else ownRows++;
    const colour = BITS[row & 0x155] - BITS[row & 0x2aa];
    checker += y & 1 ? -colour : colour;
  }

  let holeOpen = 0;
  let overHole = 0;
  const hole = garbageTop ? FULL_ROW & ~rows[garbageTop - 1] : 0;
  if (hole) {
    const height = heights[31 - Math.clz32(hole)];
    if (height < garbageTop) holeOpen = 1;
    else overHole = height - garbageTop + 1;
  }

  const height = top + rise;
  const chain = Math.max(0, b2b);
  let i = 0;
  out[i++] = holes;
  out[i++] = covered;
  out[i++] = height;
  out[i++] = Math.max(0, height - DANGER_HEIGHT) ** 2 / 10;
  out[i++] = bumpiness;
  out[i++] = steps;
  out[i++] = extraWells;
  out[i++] = rowGaps / 4;
  out[i++] = colGaps;
  out[i++] = tSlot(board, top);
  out[i++] = tripleSlot(board, top);
  out[i++] = readyLines;
  out[i++] = Math.abs(checker) / 2;
  out[i++] = holeOpen;
  out[i++] = overHole;
  out[i++] = +(hold === "T");
  out[i++] = +(hold === "I");
  out[i++] = +(b2b >= 0);
  out[i++] = Math.min(chain, 12) / 4;
  out[i++] = +(b2b >= CHARGED_B2B);
  out[i++] = (pending * height) / 40;
  out[i++] = ownRows / 4;
  out[i++] = towers;
  for (let x = 0; x < EDGES; x++)
    out[i++] = Math.max(-4, Math.min(4, heights[x + 1] - heights[x]));
  for (const type of HOLD_ORDER) out[i++] = +(hold === type);
  return out;
}

/**
 * The best T-spin double shape: a 3-wide gap over a notch, both lower corners
 * filled and an overhang on exactly one side. Each row is tested for all ten
 * columns at once; bit x is the slot's middle. A slot is not counted when it
 * is buried under all three of its columns, or floats more than one row above
 * the stack in its middle column.
 */
function tSlot({ rows }: FastBoard, top: number): number {
  let best = 0;
  let above = 0; // Columns filled at row y + 1 or higher.
  for (let y = SLOT_CEILING + 3; y < top; y++) above |= rows[y];
  for (let y = Math.min(top, SLOT_CEILING + 1); y >= 1; y--) {
    const over = rows[y + 1];
    const row = rows[y];
    const under = rows[y - 1];
    above |= over;
    const nearSurface = y >= 2 ? above | row | under | rows[y - 2] : FULL_ROW;
    let slots =
      ~(row | (row << 1) | (row >> 1) | under | over) &
      ((under << 1) & (under >> 1)) &
      ((over << 1) ^ (over >> 1)) &
      ~(above & (above << 1) & (above >> 1)) &
      nearSurface &
      MIDDLES;
    for (; slots; slots &= slots - 1) {
      const middle = slots & -slots;
      const wide = middle | (middle << 1) | (middle >> 1);
      const lines =
        Number((under | middle) === FULL_ROW) +
        Number((row | wide) === FULL_ROW);
      best = Math.max(best, lines === 2 ? 1 : lines === 1 ? 0.5 : 0.25);
    }
  }
  return best;
}

/**
 * 1 when a T-spin triple shape exists: the same single hole in the rows above
 * and below, and that column plus one neighbour empty in the row between.
 */
function tripleSlot({ rows }: FastBoard, top: number): number {
  for (let y = 1; y < Math.min(top, SLOT_CEILING); y++) {
    const hole = FULL_ROW & ~rows[y - 1];
    if (!hole || hole & (hole - 1)) continue;
    if ((rows[y + 1] | hole) !== FULL_ROW || rows[y + 1] & hole) continue;
    if (rows[y] & hole) continue;
    const side = FULL_ROW & ~rows[y] & ~hole;
    if (side && !(side & (side - 1)))
      if (side === hole << 1 || side === hole >> 1) return 1;
  }
  return 0;
}
