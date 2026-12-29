// The model of a guide: a page that explains one technique on boards you can play.

import { cells, lock } from "./board";
import type { Board, Piece, Tetromino } from "./board";
import type { Spin } from "./attack";
import { keysIn, keysText, shiftText } from "./keysIn";
import { boardFromRows, rowsToCells } from "./position";
import type { Goal, PuzzleDef } from "./puzzle";
import type { Start } from "./skills";
import type { BoardSource } from "./sources";
import { findPlacements, findSpins } from "./spins";

/**
 * A few pieces, up to the one worth looking at. In `rows`, top row first, "X"
 * was there before, a letter is a piece of this step and "*" is the last one.
 * Where it matters what is garbage, a small letter is a block of the player's
 * own that was there before, and "X" is garbage.
 */
export type GuideStep = {
  rows: readonly string[];
  /** The pieces of the step as they are played; the last is the one drawn as "*". */
  order: string;
  text: string;
};

export type GuideExample = {
  id: string;
  title: string;
  source: BoardSource;
  steps: readonly GuideStep[];
  /** What to see in the board that is left. */
  end: string;
  /** The Back-to-Back chain running at the start, where the text counts on one. None when left out. */
  b2b?: number;
  /** What playing it asks for, when that is not the clears as they are drawn. */
  goal?: Goal;
};

export type Practise = { label: string; start: Start };

export type GuideCard = {
  id: string;
  name: string;
  also: string;
  examples: readonly GuideExample[];
  /** Lists under the boards, such as how to spot it. */
  lists: readonly { title: string; items: readonly string[] }[];
};

export type GuideTable = {
  title: string;
  columns: readonly string[];
  rows: readonly { label: string; values: readonly number[]; unit?: string }[];
  note: string;
};

export type Guide = {
  id: string;
  title: string;
  /** For the card in the Library. */
  summary: string;
  skills: readonly string[];
  intro: string;
  practise: readonly Practise[];
  basics: { title: string; points: readonly (readonly [name: string, text: string])[] };
  table?: GuideTable;
  cards: readonly GuideCard[];
  /** Draws each piece that spins once more, right before its last turn. */
  turns?: true;
};

export type GuideMove = { piece: Piece; spin: Spin; lines: number };

const isEmpty = (row: string) => /^\.*$/.test(row);
const trim = (rows: string[]) => {
  const top = rows.findIndex((row) => !isEmpty(row));
  return top < 0 ? [] : rows.slice(top);
};
const toRows = (board: Board) => trim(board.map((row) => row.map((c) => (c ? "X" : ".")).join("")).reverse());

/** The board before the first piece of a step, with the player's own blocks as capitals. */
const start = ({ rows }: GuideStep) => trim(rows.map((row) => row.replace(/[A-WYZ*]/g, ".").toUpperCase()));

/** The same board as it is compared: every block is an "X". */
export const before = (step: GuideStep) => start(step).map((row) => row.replace(/[A-Z]/g, "X"));

export const guideExamples = (guide: Guide) => guide.cards.flatMap((card) => card.examples);

/** The board once the last piece has landed, in the colours of the pieces, with at least two rows to draw. */
export function leftOver({ steps }: GuideExample): string[] {
  const { rows, order } = steps[steps.length - 1];
  const left = trim(rows.filter((row) => row.includes(".")).map((row) => row.replaceAll("*", order.slice(-1))));
  return [...Array<string>(Math.max(0, 2 - left.length)).fill(".".repeat(10)), ...left];
}

const footprint = (points: readonly (readonly number[])[]) => points.map((p) => p.join()).sort().join(" ");

