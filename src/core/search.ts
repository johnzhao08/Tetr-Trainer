// Beam search adapted from Afterline (MIT), see THIRD_PARTY_NOTICES.md.
import { cells, HEIGHT, TYPES, VISIBLE, WIDTH } from "./board";
import type { Piece, Tetromino } from "./board";
import { attackFor } from "./attack";
import type { Spin } from "./attack";
import {
  boardFeatures,
  DEFAULT_WEIGHTS,
  moveFeatures,
  weigh,
} from "./evaluate";
import type { Weights } from "./evaluate";
import { hashBoard, lockFast, stackHeight } from "./fastBoard";
import type { FastBoard } from "./fastBoard";
import { canSpawn, fastMoves, footprint } from "./fastMoves";
import { settleAttack } from "./incoming";

/** `queue` holds the visible previews only. */
export type SearchState = {
  board: FastBoard;
  current: Tetromino;
  hold: Tetromino | null;
  canHold: boolean;
  queue: readonly Tetromino[];
  /**
   * What the bag can still deal after the previews, or all seven types when the
   * previews end a bag. A player who counts bags knows this too.
   */
  unseen: readonly Tetromino[];
  /** As Game stores them; -1 means no chain. */
  b2b: number;
  combo: number;
  /** Pending garbage lines, all treated as ready. */
  incoming: number;
  /** Pieces locked so far, for the opener phase. */
  pieces: number;
  openerPhase: number;
  garbageCap: number;
  multiplier: number;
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

type Node = Pick<
  SearchState,
  "board" | "hold" | "canHold" | "b2b" | "combo" | "incoming"
> & {
  /** Undefined once the previews run out. */
  current: Tetromino | undefined;
  /** Next unread queue index. */
  next: number;
  /** Lines that have risen. They are not in `board`, only counted here. */
  rise: number;
  reward: number;
  score: number;
  dead: boolean;
  parent: Node | null;
  move: LineMove | null;
};

/** A placement, with what hold and the queue index become after it. */
type Choice = FirstMove & { hold: Tetromino | null; next: number };

/**
 * The best line for each promising first move, best first. Every first move has
 * its own lines, so it scores exactly what `scoreMove` gives it. A move not
 * listed looked worse after two pieces; score it with `scoreMove` to compare.
 */
export const searchLines = (
  state: SearchState,
  opts: Partial<SearchOptions> = {},
) => beam(state, opts);

/** The best line that starts with `move`, or null if it cannot be played. */
export const scoreMove = (
  state: SearchState,
  move: FirstMove,
  opts: Partial<SearchOptions> = {},
): Line | null => {
  const { x, y } = move.piece;
  const legal =
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    cells(move.piece).every(
      ([cx, cy]) => cx >= 0 && cx < WIDTH && cy >= 0 && cy < HEIGHT,
    );
  return (legal && beam(state, opts, move).lines[0]) || null;
};

function beam(
  state: SearchState,
  options: Partial<SearchOptions>,
  forced?: FirstMove,
): { lines: Line[]; nodes: number } {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const root: Node = {
    ...state,
    ...{ next: 0, rise: 0, reward: 0, score: 0, dead: false },
    ...{ parent: null, move: null },
  };
  const first = expand(root, state, 0, opts.weights, forced);
  let nodes = first.length;
  // One group of lines per first move. Groups never compete for room.
  let groups = distinct(first).map((node) => [node]);
  for (let depth = 1; depth < opts.depth; depth++) {
    groups = groups.map((group) => {
      const next = group.flatMap((n) => advance(n, state, depth, opts.weights));
      nodes += next.length;
      // Lines that ended early only stay while no longer line survives.
      const longer = next.filter((n) => !n.dead && !group.includes(n));
      return distinct(longer.length ? longer : next).slice(0, opts.width);
    });
    groups.sort((a, b) => b[0].score - a[0].score);
    groups = groups.slice(0, opts.moves);
  }
  return { lines: groups.map(([leaf]) => lineTo(leaf)), nodes };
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
  weights: Weights,
): Node[] {
  const children = node.dead ? [] : expand(node, state, depth, weights);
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

/** Identical nodes have identical futures, so only the best one is kept. */
function keyOf(node: Node): number {
  return hashBoard(node.board, [
    node.hold?.charCodeAt(0) ?? 0,
    node.current?.charCodeAt(0) ?? 0,
    node.next,
    node.b2b,
    node.combo,
    node.incoming,
    node.rise,
    node.dead ? 1 : 0,
  ]);
}

function expand(
  node: Node,
  state: SearchState,
  depth: number,
  weights: Weights,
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
    only?: readonly number[],
  ) => {
    const moves = fastMoves(node.board, type, node.rise);
    if (wanted && (wanted.held !== held || wanted.piece.type !== type))
      return moves.length;
    const target = wanted && footprint(wanted.piece);
    for (const { piece, spin } of moves) {
      if (wanted && (spin !== wanted.spin || footprint(piece) !== target))
        continue;
      if (only && !only.includes(footprint(piece))) continue;
      const choice = { piece, spin, held, hold: holdAfter, next };
      children.push(place(node, state, depth, weights, choice));
    }
    return moves.length;
  };

  // A spawn that is blocked has already lost, so it cannot be held away.
  if (current && !play(current, false, hold, node.next + 1)) return children;
  if (!node.canHold) return children;
  // Swapping for the same piece adds nothing, unless that move was asked for.
  if (hold !== null) {
    if (hold !== current || wanted)
      // With no known current piece, whatever arrives goes into hold.
      play(hold, true, current ?? null, node.next + 1);
  } else if (current && queue[node.next]) {
    // Storing a piece to get the same one is only worth listing where playing
    // it straight away loses, because the piece after that may still fit.
    const lost = children.filter((c) => c.dead);
    const same = queue[node.next] === current && !wanted;
    const only = same ? lost.map((c) => footprint(c.move!.piece)) : undefined;
    if (!only || only.length)
      play(queue[node.next], true, current, node.next + 2, only);
  }
  return children;
}

function place(
  node: Node,
  state: SearchState,
  depth: number,
  weights: Weights,
  choice: Choice,
): Node {
  const { piece, spin, held } = choice;
  const locked = lockFast(node.board, piece);
  const { lines } = locked;
  // Risen garbage is still on the board, so that is not all clear.
  const allClear = locked.allClear && node.rise === 0;
  const result = attackFor({
    lines,
    spin,
    b2b: node.b2b,
    combo: node.combo,
    garbageCleared: locked.garbage > 0,
    allClear,
  });
  const attack = Math.floor(result.total * state.multiplier);
  let { incoming } = node;
  let cancelled = 0;
  let sent = attack;
  if (incoming > 0) {
    const pending = [{ lines: incoming, readyAt: 0 }];
    ({ cancelled, sent } = settleAttack(
      pending,
      attack,
      lines,
      state.pieces + depth + 1,
      state.openerPhase,
    ));
    incoming -= cancelled;
  }
  const tanked = lines ? 0 : Math.min(incoming, state.garbageCap);
  incoming -= tanked;
  const rise = node.rise + tanked;
  const move: LineMove = {
    piece,
    held,
    spin,
    lines,
    garbage: locked.garbage,
    attack,
    sent,
    cancelled,
    surge: result.surge,
    b2b: result.b2b,
    combo: result.combo,
    tanked,
  };
  const reward =
    node.reward +
    DISCOUNT ** depth *
      weigh(moveFeatures({ ...move, allClear, b2bBefore: node.b2b }), weights);
  // The game ends when the next piece cannot enter or cells leave the board.
  // Below the visible top neither can happen. An unseen next piece is one the
  // bag still holds, or any type once that bag has run out.
  const { queue, unseen } = state;
  const fromBag = choice.next <= queue.length + unseen.length ? unseen : TYPES;
  const current: Tetromino | undefined = queue[choice.next - 1];
  const top = stackHeight(locked.board) + rise;
  const fits = (type: Tetromino) => canSpawn(locked.board, type, rise);
  const enters = () => (current ? fits(current) : fromBag.some(fits));
  const dead = top > VISIBLE && (top > HEIGHT || !enters());
  const board = boardFeatures(locked.board, rise, choice.hold, result.b2b);
  const score = reward + weigh(board, weights) + (dead ? DEAD : 0);
  return {
    board: locked.board,
    current,
    hold: choice.hold,
    canHold: true,
    next: choice.next,
    b2b: result.b2b,
    combo: result.combo,
    incoming,
    rise,
    reward,
    score,
    dead,
    parent: node,
    move,
  };
}
