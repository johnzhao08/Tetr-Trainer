// Bitboard idea adapted from Afterline (MIT), see THIRD_PARTY_NOTICES.md.
import { HEIGHT, SHAPES, WIDTH } from "./board";
import type { Board, Piece } from "./board";

/**
 * A board as one bitmask per row (bit x set when filled), y = 0 at the floor.
 * `garbage[y]` is 1 when row y holds garbage, which is all a line clear needs
 * to know. Small enough to copy for every node of a search.
 */
export type FastBoard = { rows: Uint16Array; garbage: Uint8Array };

export const FULL_ROW = (1 << WIDTH) - 1;

export function toFast(board: Board): FastBoard {
  const rows = new Uint16Array(HEIGHT);
  const garbage = new Uint8Array(HEIGHT);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      if (board[y][x] === null) continue;
      rows[y] |= 1 << x;
      if (board[y][x] === "X") garbage[y] = 1;
    }
  return { rows, garbage };
}

const noRows = (): FastBoard => ({ rows: new Uint16Array(HEIGHT), garbage: new Uint8Array(HEIGHT) });

/** `lock` from board.ts for a legal piece, written `into` another board; the input is left untouched. */
export function lockFast(board: FastBoard, piece: Piece, into = noRows()) {
  const { rows, garbage } = into;
  rows.set(board.rows);
  garbage.set(board.garbage);
  for (const [dx, dy] of SHAPES[piece.type][piece.rotation])
    rows[piece.y + dy] |= 1 << (piece.x + dx);
  let kept = 0;
  let lines = 0;
  let cleared = 0;
  let left = 0;
  for (let y = 0; y < HEIGHT; y++) {
    if (rows[y] === FULL_ROW) {
      lines++;
      cleared += garbage[y];
      continue;
    }
    left |= rows[y];
    rows[kept] = rows[y];
    garbage[kept++] = garbage[y];
  }
  rows.fill(0, kept);
  garbage.fill(0, kept);
  return {
    board: into,
    lines,
    garbage: cleared,
    allClear: lines > 0 && left === 0,
  };
}

/** Rows up to and including the highest filled one. */
export function stackHeight({ rows }: FastBoard): number {
  let y = HEIGHT;
  while (y > 0 && rows[y - 1] === 0) y--;
  return y;
}

/** Per column, the index of the highest filled cell plus one (0 when empty). */
export function columnHeights(board: FastBoard): number[] {
  const heights = Array<number>(WIDTH).fill(0);
  let unseen = FULL_ROW;
  for (let y = stackHeight(board) - 1; y >= 0 && unseen; y--) {
    let found = board.rows[y] & unseen;
    unseen &= ~found;
    for (; found; found &= found - 1)
      heights[31 - Math.clz32(found & -found)] = y + 1;
  }
  return heights;
}

export function sameBoard(a: FastBoard, b: FastBoard) {
  for (let y = 0; y < HEIGHT; y++) if (a.rows[y] !== b.rows[y] || a.garbage[y] !== b.garbage[y]) return false;
  return true;
}

/** Adds `values` to a safe-integer hash. */
export function hashOn(hash: number, values: readonly number[]): number {
  let a = Math.floor(hash / 0x200000);
  let b = hash % 0x200000;
  for (const v of values) {
    a = Math.imul(a ^ v, 0x01000193);
    b = Math.imul(b ^ v, 0x5bd1e995);
    b ^= b >>> 15;
  }
  return (a >>> 0) * 0x200000 + (b >>> 11);
}

/** A safe-integer hash of the cells, garbage rows and `extra` values. */
export function hashBoard(board: FastBoard, extra: readonly number[] = []): number {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  const mix = (v: number) => {
    a = Math.imul(a ^ v, 0x01000193);
    b = Math.imul(b ^ v, 0x5bd1e995);
    b ^= b >>> 15;
  };
  const top = stackHeight(board);
  mix(top); // Keeps the last row apart from the first extra value.
  for (let y = 0; y < top; y++)
    mix(board.rows[y] | (board.garbage[y] << WIDTH));
  for (const v of extra) mix(v);
  return (a >>> 0) * 0x200000 + (b >>> 11);
}
