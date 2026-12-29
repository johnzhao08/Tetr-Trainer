import { cells, TYPES } from "./board";
import type { Piece, Tetromino } from "./board";
import { donationOf } from "./donation";
import type { CoverType } from "./donation";
import { hash } from "./hash";
import data from "./matchPuzzles.json";
import { proMoves, sourceText } from "./matchStarts";
import type { ProMove } from "./matchStarts";
import { boardFromRows } from "./position";
import type { Goal, PuzzleDef } from "./puzzle";

export type MatchKind = "tsd" | "tst" | "allSpin" | "allClear" | "donation" | "single" | "mini" | "kick" | "twoDoubles";
export type MatchPuzzle = PuzzleDef & {
  kind: MatchKind;
  /** The fewest pieces that reach the goal. */
  pieces: number;
  /** What the pro played, in order. */
  moves: ProMove[];
  /** In a donation, what covers the column. */
  cover?: CoverType;
};
type Raw = (typeof data)[number] & {
  lines?: number;
  piece?: string;
  /** In a kick, how the piece gets in and what the last turn does (keysIn.ts); a test works them out again. */
  keys?: string;
  shift?: string;
};

const CLEARS = ["", "single", "double", "triple", "quad"];

/** Columns 1 to 10 that a placement covers. */
export function columns(pose: Piece): string {
  const xs = cells(pose).map(([x]) => x + 1);
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  return lo === hi ? `column ${lo}` : `columns ${lo} to ${hi}`;
}

function target(raw: Raw, moves: ProMove[]): { name: string; goal: Goal } {
  const lines = raw.lines ?? 0;
  if (raw.kind === "allClear") return { name: "all clear", goal: { kind: "allClear" } };
  if (raw.kind === "kick")
    return {
      name: raw.piece === "T" && moves[0].spin === "mini" ? "T-spin mini" : `${raw.piece}-spin ${CLEARS[lines]}`,
      goal: { kind: "place", any: moves },
    };
  if (raw.kind === "allSpin")
    return {
      name: `${raw.piece}-spin ${CLEARS[lines]}`,
      goal: { kind: "spinClear", piece: raw.piece as Tetromino, lines },
    };
  if (raw.kind === "mini")
    return { name: "T-spin mini", goal: { kind: "spinClear", piece: "T", lines, mini: true } };
  if (raw.kind === "twoDoubles") {
    const double: Goal = { kind: "tspin", lines };
    return { name: "two T-spin doubles", goal: { kind: "chain", steps: [double, double] } };
  }
  const kind = raw.kind === "donation" ? "donation" : "tspin";
  return { name: `T-spin ${CLEARS[lines]}`, goal: { kind, lines } };
}

/** Where the name of the clear alone would not say what counts. */
const ASK: Record<string, ((count: string) => string) | undefined> = {
  single: (count) => `Make a full T-spin single with ${count}.`,
  mini: (count) => `Clear a line with a T-spin mini, with ${count}.`,
};

type Words = Pick<MatchPuzzle, "title" | "prompt" | "explanation" | "cover">;

function wording(raw: Raw, moves: ProMove[], name: string): Words {
  const steps = moves.map((m) => `${m.piece.type} in ${columns(m.piece)}`).join(", then ");
  // "an S", "an L", "an all clear"; T-spin and the rest take "a", and two of them nothing.
  const a = raw.kind === "twoDoubles" ? name : `${/^(all|[SLI]-)/.test(name) ? "an" : "a"} ${name}`;
  const played = `The pro played ${steps} for ${a}.`;
  if (raw.kind === "kick")
    return {
      title: `Get the ${raw.piece} in`,
      prompt: `Put the ${raw.piece} in the outline. A roof is in the way, so it has to turn in at the end.`,
      explanation: `${raw.keys![0].toUpperCase()}${raw.keys!.slice(1)}. ${raw.shift} That is ${a}.`,
    };
  const only = raw.ways === 1 ? " Only one first move works." : "";
  const count = `${raw.pieces} piece${raw.pieces === 1 ? "" : "s"}`;
  if (raw.kind !== "donation")
    return {
      title: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${raw.pieces === 1 ? "now" : `in ${count}`}`,
      prompt: ASK[raw.kind]?.(count) ?? `Make ${a} with ${count}.`,
      explanation: played + only,
    };
  const { column, cover, type } = donationOf(boardFromRows(raw.rows.split("/")), moves.map((m) => m.piece))!;
  const why = `The ${moves[cover].piece.type} covers column ${column + 1}, and the T-spin clears all of the cover, so the column is open again.`;
  return {
    title: `Donation in ${count}`,
    prompt: `Cover the open column with your own piece, then open it again with ${a}. You have ${count}.`,
    explanation: `${played} ${why}${only}`,
    cover: type,
  };
}

function toPuzzle(raw: Raw): MatchPuzzle {
  const moves = proMoves(raw);
  const { name, goal } = target(raw, moves);
  const kick = raw.kind === "kick";
  const { pieces } = raw;
  const [start] = moves;
  const content = [raw.kind, raw.rows, raw.queue, raw.hold, raw.b2b, raw.combo, raw.piece, raw.lines];
  return {
    // Of everything that makes the position, so ids survive reordering.
    id: `match-${hash(content.join("|"))}`,
    kind: raw.kind as MatchKind,
    pieces,
    moves,
    ...wording(raw, moves, name),
    themes: [],
    hint: kick ? `Keys: ${raw.keys}.` : start.held
      ? `Hold first, then start with the ${start.piece.type}.`
      : `Start with the ${start.piece.type}. Do not hold it.`,
    credit: sourceText(raw),
    position: {
      rows: raw.rows.split("/"),
      queue: [...raw.queue].filter((t): t is Tetromino => (TYPES as readonly string[]).includes(t)),
      hold: (raw.hold || null) as Tetromino | null,
      b2b: raw.b2b,
      combo: raw.combo,
    },
    goal,
    pieceLimit: pieces,
    guide: [start.piece],
    // Where it goes is given here. The question is how to get there.
    ...(kick && { outline: true as const, allowHold: false }),
  };
}

export const MATCH_PUZZLES: readonly MatchPuzzle[] = (data as Raw[]).map(toPuzzle);
