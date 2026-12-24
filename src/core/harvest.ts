// The store of puzzles from the player's own mistakes.
import type { Spin } from "./attack";
import { TYPES, WIDTH } from "./board";
import type { Board, Piece, Rotation, Tetromino } from "./board";
import { analyzeBoard } from "./coach";
import { toFast } from "./fastBoard";
import { fastMoves, footprint } from "./fastMoves";
import type { CoachView, Goal, PuzzleDef, PuzzleStatus } from "./puzzle";
import { boardFromRows, validatePosition } from "./position";
import type { Position } from "./position";
import { isLearned, withSchedules } from "./puzzleSchedule";
import type { PuzzleReview } from "./puzzleSchedule";
import { parseSchedule } from "./training";

export const MAX_HARVEST = 50;
/** At most this many puzzles are asked in one set. */
export const SET_SIZE = 10;
export const PUZZLES_KEY = "tetr-trainer.puzzles.v1";

/** Plain-language explanation of the harvest rules, for the home section. */
export const HARVEST_EXPLAIN =
  "After a drill, the moments in the coach's summary are saved here on their own, at most 5 per run. Each asks for the coach's move, or one just as good. A puzzle you solve without the hint comes back later each time, and one you miss comes back soon.";

export function rowsOf(board: Board): string[] {
  let top = -1;
  board.forEach((row, y) => {
    if (row.some(Boolean)) top = y;
  });
  const rows: string[] = [];
  for (let y = top; y >= 0; y--)
    rows.push(
      board[y].map((c) => (c === null ? "." : TYPES.includes(c as Tetromino) ? c : "X")).join(""),
    );
  return rows;
}

// Same surface, piece and hold read as the same lesson.
function signature(def: PuzzleDef): string {
  // The coach's answer can depend on all of the position.
  if (def.goal.kind === "place") return JSON.stringify([def.position, def.goal.any]);
  const { heights } = analyzeBoard(boardFromRows(def.position.rows));
  const { queue, hold } = def.position;
  return `${heights.join(",")}|${queue[0]}|${hold ?? ""}|${def.themes[0]}`;
}

/** Mistakes that are saved on their own have this in front of their id. */
export const AUTO_ID = "h-";

/** A moment the player chose to keep from the coach's summary. */
export const isSaved = ({ id, goal }: PuzzleDef) => goal.kind === "place" && !id.startsWith(AUTO_ID);

/** The higher, the sooner it makes room; equals go by age. */
function roomOrder(def: PuzzleDef): number {
  if (!isSaved(def)) return isLearned(def) ? 1 : 0;
  return def.review?.box ?? (def.solved ? 1 : 0);
}

/** Those that do not fit: learned ones first, then the oldest. */
const overflow = (puzzles: readonly PuzzleDef[], max: number) =>
  [...puzzles].sort((a, b) => roomOrder(a) - roomOrder(b)).slice(max);

/** A puzzle that is added again goes on where it was; a learned one starts over. */
function goOn(def: PuzzleDef, old?: PuzzleDef): PuzzleDef {
  if (!old || old === def || isLearned(old)) return def;
  const { solved, review } = old;
  return { ...(solved && { solved }), ...(review && { review }), ...def };
}

/**
 * Newest first. A fresh one replaces those that have its id or look like it,
 * but one the player saved is not replaced by one saved on its own. Two that
 * are stored already both stay, since each has a schedule: older mistakes can
 * turn out alike once they have an answer. At most `max` of the mistakes that
 * runs add, and as many of the moments the player saved. Learned ones make room
 * first, and of the saved moments then the solved ones.
 */
export function mergePuzzles(
  fresh: readonly PuzzleDef[],
  existing: readonly PuzzleDef[],
  max = MAX_HARVEST,
): PuzzleDef[] {
  const ids = new Set<string>();
  const looks = new Set<string>();
  // Two older mistakes can look alike and still differ below the surface; the coach's moments cannot.
  const key = (def: PuzzleDef) => (def.goal.kind === "place" ? signature(def) : def.id);
  // Of several alike the last one counts: one the player saved, or else the newest.
  const byRank = [...existing].reverse().sort((a, b) => Number(isSaved(a)) - Number(isSaved(b)));
  const known = new Map(byRank.map((p) => [key(p), p]));
  const out: PuzzleDef[] = [];
  for (const def of fresh) {
    const look = signature(def);
    if (ids.has(def.id) || looks.has(look)) continue;
    const old = known.get(key(def));
    if (old && isSaved(old) && !isSaved(def)) continue;
    ids.add(def.id);
    looks.add(look);
    out.push(goOn(def, old));
  }
  for (const def of existing) {
    if (ids.has(def.id) || looks.has(signature(def))) continue;
    ids.add(def.id);
    out.push(def);
  }
  const over = [
    ...overflow(out.filter((def) => !isSaved(def)), max),
    ...overflow(out.filter(isSaved), max),
  ];
  return out.filter((def) => !over.includes(def));
}

