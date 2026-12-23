import { cells, TYPES } from "./board";
import type { Piece, Tetromino } from "./board";
import data from "./matchPuzzles.json";
import { proMoves, sourceText } from "./matchStarts";
import type { ProMove } from "./matchStarts";
import type { Goal, PuzzleDef } from "./puzzle";

export type MatchKind = "tsd" | "tst" | "allSpin" | "allClear";
export type MatchPuzzle = PuzzleDef & {
  kind: MatchKind;
  /** The fewest pieces that reach the goal. */
  pieces: number;
  /** What the pro played, in order. */
  moves: ProMove[];
};
type Raw = (typeof data)[number] & { lines?: number; piece?: string };

const CLEARS = ["", "single", "double", "triple", "quad"];

/** Columns 1 to 10 that a placement covers. */
function columns(pose: Piece): string {
  const xs = cells(pose).map(([x]) => x + 1);
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  return lo === hi ? `column ${lo}` : `columns ${lo} to ${hi}`;
}

// FNV-1a over everything that makes the position, so ids survive reordering.
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

function target(raw: Raw): { name: string; goal: Goal } {
  const lines = raw.lines ?? 0;
  if (raw.kind === "allClear") return { name: "all clear", goal: { kind: "allClear" } };
  if (raw.kind === "allSpin")
    return {
      name: `${raw.piece}-spin ${CLEARS[lines]}`,
      goal: { kind: "spinClear", piece: raw.piece as Tetromino, lines },
    };
  return { name: `T-spin ${CLEARS[lines]}`, goal: { kind: "tspin", lines } };
}

function toPuzzle(raw: Raw): MatchPuzzle {
  const moves = proMoves(raw);
  const { name, goal } = target(raw);
  const { pieces } = raw;
  // "an S", "an L", "an all clear"; T-spin and the rest take "a".
  const a = `${/^(all|[SLI]-)/.test(name) ? "an" : "a"} ${name}`;
  const [start] = moves;
  const steps = moves.map((m) => `${m.piece.type} in ${columns(m.piece)}`).join(", then ");
  const content = [raw.kind, raw.rows, raw.queue, raw.hold, raw.b2b, raw.combo, raw.piece, raw.lines];
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  return {
    id: `match-${hash(content.join("|"))}`,
    kind: raw.kind as MatchKind,
    pieces,
    moves,
    title: `${title} ${pieces === 1 ? "now" : `in ${pieces} pieces`}`,
    themes: [],
    prompt: `Make ${a} with ${pieces} piece${pieces === 1 ? "" : "s"}.`,
    hint: start.held
      ? `Hold first, then start with the ${start.piece.type}.`
      : `Start with the ${start.piece.type}. Do not hold it.`,
    explanation: `The pro played ${steps} for ${a}.${raw.ways === 1 ? " Only one first move works." : ""}`,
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
  };
}

export const MATCH_PUZZLES: readonly MatchPuzzle[] = (data as Raw[]).map(toPuzzle);
