// Which openers a first bag allows, worked out on the boards of openerNames.ts:
// one piece in hold at most, instant soft drop, mirrored or not. The engine only
// checks those boards. Nothing here makes a new one.

import { cells, emptyBoard, SHAPES, TYPES } from "./board";
import type { Piece, Point, Tetromino } from "./board";
import { FIRST_BAGS } from "./openerNames";
import type { FirstBag } from "./openerNames";
import { mirrorPosition, rowsToCells } from "./position";
import { findPlacements, findSpins } from "./spins";

export type Move = {
  piece: Tetromino;
  /** "swap": it comes out of hold and goes down, and the piece in play goes in. */
  how: "place" | "hold" | "swap";
  /** What goes into hold in a swap; left out when the next bag has begun. */
  kept?: Tetromino;
  spins?: true;
};
export type Build = FirstBag & { moves: Move[] };

/** Sets of pieces are bits, in the order of `TYPES`. */
const bit = (type: Tetromino) => 1 << TYPES.indexOf(type);

type Picture = FirstBag & {
  at: ReadonlyMap<Tetromino, readonly Point[]>;
  /** All its pieces. One of the bag is missing where a page shows six. */
  all: number;
  /** Rows without a gap. They clear with the last piece. */
  full: readonly number[];
  /** The T fills them, with a spin. */
  spun: boolean;
  /** They may clear before the last piece, which then lies lower. */
  loose: boolean;
  /** What `fits` has found so far. */
  known: Map<number, boolean>;
};

function picture({ rows, source }: FirstBag, loose: boolean): Picture {
  const at = new Map<Tetromino, Point[]>();
  for (const { x, y, char } of rowsToCells(rows)) {
    const type = char as Tetromino;
    at.set(type, [...(at.get(type) ?? []), [x, y]]);
  }
  const full = rows.flatMap((row, i) => (row.includes(".") ? [] : [rows.length - 1 - i]));
  return {
    rows,
    source,
    at,
    all: [...at.keys()].reduce((set, type) => set | bit(type), 0),
    full,
    spun: !!at.get("T")?.some(([, y]) => full.includes(y)),
    loose,
    known: new Map(),
  };
}

const INSTANT = { instantSoftDrop: true };

/** Whether a player can put this piece in its place once the pieces of `down` are there. */
function fits(p: Picture, down: number, type: Tetromino): boolean {
  const key = down * 8 + TYPES.indexOf(type);
  let known = p.known.get(key);
  if (known === undefined) p.known.set(key, (known = p.at.has(type) && reaches(p, down, type)));
  return known;
}

function reaches(p: Picture, down: number, type: Tetromino): boolean {
  let place = p.at.get(type)!;
  let board = emptyBoard();
  for (const [other, points] of p.at) if (down & bit(other)) for (const [x, y] of points) board[y][x] = other;
  if (p.loose) {
    const gone = p.full.filter((y) => board[y].every(Boolean));
    board = [...board.filter((_, y) => !gone.includes(y)), ...emptyBoard().slice(0, gone.length)];
    place = place.map(([x, y]): Point => [x, y - gone.filter((row) => row < y).length]);
  }
  const own = (x: number, y: number) => place.some(([px, py]) => px === x && py === y);
  const there = ({ piece }: { piece: Piece }) => cells(piece).every(([x, y]) => own(x, y));
  const last = (down | bit(type)) === p.all;
  if (type === "T" && p.spun)
    return (last || p.loose) && findSpins(board, type, INSTANT).some((m) => m.spin === "full" && m.lines === p.full.length && there(m));
  // A row that clears before the last piece would break the picture.
  if (!p.loose && !last && p.full.some((y) => board[y].every((cell, x) => cell || own(x, y)))) return false;
  if (!place.some(([x, y]) => !y || board[y - 1][x])) return false;
  // Nothing above it: any piece can be dropped there. The full search is slow and only needed under something.
  return !place.some(([x, y]) => board.some((row, above) => above > y && row[x])) || findPlacements(board, type, INSTANT).some(there);
}

