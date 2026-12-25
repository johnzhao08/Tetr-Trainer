// Beam search adapted from Afterline (MIT), see THIRD_PARTY_NOTICES.md.
import { cells, emptyBoard, HEIGHT, TYPES, VISIBLE, WIDTH } from "./board";
import type { Piece, Tetromino } from "./board";
import { attackFor } from "./attack";
import type { Spin } from "./attack";
import {
  boardScore,
  compileWeights,
  DEFAULT_WEIGHTS,
  moveScore,
  situationOf,
} from "./evaluate";
import type { Weights } from "./evaluate";
import { hashBoard, hashOn, lockFast, sameBoard, stackHeight, toFast } from "./fastBoard";
import type { FastBoard } from "./fastBoard";
import { canSpawn, fastMoves, footprint } from "./fastMoves";
import type { Move } from "./fastMoves";
import { garbageMultiplierAt, isReady, settleAttack } from "./incoming";
import type { GarbageRamp, Incoming } from "./incoming";

/** `queue` holds the visible previews only. */
export type SearchState = {
  board: FastBoard;
  current: Tetromino;
  hold: Tetromino | null;
  /** False when the first move may not hold. */
  canHold: boolean;
  /** The rules forbid hold, so no later move may hold either. */
  noHold?: boolean;
  queue: readonly Tetromino[];
  /**
   * What the bag can still deal after the previews, or all seven types when the
   * previews end a bag. A player who counts bags knows this too.
   */
  unseen: readonly Tetromino[];
  /** As Game stores them; -1 means no chain. */
  b2b: number;
  combo: number;
  /** Pending garbage as Game stores it. */
  incoming: readonly Incoming[];
  /** Game time of the first lock; each later one comes `msPerPiece` after. */
  lockAt: number;
  msPerPiece: number;
  /** Pieces locked so far, for the opener phase. */
  pieces: number;
  openerPhase: number;
  garbageCap: number;
  ramp: GarbageRamp;
  /**
   * In a dig drill: the garbage rows it keeps on the board by pushing new ones
   * in from below, and how many of those are still to come.
   */
  cheese?: { rows: number; left: number };
  /** The run ends after this many pieces and is scored on their attack alone. */
  finalPieces?: number;
  /** The run is scored on its longest chain, so ending one is a loss. */
  keepChain?: boolean;
  /** Whether `board`, left after `lines` lines and `pieces` pieces, ends the run. */
  reached?: (board: FastBoard, lines: number, pieces: number) => boolean;
};

/** `garbage` is rows cleared; `tanked` is pending lines that rose. */
export type LineMove = {
  piece: Piece;
  held: boolean;
  spin: Spin;
  lines: number;
  garbage: number;
  /** Attack after the multiplier, then split into `cancelled` and `sent`. */
  attack: number;
  sent: number;
  cancelled: number;
  surge: number;
  b2b: number;
  combo: number;
  tanked: number;
  /** It leaves the board empty, and part of the attack is for that. */
  allClear?: boolean;
};

export type Line = { score: number; moves: LineMove[] };
export type FirstMove = Pick<LineMove, "piece" | "held" | "spin">;
export type SearchOptions = {
  depth: number;
  /** Lines kept per first move at every depth. */
  width: number;
  /** First moves searched to full depth; the rest are dropped early. */
  moves: number;
  weights: Weights;
};

export const DEFAULT_OPTIONS: SearchOptions = {
  depth: 6,
  width: 12,
  moves: 16,
  weights: DEFAULT_WEIGHTS,
};

/** Each later move's reward counts a little less, being less certain. */
const DISCOUNT = 0.92;
/** Added to a line that tops out, so any surviving line beats it. */
const DEAD = -1e6;
/** What a line that reaches the goal scores, less one for each piece it took. */
const OVER = 1000;
/**
 * What ending a chain costs per link with `keepChain`. From 2 on, no Surge is
 * worth it any more: in 12 runs of 150 pieces the average longest chain grew
 * from 19 to 30, without a top out.
 */
const LINK = 4;

type Node = Pick<
  SearchState,
  "hold" | "canHold" | "b2b" | "combo" | "incoming" | "lockAt"
> & {
  /** Read it with `boardOf`. */
  board: FastBoard | null;
  /** Names the board. */
  hash: number;
  /** Undefined once the previews run out. */
  current: Tetromino | undefined;
  /** Next unread queue index. */
  next: number;
  /** Lines that have risen. They are not in `board`, only counted here. */
  rise: number;
  /** For each unseen piece drawn, which types could enter: a bit per TYPES. */
  draws: readonly number[];
  reward: number;
  score: number;
  dead: boolean;
  /** This move reached the goal of the run, so nothing follows it. */
  over: boolean;
  parent: Node | null;
  move: LineMove | null;
};