/** "none": the coach has nothing to say about it; "failed": storage refused. */
export type MomentResult = "saved" | "none" | "failed";

export function themeCounts(
  puzzles: readonly PuzzleDef[],
): { theme: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of puzzles) counts.set(p.themes[0], (counts.get(p.themes[0]) ?? 0) + 1);
  return [...counts]
    .map(([theme, count]) => ({ theme, count }))
    .sort((a, b) => b.count - a.count || a.theme.localeCompare(b.theme));
}

// Storage -------------------------------------------------------------

const isStr = (v: unknown): v is string => typeof v === "string" && v !== "";

function parsePiece(value: unknown): Piece | null {
  const { type, x, y, rotation } = (value ?? {}) as Record<string, number> & { type?: Tetromino };
  if (!TYPES.includes(type as Tetromino) || ![x, y, rotation].every(Number.isInteger)) return null;
  if (rotation < 0 || rotation > 3 || x < -3 || x > WIDTH + 2) return null;
  return { type: type as Tetromino, x, y, rotation: rotation as Rotation };
}

/** Only the outside is checked here: the puzzle still works when the rest fails. */
function parseCoach(value: unknown): CoachView | null {
  const { view, msPerPiece, best, own } = (value ?? {}) as Partial<CoachView>;
  const known = Number.isFinite(best) && (own === null || Number.isFinite(own));
  const usable = view && typeof view === "object" && known && Number.isFinite(msPerPiece) && msPerPiece! > 0;
  return usable ? { view, msPerPiece: msPerPiece!, best: best!, own: own! } : null;
}

function parseGoal(value: unknown): Goal | null {
  const { kind, any, coach } = (value ?? {}) as { kind?: unknown; any?: unknown; coach?: unknown };
  // Older saves graded on the original flags; they now use the band goal.
  if (kind === "band" || kind === "noFlag") return { kind: "band", atLeast: "good" };
  if (kind !== "place" || !Array.isArray(any) || !any.length) return null;
  const spots = any.map((v) => {
    const { piece, spin } = (v ?? {}) as { piece?: unknown; spin?: unknown };
    const landing = parsePiece(piece);
    const known = spin === null || spin === "mini" || spin === "full";
    return landing && known ? { piece: landing, spin: spin as Spin } : null;
  });
  const seen = parseCoach(coach);
  return spots.includes(null)
    ? null
    : { kind, any: spots.filter((spot) => spot !== null), ...(seen && { coach: seen }) };
}

/** Whether every accepted landing can be played, so that the puzzle works. */
function playable({ rows, queue, hold }: Position, goal: Goal) {
  if (goal.kind !== "place") return true;
  const board = toFast(boardFromRows(rows));
  const types = [queue[0], hold ?? queue[1]];
  return goal.any.every(({ piece, spin }) =>
    types.includes(piece.type) &&
    fastMoves(board, piece.type).some(
      (move) => move.spin === spin && footprint(move.piece) === footprint(piece),
    ),
  );
}

/** Null for a damaged one, which must not take the others with it. */
function parsePuzzle(value: unknown): PuzzleDef | null {
  try {
    return puzzleFrom(value);
  } catch {
    return null;
  }
}

function puzzleFrom(value: unknown): PuzzleDef | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  const pos = p.position as Record<string, unknown> | undefined;
  const goal = parseGoal(p.goal);
  const schedule = parseSchedule(p.review);
  // A miss always goes back to the first box.
  const review = schedule?.lastResult === "fail" && schedule.box > 0 ? null : schedule;
  if (![p.id, p.title, p.prompt, p.explanation].every(isStr)) return null;
  if (!Array.isArray(p.themes) || p.themes.length === 0 || !p.themes.every(isStr))
    return null;
  if (!pos || !Array.isArray(pos.rows) || !Array.isArray(pos.queue)) return null;
  if (!pos.rows.every((r) => typeof r === "string")) return null;
  const hold = pos.hold === null || pos.hold === undefined ? null : pos.hold;
  const position: Position = {
    rows: pos.rows as string[],
    queue: pos.queue as Tetromino[],
    hold: hold as Tetromino | null,
    ...(Number.isInteger(pos.b2b) && { b2b: pos.b2b as number }),
    ...(Number.isInteger(pos.combo) && { combo: pos.combo as number }),
    ...(Array.isArray(pos.incoming) && { incoming: pos.incoming as Position["incoming"] }),
    ...(pos.opener === true && { opener: true }),
    ...(typeof pos.multiplier === "number" && { multiplier: pos.multiplier }),
  };
  if (!goal || validatePosition(position).length || !playable(position, goal)) return null;
  if (p.pieceLimit !== 1 || p.source !== "session") return null;
  const guide: Piece[] = [];
  for (const g of Array.isArray(p.guide) ? p.guide : []) {
    const piece = parsePiece(g);
    if (!piece) return null;
    guide.push(piece);
  }
  return {
    id: p.id as string,
    title: p.title as string,
    themes: p.themes as string[],
    prompt: p.prompt as string,
    ...(isStr(p.hint) && { hint: p.hint }),
    explanation: p.explanation as string,
    position,
    goal,
    pieceLimit: 1,
    ...(p.noMirror === true && { noMirror: true }),
    ...(p.dig === true && { dig: true as const }),
    ...(p.allowHold === false && { allowHold: false }),
    ...(p.solved === true && { solved: true as const }),
    ...(review && { review }),
    guide,
    source: "session",
  };
}