type Way = { down: number; hold: Tetromino | null; moves: Move[] };

/** Every way to go on with the next piece of the bag, or with none left, when only the hold can be let go. */
function after(p: Picture, { down, hold, moves }: Way, next?: Tetromino): Way[] {
  const move = (piece: Tetromino, how: Move["how"]): Move[] =>
    [...moves, {
      piece, how, ...(how === "swap" && next && { kept: next }), ...(how !== "hold" && piece === "T" && p.spun && { spins: true as const }),
    }];
  const ways: Way[] = [];
  if (next && fits(p, down, next)) ways.push({ down: down | bit(next), hold, moves: move(next, "place") });
  if (next && !hold) ways.push({ down, hold: next, moves: move(next, "hold") });
  if (hold && fits(p, down, hold)) ways.push({ down: down | bit(hold), hold: next ?? null, moves: move(hold, "swap") });
  return ways;
}

/** The moves that make the picture, or how far it got: the piece nobody can use then, with another in hold. */
type Tried = { moves: Move[] } | (Way & { next?: Tetromino });

function attempt(p: Picture, bag: string): Tried {
  // After so many pieces the ways differ only in what is in hold.
  let ways: Way[] = [{ down: 0, hold: null, moves: [] }];
  for (let i = 0; ; i++) {
    const done = ways.find(({ down }) => down === p.all);
    if (done) return { moves: done.moves };
    const next = bag[i] as Tetromino | undefined;
    const found = new Map<Tetromino | null, Way>();
    for (const way of ways) for (const on of after(p, way, next)) if (!found.has(on.hold)) found.set(on.hold, on);
    if (!found.size) return { ...ways[0], next };
    ways = [...found.values()];
  }
}

const both = ({ rows, source }: FirstBag, loose = false) =>
  [rows, mirrorPosition({ rows: [...rows], queue: [] }).rows].map((side) => picture({ rows: side, source }, loose));
function lazily<T>(make: (id: string) => T): (id: string) => T {
  const made = new Map<string, T>();
  return (id) => {
    if (!made.has(id)) made.set(id, make(id));
    return made.get(id)!;
  };
}
/** The first bags of an opener as they are drawn, the one of its card first, each with its mirror. */
const drawn = lazily((id) => FIRST_BAGS[id].flatMap((bag) => both(bag)));

/** The opener as its page draws it, with this bag, or null. */
export function buildFrom(id: string, bag: string): Build | null {
  for (const p of drawn(id)) {
    const tried = attempt(p, bag);
    if (!("down" in tried)) return { rows: p.rows, source: p.source, moves: tried.moves };
  }
  return null;
}

/** Each way a piece can lie, once, from its lowest cell, the left one of two. */
const TURNED = Object.fromEntries(TYPES.map((type) => {
  const ways = SHAPES[type].map((shape) => {
    const sorted = [...shape].sort(([ax, ay], [bx, by]) => ay - by || ax - bx);
    return sorted.map(([x, y]): Point => [x - sorted[0][0], y - sorted[0][1]]);
  });
  return [type, [...new Map(ways.map((way) => [way.join(), way])).values()]];
})) as Record<Tetromino, Point[][]>;