/** As `dealGarbage`: ready batches rise in order, at most `cap` lines. */
function land(queue: Incoming[], now: number, cap: number): number {
  let landed = 0;
  for (const entry of queue) {
    if (!isReady(entry, now)) continue;
    const rows = Math.min(entry.lines, cap - landed);
    entry.lines -= rows;
    landed += rows;
  }
  return landed;
}

const bitsOf = (types: readonly Tetromino[]) =>
  types.reduce((bits, type) => bits | (1 << TYPES.indexOf(type)), 0);

/** Whether the bag, refilled when empty, can deal one type from each draw. */
function canDeal(draws: readonly number[], unseen: readonly Tetromino[]) {
  const deal = (i: number, bag: number): boolean => {
    if (i === draws.length) return true;
    const left = bag || bitsOf(TYPES);
    for (let fit = draws[i] & left; fit; fit &= fit - 1)
      if (deal(i + 1, left & ~(fit & -fit))) return true;
    return false;
  };
  return deal(0, bitsOf(unseen));
}

/** Rows a dig drill has pushed in under `board`, where `rise` others rose. */
export function pushedIn(
  cheese: SearchState["cheese"],
  { garbage }: FastBoard,
  rise = 0,
) {
  if (!cheese) return 0;
  const rows = garbage.reduce((sum, row) => sum + row, rise);
  return Math.min(cheese.left, Math.max(0, cheese.rows - rows));
}

/** A placement, with what hold and the queue index become after it. */
type Choice = { landing: Landing; held: boolean; hold: Tetromino | null; next: number };

/** Where a piece can go and, once that was looked at, what it leaves. */
type Landing = Move & {
  after: { lines: number; garbage: number; allClear: boolean; top: number; hash: number } | null;
  /** What the board after it is `worth`, when the rest is as last `asked`. */
  asked: number;
  worth: number;
};

/**
 * What the searches of one state have worked out. About half the boards in a
 * search are there twice, by another order of the same pieces, and `judge`
 * searches the same state more than once.
 */
type Memory = {
  flat: Float64Array;
  landings: Map<number, { board: FastBoard; type: Tetromino; rise: number; all: Landing[] }>;
};
const memories = new WeakMap<SearchState, Memory>();

function memoryOf(state: SearchState, weights: Weights): Memory {
  // Judged once from the root, so every line of a search shares one scale.
  const flat = compileWeights(weights, situationOf(state));
  const known = memories.get(state);
  if (known?.flat.every((weight, i) => weight === flat[i])) return known;
  const memory: Memory = { flat, landings: new Map() };
  memories.set(state, memory);
  return memory;
}

function landingsOf({ landings }: Memory, node: Node, type: Tetromino): Landing[] {
  const { rise } = node;
  const board = boardOf(node);
  const key = hashOn(node.hash, [type.charCodeAt(0), rise]);
  const known = landings.get(key);
  // Two boards can have one hash, and a piece must never land on the wrong one.
  if (known && known.type === type && known.rise === rise && sameBoard(known.board, board)) return known.all;
  const all = fastMoves(board, type, rise).map(({ piece, spin }) => ({ piece, spin, after: null, asked: -1, worth: 0 }));
  landings.set(key, { board, type, rise, all });
  return all;
}

/** Built when first needed: of the tens of thousands of nodes few are searched further. */
const boardOf = (node: Node): FastBoard => (node.board ??= lockFast(boardOf(node.parent!), node.move!.piece).board);
/** Reused for every node that is only looked at. */
const scratch = toFast(emptyBoard());

/**
 * The best line for each promising first move, best first. Every first move has
 * its own lines, so it scores exactly what `scoreMove` gives it. A move not
 * listed looked worse after two pieces; score it with `scoreMove` to compare.
 */
export const searchLines = (
  state: SearchState,
  opts: Partial<SearchOptions> = {},
) => {
  const { groups, nodes } = beam(state, opts);
  return { lines: groups.map(([leaf]) => lineTo(leaf)), nodes };
};

/** Every line kept to the end that starts with `move`, best first. */
export const linesAfter = (
  state: SearchState,
  move: FirstMove,
  opts: Partial<SearchOptions> = {},
): Line[] => {
  const { x, y } = move.piece;
  const legal =
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    cells(move.piece).every(
      ([cx, cy]) => cx >= 0 && cx < WIDTH && cy >= 0 && cy < HEIGHT,
    );
  return legal ? beam(state, opts, move).groups.flat().map(lineTo) : [];
};

