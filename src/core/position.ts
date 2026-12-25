import { emptyBoard, HEIGHT, TYPES, WIDTH } from "./board";
import type { Board, Cell, Tetromino } from "./board";
import { defaultOptions } from "./incoming";

/** A fixed starting point for a puzzle. State fields mirror GameState. */
export type Position = {
  /** Top-down rows, 10 wide: piece letters, X garbage, "." empty. */
  rows: string[];
  /** Pieces dealt first; the game continues with random bags after them. */
  queue: Tetromino[];
  hold?: Tetromino | null;
  /** Starting B2B counter as Game stores it (-1 means none). */
  b2b?: number;
  combo?: number;
  /**
   * Garbage packets, oldest first: lines that land on the next non-clearing
   * lock, or `later` for one that does not get here during the puzzle.
   */
  incoming?: (number | { later: number })[];
  /** The next piece is still in the opener phase: its attack cancels double. */
  opener?: true;
  /** What attack is multiplied by late in a match; 1 when left out. */
  multiplier?: number;
};

const linesOf = (packet: number | { later: number }) =>
  typeof packet === "number" ? packet : packet?.later;

/** What the board does not show: the chain, and the garbage on its way. */
export function conditions({ b2b = -1, combo = -1, incoming = [], opener, multiplier = 1 }: Position) {
  const sum = (later: boolean) =>
    incoming
      .filter((packet) => (typeof packet !== "number") === later)
      .reduce<number>((n, packet) => n + linesOf(packet), 0);
  const [ready, later] = [sum(false), sum(true)];
  const lines = (n: number, more = "") => `${n}${more} garbage line${n === 1 ? "" : "s"}`;
  const texts: string[] = [];
  // At 0 the last clear only started it, but the next one already counts more.
  if (b2b >= 0) texts.push(`Back-to-back chain: ${b2b || "0, so a quad or spin now makes it 1"}`);
  if (combo >= 0) texts.push(`Combo: ${combo || "0, so a clear now makes it 1"}`);
  const { garbageCap } = defaultOptions();
  const rise = ready > garbageCap ? `, ${garbageCap} of them rise` : " to rise";
  if (ready) texts.push(`${lines(ready)} ready${rise} unless this piece clears a line`);
  if (later) texts.push(`${lines(later, ready ? " more" : "")} on the way`);
  if (opener && incoming.length)
    texts.push("Opener phase: attack cancels double when more garbage than that is waiting");
  if (multiplier >= 1.05) texts.push(`Late in the match: attack counts ${multiplier.toFixed(1)} times`);
  return texts;
}

/** Top-down text rows to board cells, with the last row at y = 0. */
export function rowsToCells(rows: readonly string[]) {
  return rows.flatMap((row, i) =>
    [...row].flatMap((char, x) =>
      char === "." ? [] : [{ x, y: rows.length - 1 - i, char }],
    ),
  );
}

/** Board from top-down rows. "G" (opener guides) fills as garbage. */
export function boardFromRows(rows: readonly string[]): Board {
  const board = emptyBoard();
  for (const { x, y, char } of rowsToCells(rows))
    board[y][x] = (char === "G" ? "X" : char) as Cell;
  return board;
}

/** What each piece is in a mirror. */
export const SWAP: Record<Tetromino, Tetromino> = {
  I: "I", O: "O", T: "T", J: "L", L: "J", S: "Z", Z: "S",
};

/** Left-right mirror: x becomes 9 - x, J and L swap, S and Z swap. */
export function mirrorPosition(p: Position): Position {
  const swapChar = (c: string) => SWAP[c as Tetromino] ?? c;
  return {
    ...p,
    rows: p.rows.map((row) => [...row].reverse().map(swapChar).join("")),
    queue: p.queue.map((t) => SWAP[t]),
    ...(p.hold !== undefined && { hold: p.hold && SWAP[p.hold] }),
  };
}

/** Problems with a position; empty when it is playable. */
export function validatePosition(p: Position): string[] {
  const errors: string[] = [];
  if (p.rows.length > HEIGHT) errors.push(`More than ${HEIGHT} rows`);
  p.rows.forEach((row, i) => {
    if (row.length !== WIDTH) errors.push(`Row ${i} is not ${WIDTH} wide`);
    else if (/[^.IJLOSTZX]/.test(row)) errors.push(`Row ${i} has a bad character`);
    else if (!row.includes(".")) errors.push(`Row ${i} is already full`);
  });
  if (p.queue.length === 0) errors.push("Empty queue");
  if (p.queue.some((t) => !TYPES.includes(t))) errors.push("Bad piece in queue");
  if (p.hold && !TYPES.includes(p.hold)) errors.push("Bad hold piece");
  if (p.incoming?.map(linesOf).some((n) => !Number.isInteger(n) || n < 1))
    errors.push("Incoming garbage must be positive whole numbers");
  if (p.multiplier !== undefined && !(p.multiplier >= 1 && p.multiplier < 100)) errors.push("Bad multiplier");
  return errors;
}