/** Every piece of the example where it is drawn. Throws if one cannot get there with instant soft drop. */
export function playExample({ id, steps }: GuideExample): { moves: GuideMove[]; after: string[] }[] {
  const options = { instantSoftDrop: true };
  let board = boardFromRows(before(steps[0]));
  return steps.map(({ rows, order }) => {
    const moves = [...order].map((letter, i): GuideMove => {
      const type = letter as Tetromino;
      const last = i === order.length - 1;
      const want = footprint(rowsToCells(rows).flatMap(({ x, y, char }) => (char === (last ? "*" : letter) ? [[x, y]] : [])));
      const there = ({ piece }: { piece: Piece }) => footprint(cells(piece)) === want;
      const spins = last ? findSpins(board, type, options).filter(there) : [];
      const spin = spins.find((s) => s.spin === "full") ?? spins[0];
      const move = spin ?? findPlacements(board, type, options).find(there);
      if (!move) throw new Error(`Example ${id}: the ${type} cannot get there`);
      if (!last && move.lines) throw new Error(`Example ${id}: the ${type} clears a line in the middle of a step`);
      board = lock(board, move.piece).board;
      return { piece: move.piece, spin: spin?.spin ?? null, lines: move.lines };
    });
    return { moves, after: toRows(board) };
  });
}

function goalOf({ piece, spin, lines }: GuideMove): Goal {
  if (spin === "full") return { kind: "tspin", lines };
  if (spin) return { kind: "spinClear", piece: piece.type, lines, mini: true };
  return lines ? { kind: "clear", piece: piece.type, lines } : { kind: "place", any: [{ piece, spin }] };
}

/** The example as a puzzle: the same pieces in the same order, and any way to the same clears. */
export function examplePuzzle(example: GuideExample): PuzzleDef {
  const { id, title, steps, end, b2b } = example;
  const played = playExample(example);
  const goals = played.map(({ moves }) => goalOf(moves[moves.length - 1]));
  const [first] = played[0].moves;
  const queue = [...steps.map(({ order }) => order).join("")] as Tetromino[];
  return {
    id: `guide-${id}`,
    title,
    themes: [],
    prompt: title,
    ...(b2b !== undefined && { note: `A Back-to-Back chain of ${b2b} is running at the start.` }),
    hint: `Start with the ${first.piece.type}.`,
    explanation: end,
    position: { rows: start(steps[0]), queue, ...(b2b !== undefined && { b2b }) },
    goal: example.goal ?? (goals.length === 1 ? goals[0] : { kind: "chain", steps: goals }),
    pieceLimit: queue.length,
    guide: [first.piece],
  };
}

/** For each step whose last piece spins in: its keys, and where it stands before the last turn. */
export function turnPictures(example: GuideExample): ({ rows: string[]; keys: string; shift: string } | null)[] {
  let board = boardFromRows(before(example.steps[0]));
  return playExample(example).map(({ moves }, i) => {
    const { piece, spin } = moves[moves.length - 1];
    for (const { piece: placed } of moves.slice(0, -1)) board = lock(board, placed).board;
    const found = spin && keysIn(board, piece);
    board = lock(board, piece).board;
    if (!found) return null;
    const { rows } = example.steps[i];
    const at = cells(found.before);
    const height = Math.max(rows.length, ...at.map(([, y]) => y + 1));
    const drawn = [...Array<string>(height - rows.length).fill(".".repeat(10)), ...rows.map((row) => row.replaceAll("*", "."))]
      .map((row) => [...row]);
    for (const [x, y] of at) drawn[height - 1 - y][x] = piece.type;
    return { rows: drawn.map((row) => row.join("")), keys: keysText(found.keys), shift: shiftText(found.shift) };
  });
}

/** A step in words, for who cannot see the board. */
export function inWords({ rows, order }: GuideStep): string {
  const slot = rowsToCells(rows).filter(({ char }) => char === "*").map(({ x }) => x + 1);
  const [lo, hi] = [Math.min(...slot), Math.max(...slot)];
  const placed = [...order.slice(0, -1)].join(", ");
  const where = lo === hi ? `column ${lo}` : `columns ${lo} to ${hi}`;
  return `${placed ? `${placed} placed. ` : ""}The ${order.slice(-1)} goes into ${where}.`;
}
