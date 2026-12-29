// How a player gets a piece under a roof: turn it, move it, drop it, turn it again.

import { cells, move, project, rotate, spawn } from "./board";
import type { Board, Piece, Point } from "./board";
import type { Action } from "./settings";

type Turn = "cw" | "ccw" | "flip";
export type KeysIn = {
  /** Everything but the hard drop at the end, for a soft drop that falls to the floor at once. */
  keys: Action[];
  /** The piece right before its last turn. */
  before: Piece;
  /** How far the last turn moves the middle of the piece. */
  shift: Point;
};

const AMOUNT = { cw: 1, ccw: -1, flip: 2 } as const;
const TURNS: readonly Turn[] = ["cw", "ccw", "flip"];
const FIRST: readonly (Turn | null)[] = [null, ...TURNS];
/** After the drop: one turn, or else two, with or without another drop between them. */
const AFTER: readonly (Turn | "softDrop")[][] = [
  ...TURNS.map((a) => [a]),
  ...TURNS.flatMap((a) => TURNS.flatMap((b) => [[a, b], [a, "softDrop" as const, b]])),
];
/** Under an overhang the piece has to slide first. */
const SLIDES = [0, -1, 1, -2, 2];
const where = (piece: Piece) => cells(piece).map((c) => c.join()).sort().join(" ");

const steps = (n: number) => Array<Action>(Math.abs(n)).fill(n < 0 ? "left" : "right");
// A 180 costs a little more: not everybody has a key for it.
const price = (key: Turn | "softDrop" | null) => (key === "flip" ? 1.5 : key === "softDrop" ? 0.5 : key ? 1 : 0);

/** `piece` moved `n` columns, or null when something is in the way. */
function slid(board: Board, piece: Piece, n: number): Piece | null {
  let at = piece;
  for (let i = 0; i < Math.abs(n); i++) at = move(board, at, Math.sign(n), 0);
  return at.x === piece.x + n ? at : null;
}

/**
 * The easiest way of this form (turn, move, drop, slide, one or two turns) that ends with a turn onto
 * `target`; null when none does. Easiest is the lowest `cost`: turns count most, columns hardly at all.
 */
export function keysIn(board: Board, target: Piece): KeysIn | null {
  const want = where(target);
  let best: { found: KeysIn; cost: number } | null = null;
  for (const first of FIRST) {
    const start = first ? rotate(board, spawn(target.type), AMOUNT[first]) : spawn(target.type);
    for (let side = -7; side <= 7; side++) {
      const above = slid(board, start, side);
      if (!above) continue;
      const floor = project(board, above);
      for (const slide of SLIDES) {
        const low = slid(board, floor, slide);
        if (!low) continue;
        for (const after of AFTER) {
          // Turning before the drop is easier than after it.
          const cost = price(first) + after.reduce((n, key) => n + price(key) + 0.1, 0) + Math.abs(slide) * 0.8 + Math.abs(side) / 100;
          if (best && cost >= best.cost) continue;
          const before = after.slice(0, -1).reduce((p, key) => (key === "softDrop" ? project(board, p) : rotate(board, p, AMOUNT[key])), low);
          const end = rotate(board, before, AMOUNT[after[after.length - 1] as Turn]);
          if (end.rotation === before.rotation || where(end) !== want) continue;
          const keys: Action[] = [...(first ? [first] : []), ...steps(side), "softDrop", ...steps(slide), ...after];
          best = { found: { keys, before, shift: [end.x - before.x, end.y - before.y] }, cost };
        }
      }
    }
  }
  return best && best.found;
}

const WORDS: Partial<Record<Action, string>> = { cw: "turn right", ccw: "turn left", flip: "turn 180" };
const COUNT = ["", "one", "two", "three"];
/** The keys in words. Which column to drop it in is for the player to see. */
export function keysText(keys: readonly Action[]): string {
  const drop = keys.indexOf("softDrop");
  const after = keys.slice(drop + 1);
  const slides = after.filter((key) => key === "left" || key === "right");
  return [
    WORDS[keys[0]],
    "drop to the floor",
    slides.length && `move ${COUNT[slides.length]} ${slides[0]}`,
    ...after.map((key) => (key === "softDrop" ? "drop again" : WORDS[key])),
  ].filter(Boolean).join(", ");
}

export function shiftText([dx, dy]: Point): string {
  const side = dx && `${COUNT[Math.abs(dx)]} ${dx < 0 ? "left" : "right"}`;
  const up = dy && `${COUNT[Math.abs(dy)]} ${dy < 0 ? "down" : "up"}`;
  const text = [side, up].filter(Boolean).join(" and ");
  return text ? `The turn moves it ${text}.` : "There is room, so it turns on the spot.";
}
