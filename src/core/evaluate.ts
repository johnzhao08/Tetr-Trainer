// Scores moves and boards with weights trained on real matches. The weights
// shift with the situation, and a small one-layer network adds to the board's
// score. Scores only mean something compared within one situation.
import { TYPES, WIDTH } from "./board";
import type { Tetromino } from "./board";
import { stackHeight } from "./fastBoard";
import type { FastBoard } from "./fastBoard";
import {
  BOARD_FEATURES,
  BOARD_INPUTS,
  boardFeatures,
  CHARGED_B2B,
  MOVE_FEATURES,
  moveFeatures,
} from "./features";
import type { Move } from "./features";
import type { Incoming } from "./incoming";
import trained from "./weights.json";

/** The situations, in the order `situationOf` flags them. */
export const SITUATIONS = [
  "pending", // Garbage is on its way.
  "tall", // The stack is above row 10.
  "charged", // B2B level 4 or more.
  "opener", // The first 14 pieces.
  "digging", // Garbage is on the board.
] as const;

export type FeatureName =
  | keyof typeof MOVE_FEATURES
  | keyof typeof BOARD_FEATURES;

/** One weight per feature, plus the changes each active situation adds. */
export type Weights = Record<
  "base" | (typeof SITUATIONS)[number],
  Record<FeatureName, number>
> & {
  /** Per hidden unit its input weights and bias, then every output weight. */
  net: number[];
};

export const DEFAULT_WEIGHTS: Weights = trained;

const OPENER_PIECES = 14;

/** One flag, 0 or 1, per entry of `SITUATIONS`. */
export function situationOf(state: {
  board: FastBoard;
  b2b: number;
  incoming: readonly Incoming[];
  pieces: number;
}): number[] {
  return [
    state.incoming.some((entry) => entry.lines > 0),
    stackHeight(state.board) > 10,
    state.b2b >= CHARGED_B2B,
    state.pieces < OPENER_PIECES,
    state.board.garbage.includes(1),
  ].map(Number);
}

const MOVE_NAMES = Object.keys(MOVE_FEATURES) as FeatureName[];
const BOARD_NAMES = Object.keys(BOARD_FEATURES) as FeatureName[];
const UNITS = 32;
/** The network reads the board inputs, then the situation flags. */
const NET_INPUTS = BOARD_INPUTS + SITUATIONS.length;
/** Where each part starts in the compiled weights. */
const BOARD_AT = MOVE_NAMES.length;
const BIAS_AT = BOARD_AT + BOARD_NAMES.length;
const OUTPUT_AT = BIAS_AT + UNITS;
const HIDDEN_AT = OUTPUT_AT + UNITS;

/** Brings each network input to a similar size, as in training. */
const SCALE = [
  ...[1 / 3, 1 / 8, 1 / 10, 1 / 3, 1 / 10, 1 / 8, 1 / 6, 1 / 6, 1 / 6, 1, 1],
  ...[1 / 4, 1 / 3, 1, 1 / 4, 1, 1, 1, 1, 1, 1, 1 / 2, 1],
  ...Array<number>(WIDTH - 1).fill(1 / 3), // Column steps.
  ...Array<number>(TYPES.length).fill(1), // Hold flags.
];

/**
 * The weights for one situation as one flat array: move weights, board weights,
 * the units' biases and output weights, then their scaled input weights grouped
 * by input, so the score can skip inputs that are zero. The situation cannot
 * change within a search, so its effect is folded into the biases here.
 */
export function compileWeights(
  weights: Weights,
  situation: readonly number[],
): Float64Array {
  const flat = new Float64Array(HIDDEN_AT + BOARD_INPUTS * UNITS);
  [...MOVE_NAMES, ...BOARD_NAMES].forEach((name, i) => {
    flat[i] = weights.base[name];
    SITUATIONS.forEach((set, k) => {
      if (situation[k]) flat[i] += weights[set][name];
    });
  });
  const { net } = weights;
  for (let unit = 0; unit < UNITS; unit++) {
    const from = unit * (NET_INPUTS + 1);
    for (let i = 0; i < BOARD_INPUTS; i++)
      flat[HIDDEN_AT + i * UNITS + unit] = net[from + i] * SCALE[i];
    let bias = net[from + NET_INPUTS];
    situation.forEach((on, k) => (bias += on * net[from + BOARD_INPUTS + k]));
    flat[BIAS_AT + unit] = bias;
    flat[OUTPUT_AT + unit] = net[UNITS * (NET_INPUTS + 1) + unit];
  }
  return flat;
}

// Reused for every node: a search scores tens of thousands of them.
const moveBuffer = new Float64Array(MOVE_NAMES.length);
const boardBuffer = new Float64Array(BOARD_INPUTS);
const sums = new Float64Array(UNITS);

/** What one lock was worth. */
export function moveScore(flat: Float64Array, move: Move): number {
  moveFeatures(move, moveBuffer);
  let score = 0;
  for (let i = 0; i < BOARD_AT; i++) score += moveBuffer[i] * flat[i];
  return score;
}

/** What the position at the end of a line is worth. */
export function boardScore(
  flat: Float64Array,
  board: FastBoard,
  rise: number,
  hold: Tetromino | null,
  b2b: number,
  pending: number,
): number {
  boardFeatures(board, rise, hold, b2b, pending, boardBuffer);
  let score = 0;
  for (let i = 0; i < BOARD_NAMES.length; i++)
    score += boardBuffer[i] * flat[BOARD_AT + i];
  for (let unit = 0; unit < UNITS; unit++) sums[unit] = flat[BIAS_AT + unit];
  for (let i = 0; i < BOARD_INPUTS; i++) {
    const input = boardBuffer[i];
    if (input === 0) continue;
    const at = HIDDEN_AT + i * UNITS;
    for (let unit = 0; unit < UNITS; unit++)
      sums[unit] += input * flat[at + unit];
  }
  for (let unit = 0; unit < UNITS; unit++)
    if (sums[unit] > 0) score += sums[unit] * flat[OUTPUT_AT + unit];
  return score;
}
