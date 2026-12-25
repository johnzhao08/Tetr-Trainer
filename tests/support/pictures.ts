import { cells, SHAPES } from "../../src/core/board";
import type { Piece, Rotation, Tetromino } from "../../src/core/board";

const text = (points: readonly (readonly number[])[]) => points.map((p) => p.join()).sort().join(" ");

/** The piece whose cells carry `letter` in a picture, top row first; "*" is a T. */
export function pieceIn(rows: readonly string[], letter: string): Piece {
  const type = (letter === "*" ? "T" : letter) as Tetromino;
  const want = text(rows.flatMap((row, i) =>
    [...row].flatMap((c, x) => (c === letter ? [[x, rows.length - 1 - i]] : []))));
  for (let rotation = 0; rotation < SHAPES[type].length; rotation++)
    for (let x = -1; x <= 10; x++)
      for (let y = -1; y <= rows.length; y++) {
        const piece = { type, x, y, rotation: rotation as Rotation };
        if (text(cells(piece)) === want) return piece;
      }
  throw new Error(`No ${type} in this picture`);
}