/** The best line that starts with `move`, or null if it cannot be played. */
export const scoreMove = (...args: Parameters<typeof linesAfter>): Line | null =>
  linesAfter(...args)[0] ?? null;

function beam(
  state: SearchState,
  options: Partial<SearchOptions>,
  forced?: FirstMove,
): { groups: Node[][]; nodes: number } {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const { rows, garbage } = state.board;
  const root: Node = {
    ...state,
    // A copy, as the caller may change theirs while it is remembered here.
    board: { rows: rows.slice(), garbage: garbage.slice() },
    canHold: state.canHold && !state.noHold,
    ...{ next: 0, rise: 0, reward: 0, score: 0, dead: false, over: false },
    ...{ draws: [], parent: null, move: null, hash: hashBoard(state.board) },
  };
  const memory = memoryOf(state, opts.weights);
  const first = expand(root, state, 0, memory, forced);
  let nodes = first.length;
  // One group of lines per first move. Groups never compete for room.
  let groups = distinct(first).map((node) => [node]);
  // With nothing stored and the same piece next, each placement is there twice.
  const twice =
    root.canHold && state.hold === null && state.queue[0] === state.current;
  const room = twice ? 2 * opts.moves : opts.moves;
  for (let depth = 1; depth < opts.depth; depth++) {
    groups = groups.map((group) => {
      const next = group.flatMap((n) => advance(n, state, depth, memory));
      nodes += next.length;
      // Lines that ended early only stay while no longer line survives.
      const longer = next.filter((n) => n.over || (!n.dead && !group.includes(n)));
      return distinct(longer.length ? longer : next).slice(0, opts.width);
    });
    groups.sort((a, b) => b[0].score - a[0].score);
    groups = groups.slice(0, room);
  }
  return { groups, nodes };
}

