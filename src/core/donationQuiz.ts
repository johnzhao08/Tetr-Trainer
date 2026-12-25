// "Good or bad?": real moments in which a player covered an open column, and
// what became of it. All 80 boards are from TETRA LEAGUE matches of November and
// December 2026, told by rank and month.
//
// Good: a full T-spin opened the column within five pieces, all of them in sight
// when the cover went down, and the coach finds no move that is much better.
// Bad: the coach has a clearly better move, no T-spin at all can open the column
// with the next four pieces (every way to place them was tried), and in the match
// a plain clear had to dig it out or it was still shut after 21 pieces.

import { cells, lock, TYPES } from "./board";
import type { Tetromino } from "./board";
import { plural } from "./coachSummary";
import data from "./donationCases.json";
import { boardRows } from "./drillView";
import { hash } from "./hash";
import { columns } from "./matchPuzzles";
import { proMoves, sourceText } from "./matchStarts";
import type { ProMove } from "./matchStarts";
import { boardFromRows } from "./position";
import type { Position } from "./position";
import { SPIN_PREFIX } from "./progress";
import type { SessionRecord } from "./progress";

export type CoverCase = {
  id: string;
  good: boolean;
  position: Position;
  credit: string;
  /** The column that is covered, from 0. */
  column: number;
  /** The cover, and in a good case what followed, up to the T. */
  moves: ProMove[];
  /** Good: how many pieces after the T a quad came, or 0. */
  quad: number;
  /** Bad: what the coach would play. */
  better?: ProMove;
  /** Bad: how many pieces after the cover a plain clear dug it out, or 0. */
  opened: number;
  /** Bad: that clear ended a Back-to-Back chain. */
  lost: boolean;
};
type Raw = Omit<(typeof data)[number], "better"> & { better?: string; quad?: number; opened?: number; lost?: boolean };

const toCase = (raw: Raw): CoverCase => ({
  id: `match-${hash(["cover", raw.rows, raw.queue, raw.hold, raw.b2b, raw.combo, raw.moves].join("|"))}`,
  good: raw.good,
  position: {
    rows: raw.rows.split("/"),
    queue: [...raw.queue].filter((t): t is Tetromino => (TYPES as readonly string[]).includes(t)),
    hold: (raw.hold || null) as Tetromino | null,
    b2b: raw.b2b,
    combo: raw.combo,
  },
  credit: sourceText(raw),
  column: raw.column,
  moves: proMoves(raw),
  quad: raw.quad ?? 0,
  ...(raw.better && { better: proMoves({ moves: raw.better })[0] }),
  opened: raw.opened ?? 0,
  lost: raw.lost ?? false,
});

export const COVER_CASES: readonly CoverCase[] = (data as Raw[]).map(toCase);

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six"];
const SPINS = ["", "single", "double", "triple"];

/** How many pieces after the cover the T comes: 0 when it waits in hold, null when it is not in sight. */
function piecesToT({ position: { queue, hold }, moves: [{ held }] }: CoverCase): number | null {
  // Holding with an empty hold takes two pieces from the queue.
  const kept = held ? queue[0] : hold;
  const next = queue.slice(held && !hold ? 2 : 1);
  if (kept === "T") return 0;
  return next.includes("T") ? next.indexOf("T") + 1 : null;
}

function whyBad(c: CoverCase): string {
  const [{ piece }] = c.moves;
  const away = piecesToT(c);
  if (piece.type === "T") return "It uses up the T, and a T-spin is what has to open the column.";
  if (away === null) return "There is no T in hold or among the next five pieces, so no T-spin can open the column soon.";
  if (away > 4) return `The T is still ${NUMBERS[away]} pieces away. Until then no T-spin can open the column.`;
  const rows = cells(piece).filter(([x]) => x === c.column).map(([, y]) => y);
  if (rows.length > 2)
    return `The cover is ${NUMBERS[rows.length]} rows high over the column, and a T-spin double clears only two.`;
  const { board } = lock(boardFromRows(c.position.rows), piece);
  const empty = rows.reduce((sum, y) => sum + board[y].filter((cell) => cell === null).length, 0);
  const [the, them] = rows.length > 1 ? ["The two rows of the cover still have", "them"] : ["The row of the cover still has", "it"];
  return `${the} ${plural(empty, "empty cell")}, and no way to place the next four pieces clears ${them} with a T-spin.`;
}

/** Why it was good or bad, one sentence or two each. */
export function reasons(c: CoverCase): string[] {
  const [{ piece }] = c.moves;
  if (!c.good) {
    const chain = c.lost ? " and ended the Back-to-Back chain" : "";
    return [
      whyBad(c),
      c.opened
        ? `In the match a plain clear dug it out after ${plural(c.opened, "piece")}${chain}.`
        : "In the match the column was still shut after 21 pieces.",
      `Better: the ${c.better!.piece.type} in ${columns(c.better!.piece)}.`,
    ];
  }
  const board = c.moves.slice(0, -1).reduce((b, m) => lock(b, m.piece).board, boardFromRows(c.position.rows));
  const { cleared } = lock(board, c.moves.at(-1)!.piece);
  const away = piecesToT(c);
  const where = away === 0 ? "was in hold" : away === 1 ? "came next" : `was ${NUMBERS[away!]} pieces away`;
  return [
    `The ${piece.type} covers column ${c.column + 1}, and the T-spin ${SPINS[cleared]} clears all of the cover.`,
    `The T ${where}, and the column was open again after ${plural(c.moves.length - 1, "piece")}.`,
    ...(c.quad ? [`A quad came ${plural(c.quad, "piece")} later.`] : []),
  ];
}

/** What to look at after the answer: the T going in and the column open again, or the better move. */
export function figures(c: CoverCase): { rows: string[]; caption: string }[] {
  const start = boardFromRows(c.position.rows);
  if (!c.good) return [{ rows: boardRows(start, c.better!.piece), caption: "The better move, outlined" }];
  const t = c.moves.at(-1)!.piece;
  const slot = c.moves.slice(0, -1).reduce((b, m) => lock(b, m.piece).board, start);
  return [
    { rows: boardRows(slot, t), caption: "The T goes in" },
    { rows: boardRows(lock(slot, t).board), caption: "The column is open again" },
  ];
}

/** Results are saved as those of a tier of Spin vision, so `tierStatus` reads them. */
export const JUDGE_ID = "donate-judge";

export const judgeRecord = (right: boolean, id: string, endedAt: number, timeMs: number): SessionRecord => ({
  id,
  drillId: SPIN_PREFIX + JUDGE_ID,
  endedAt,
  durationMs: timeMs,
  completed: true,
  metrics: { score: Number(right), accuracy: Number(right), timeMs },
});