export type PuzzleStore = { puzzles: PuzzleDef[]; processed: string[] };
type Stored = PuzzleStore;

export const emptyPuzzleStore = (): PuzzleStore => ({ puzzles: [], processed: [] });

/** True when the store holds anything, even only processed session ids. */
export const hasPuzzleData = (s: PuzzleStore) => s.puzzles.length > 0 || s.processed.length > 0;

/** The stored shape, validated; null when it is not a version 1 store. */
export function parsePuzzleStore(value: unknown): PuzzleStore | null {
  const data = value as { version?: unknown; puzzles?: unknown; processed?: unknown } | null;
  if (!data || typeof data !== "object" || data.version !== 1 || !Array.isArray(data.puzzles))
    return null;
  return {
    puzzles: mergePuzzles([], data.puzzles.flatMap((v) => parsePuzzle(v) ?? [])),
    processed: Array.isArray(data.processed) ? data.processed.filter(isStr) : [],
  };
}

export const serializePuzzleStore = (data: PuzzleStore) => ({
  version: 1,
  puzzles: data.puzzles,
  processed: data.processed.slice(-MAX_PROCESSED),
});

function readStored(storage: Pick<Storage, "getItem">): Stored {
  try {
    const raw = storage.getItem(PUZZLES_KEY);
    if (raw === null) return emptyPuzzleStore();
    return parsePuzzleStore(JSON.parse(raw)) ?? emptyPuzzleStore();
  } catch {
    return emptyPuzzleStore();
  }
}

export const loadPuzzleStore = readStored;

export function loadPuzzles(storage: Pick<Storage, "getItem">): PuzzleDef[] {
  return readStored(storage).puzzles;
}

/** Runs whose mistakes were dealt with; only versions of the app before this coach read it. */
export const MAX_PROCESSED = 500;

export function writeStored(storage: Pick<Storage, "setItem">, data: Stored): boolean {
  try {
    storage.setItem(PUZZLES_KEY, JSON.stringify(serializePuzzleStore(data)));
    return true;
  } catch {
    return false;
  }
}

/**
 * Merge new puzzles into storage, newest first, and mark runs as `processed`.
 * False when the write failed.
 */
export function addPuzzles(
  storage: Pick<Storage, "getItem" | "setItem">,
  fresh: readonly PuzzleDef[],
  processed: readonly string[] = [],
): boolean {
  const stored = readStored(storage);
  return writeStored(storage, {
    puzzles: mergePuzzles(fresh, stored.puzzles),
    processed: [...new Set([...stored.processed, ...processed])],
  });
}

/** The stored puzzles, each with a saved date to come back. */
export function yourPuzzles(storage: Pick<Storage, "getItem" | "setItem">, now: number): PuzzleDef[] {
  const found = loadPuzzles(storage);
  const puzzles = withSchedules(found, now);
  if (puzzles.some((p, i) => p !== found[i]))
    writeStored(storage, { ...readStored(storage), puzzles });
  return puzzles;
}

/** Replaces a saved puzzle, but not its schedule. False when nothing was saved. */
export function keepAnswer(storage: Pick<Storage, "getItem" | "setItem">, def: PuzzleDef): boolean {
  const stored = readStored(storage);
  if (!stored.puzzles.some((p) => p.id === def.id)) return false;
  const puzzles = stored.puzzles.map((p) =>
    p.id === def.id ? { ...def, ...(p.solved && { solved: p.solved }), ...(p.review && { review: p.review }) } : p,
  );
  return writeStored(storage, { ...stored, puzzles });
}

/**
 * Keeps an answer to a puzzle from your own games: that it was solved, for
 * good, and its new schedule, which a later try in the same sitting does not
 * have. False when nothing was saved.
 */
export function keepResult(
  storage: Pick<Storage, "getItem" | "setItem">,
  { id }: PuzzleDef,
  status: PuzzleStatus,
  review?: PuzzleReview,
): boolean {
  const solved = status === "solved";
  if (!solved && !review) return false;
  const stored = readStored(storage);
  if (!stored.puzzles.some((p) => p.id === id)) return false;
  const puzzles = stored.puzzles.map((p) =>
    p.id === id ? { ...p, ...(solved && { solved }), ...(review && { review }) } : p,
  );
  return writeStored(storage, { ...stored, puzzles });
}