/** The same outline made of pieces that lie in other places, the picture itself among them. */
export function arrangements(rows: readonly string[]): string[][] {
  const grid: string[][] = [...rows].reverse().map((row) => [...row].map((c) => (c === "." ? "." : "")));
  const found = new Set<string>();
  const fill = (left: readonly Tetromino[]) => {
    const y = grid.findIndex((row) => row.includes(""));
    if (y < 0) return void found.add([...grid].reverse().map((row) => row.join("")).join("/"));
    const x = grid[y].indexOf("");
    for (const type of left)
      for (const shape of TURNED[type]) {
        const place = shape.map(([dx, dy]) => [x + dx, y + dy]);
        if (!place.every(([cx, cy]) => grid[cy]?.[cx] === "")) continue;
        for (const [cx, cy] of place) grid[cy][cx] = type;
        fill(left.filter((other) => other !== type));
        for (const [cx, cy] of place) grid[cy][cx] = "";
      }
  };
  fill(TYPES);
  return [...found].map((text) => text.split("/"));
}
const outlines = lazily((id) => FIRST_BAGS[id].flatMap((bag) => {
  const { spun } = picture(bag, true);
  return arrangements(bag.rows).flatMap((rows) => both({ ...bag, rows }, true)).filter((p) => p.spun === spun);
}));

/**
 * True when nobody can build the opener with this bag, not even its outline with
 * the pieces in other places, as in 94 of the 4,038 starts of real rounds that
 * openerNames.ts names. A bag that allows only such an outline is neither a yes
 * nor a no. Where the opener clears its rows with a T-spin, an outline without
 * the spin does not count: it sends next to nothing, and the spin is the point.
 */
export const ruledOut = (id: string, bag: string): boolean => outlines(id).every((p) => "down" in attempt(p, bag));

/** The pieces that lie before this one in every order that makes the picture. */
function needs(p: Picture, type: Tetromino): number {
  let common = p.all & ~bit(type);
  const ends = new Map<number, boolean>([[p.all, true]]);
  const finish = (down: number): boolean => {
    const known = ends.get(down);
    if (known !== undefined) return known;
    let any = false;
    for (const next of p.at.keys())
      if (!(down & bit(next)) && fits(p, down, next) && finish(down | bit(next))) {
        any = true;
        if (next === type) common &= down;
      }
    ends.set(down, any);
    return any;
  };
  finish(0);
  return common;
}

const SPARE = "has no place in this picture";

/** The first bag that gets furthest before a piece has nowhere to go, and in a sentence what stops it there. */
export function whyNot(id: string, bag: string): FirstBag & { text: string } {
  const [{ p, down, hold, next }] = drawn(id)
    .flatMap((p) => {
      const tried = attempt(p, bag);
      return "down" in tried ? [{ p, ...tried }] : [];
    })
    .sort((a, b) => b.moves.length - a.moves.length);
  const touches = (type: Tetromino, other: Tetromino, how: (rows: number) => boolean) =>
    p.at.get(type)!.some(([x, y]) => p.at.get(other)!.some(([ox, oy]) => ox === x && how(y - oy)));
  const pieces = [...bag].filter((type) => p.at.has(type as Tetromino)) as Tetromino[];
  /** What it has to wait for, in the order of the bag, and what lies over its place already. */
  const waits = (type: Tetromino) => pieces.filter((other) => needs(p, type) & ~down & bit(other));
  const cover = (type: Tetromino) => pieces.find((other) => down & bit(other) && touches(other, type, (rows) => rows > 0));
  const held = (type: Tetromino) => {
    if (!p.at.has(type)) return `The ${type} ${SPARE} and fills the hold`;
    const last = waits(type).at(-1);
    return last ? `The ${type} waits in hold for the ${last}` : `The ${type} is stuck in hold, as the ${cover(type)} covers its place`;
  };
  const coming = (type: Tetromino) => {
    if (!p.at.has(type)) return `the ${type}, which ${SPARE}, needs the hold too`;
    const later = waits(type).filter((other) => other !== hold);
    const below = later.find((other) => touches(type, other, (rows) => rows === 1));
    return below ? `the ${type} comes before the ${below} it has to lie on`
      : later.length ? `the ${type} comes before the ${later.at(-1)}, which has to go down first`
      : `the ${type} comes after the ${cover(type)}, which covers its place`;
  };
  return { rows: p.rows, source: p.source, text: `${held(hold!)}${next ? `, and ${coming(next)}` : ""}.` };
}
