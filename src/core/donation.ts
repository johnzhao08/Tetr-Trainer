import { cells, HEIGHT, WIDTH } from "./board";
import type { Board, Piece } from "./board";

/**
 * What a player lays over the open column: an S or Z lying flat (STMB Cave and
 * the like), an S or Z standing (Kaidan, SZ prop), a J or L (Parapet), or one
 * of the others.
 */
export type CoverType = "flat" | "upright" | "jl" | "other";

export type Donation = {
  /** The column that was covered and is open again, the deepest one if several are. */
  column: number;
  /** How many empty cells lay under the cover. */
  depth: number;
  /** Which of the pieces went over the column first. */
  cover: number;
  type: CoverType;
};

/** Fewer empty cells under a cover are an overhang, not a column. */
export const MIN_DEPTH = 2;

export function coverType({ type, rotation }: Piece): CoverType {
  if (type === "J" || type === "L") return "jl";
  if (type !== "S" && type !== "Z") return "other";
  return rotation % 2 ? "upright" : "flat";
}

/** On the board since the start; pieces placed later are known by their index. */
const OLD = -1;
type Marks = (number | null)[][];

/**
 * A donation: these pieces, in the order they were placed, cover an open column
 * and the last one, a T, clears the whole cover, so the column is open again.
 * Null when they do not. Whether the T spun is for the caller to know.
 */
export function donationOf(board: Board, pieces: readonly Piece[]): Donation | null {
  const last = pieces.length - 1;
  if (pieces[last]?.type !== "T") return null;
  let marks: Marks = board.map((row) => row.map((cell) => (cell === null ? null : OLD)));
  const isFull = (row: Marks[number]) => row.every((mark) => mark !== null);
  pieces.forEach((piece, i) => {
    marks = marks.filter((row) => !isFull(row));
    while (marks.length < HEIGHT) marks.push(Array(WIDTH).fill(null));
    for (const [x, y] of cells(piece)) marks[y][x] = i;
  });
  const cleared = marks.map(isFull);

  let found: Donation | null = null;
  for (let x = 0; x < WIDTH; x++) {
    // From the top down: a cell opens again when all that lies above it is cleared.
    let cover = last;
    let depth = 0;
    for (let y = HEIGHT - 1; y >= 0; y--) {
      const mark = marks[y][x];
      if (mark === null) {
        if (cover < last) depth++;
      } else if (cleared[y] && mark !== OLD) cover = Math.min(cover, mark);
      else break;
    }
    if (depth >= Math.max(MIN_DEPTH, (found?.depth ?? 0) + 1))
      found = { column: x, depth, cover, type: coverType(pieces[cover]) };
  }
  return found;
}