/** The best node for each distinct position, best first. */
function distinct(nodes: Node[]): Node[] {
  const best = new Map<number, Node>();
  for (const node of nodes) {
    const key = keyOf(node);
    const prior = best.get(key);
    if (!prior || node.score > prior.score) best.set(key, node);
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

/** A node's children, or the node itself once its line is over. */
function advance(
  node: Node,
  state: SearchState,
  depth: number,
  memory: Memory,
): Node[] {
  const ended = node.dead || node.over;
  const children = ended ? [] : expand(node, state, depth, memory);
  return children.length ? children : [node];
}

/** The moves that led to `leaf`, placed where they go on the real board. */
function lineTo(leaf: Node): Line {
  const moves: LineMove[] = [];
  for (let node = leaf; node.move; node = node.parent!) {
    const { piece } = node.move;
    const y = piece.y + node.parent!.rise;
    moves.push({ ...node.move, piece: { ...piece, y } });
  }
  return { score: leaf.score, moves: moves.reverse() };
}

/** What the moves up to `node` add up to. */
function total(node: Node, of: "attack" | "lines") {
  let sum = 0;
  for (let at = node; at.move; at = at.parent!) sum += at.move[of];
  return sum;
}

/** Identical nodes have identical futures, so only the best one is kept. */
function keyOf(node: Node): number {
  return hashOn(node.hash, [
    node.hold?.charCodeAt(0) ?? 0,
    node.current?.charCodeAt(0) ?? 0,
    node.next,
    node.b2b,
    node.combo,
    node.rise,
    node.dead ? 1 : 0,
    ...node.draws,
    ...node.incoming.flatMap((entry) => [entry.lines, entry.readyAt]),
  ]);
}

function expand(
  node: Node,
  state: SearchState,
  depth: number,
  memory: Memory,
  forced?: FirstMove,
): Node[] {
  const { queue } = state;
  const { current, hold } = node;
  const wanted = depth === 0 ? forced : undefined;
  const children: Node[] = [];
  const play = (
    type: Tetromino,
    held: boolean,
    holdAfter: Tetromino | null,
    next: number,
  ) => {
    const moves = landingsOf(memory, node, type);
    if (wanted && (wanted.held !== held || wanted.piece.type !== type))
      return moves.length;
    const target = wanted && footprint(wanted.piece);
    for (const landing of moves) {
      const { piece, spin } = landing;
      if (wanted && (spin !== wanted.spin || footprint(piece) !== target))
        continue;
      const choice = { landing, held, hold: holdAfter, next };
      children.push(place(node, state, depth, memory.flat, choice));
    }
    return moves.length;
  };

  // A spawn that is blocked has already lost, so it cannot be held away.
  if (current && !play(current, false, hold, node.next + 1)) return children;
  if (!node.canHold) return children;
  // Swapping with a stored piece of the same type changes nothing, so it is
  // only played when that move was asked for.
  if (hold !== null) {
    if (hold !== current || wanted)
      // With no known current piece, whatever arrives goes into hold.
      play(hold, true, current ?? null, node.next + 1);
  } else if (current && queue[node.next]) {
    // Even for the same piece this differs: it changes what comes next.
    play(queue[node.next], true, current, node.next + 2);
  }
  return children;
}

function place(
  node: Node,
  state: SearchState,
  depth: number,
  weights: Float64Array,
  choice: Choice,
): Node {
  const { landing, held } = choice;
  const { piece, spin } = landing;
  const look = () => lockFast(boardOf(node), piece, scratch);
  const fresh = !landing.after;
  if (!landing.after) {
    const { lines, garbage, allClear } = look();
    landing.after = { lines, garbage, allClear, top: stackHeight(scratch), hash: hashBoard(scratch) };
  }
  const { after } = landing;
  const { lines, garbage } = after;
  // Risen garbage is still on the board, so that is not all clear.
  const allClear = after.allClear && node.rise === 0;
  const result = attackFor({
    lines,
    spin,
    b2b: node.b2b,
    combo: node.combo,
    garbageCleared: garbage > 0,
    allClear,
  });
  const attack = Math.floor(
    result.total * garbageMultiplierAt(state.ramp, node.lockAt),
  );
  const queue = node.incoming.map((entry) => ({ ...entry }));
  const { cancelled, sent } = settleAttack(
    queue,
    attack,
    lines,
    state.pieces + depth + 1,
    state.openerPhase,
  );
  const tanked = lines ? 0 : land(queue, node.lockAt, state.garbageCap);
  const incoming = queue.filter((entry) => entry.lines > 0);
  const rise = node.rise + tanked;
  const move: LineMove = {
    piece,
    held,
    spin,
    lines,
    garbage,
    attack,
    sent,
    cancelled,
    surge: result.surge,
    b2b: result.b2b,
    combo: result.combo,
    tanked,
    allClear,
  };
  const reward =
    node.reward +
    DISCOUNT ** depth *
      moveScore(weights, {
        ...move,
        type: piece.type,
        allClear,
        b2bBefore: node.b2b,
      }) -
    (state.keepChain && lines && result.b2b < 0 ? LINK * Math.max(0, node.b2b) : 0);
  // The game ends when the next piece cannot enter or cells leave the board.
  // Below the visible top neither can happen.
  const current: Tetromino | undefined = state.queue[choice.next - 1];
  // Rows a dig drill adds count here only: where their holes are is not known.
  let board: FastBoard | null = null; // Only made where its height and hash do not say enough.
  const left = () => (board ??= lockFast(boardOf(node), piece).board);
  const under = rise + (state.cheese ? pushedIn(state.cheese, left(), rise) : 0);
  const top = after.top + under;
  const low = top <= VISIBLE;
  const fits = (type: Tetromino) => low || canSpawn(left(), type, under);
  const draws = current ? node.draws : [...node.draws, bitsOf(TYPES.filter(fits))];
  const enters = current ? fits(current) : low || canDeal(draws, state.unseen);
  const dead = top > HEIGHT || !enters;
  const pending = incoming.reduce((sum, entry) => sum + entry.lines, 0);
  // All that its worth depends on besides the board, as one number.
  const seen = ((pending * 1024 + rise) * 4096 + result.b2b + 1) * 8 + TYPES.indexOf(choice.hold!) + 1;
  if (landing.asked !== seen) {
    if (!fresh) look();
    landing.worth = boardScore(weights, scratch, rise, choice.hold, result.b2b, pending);
    landing.asked = seen;
  }
  const position = landing.worth;
  let worth = reward + position;
  // The position after the last piece is worth nothing; it only breaks ties.
  if (depth + 1 === state.finalPieces)
    worth = total(node, "attack") + attack + worth / 1000;
  // Holes in risen garbage are not known yet, so then no goal is sure.
  const over =
    !dead &&
    !rise &&
    !!state.reached?.(left(), total(node, "lines") + lines, depth + 1);
  if (over) worth = OVER - (depth + 1) + worth / 1000;
  const score = worth + (dead ? DEAD : 0);
  return {
    board,
    hash: after.hash,
    current,
    hold: choice.hold,
    canHold: !state.noHold,
    next: choice.next,
    b2b: result.b2b,
    combo: result.combo,
    incoming,
    // Added up piece by piece, as the game's clock is, so rounding agrees.
    lockAt: node.lockAt + state.msPerPiece,
    rise,
    draws,
    reward,
    score,
    dead,
    over,
    parent: node,
    move,
  };
}
