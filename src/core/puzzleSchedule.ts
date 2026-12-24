// When a puzzle from the player's own games is asked again. Pure: the steps
// and boxes are those of review.ts, and callers pass `now`.
import type { PuzzleDef, PuzzleStatus } from "./puzzle";
import { addItem, BOX_INTERVALS_MS, dueItems, emptyReview, MAX_BOX, nextDueAt, scheduleResult } from "./review";
import type { ReviewItem } from "./review";

/** What is saved with the puzzle, which already has the id. */
export type PuzzleReview = Omit<ReviewItem, "id" | "kind">;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const reviewOf = ({ box, dueAt, lastResult, lapses }: ReviewItem): PuzzleReview => ({ box, dueAt, lastResult, lapses });
const newItem = (id: string, now: number) => addItem(emptyReview(), id, "puzzle", now).items[0];

/** Solved so many times in a row that it is not asked again. */
export const isLearned = ({ review }: PuzzleDef) => !!review && review.box >= MAX_BOX;

/** The puzzle's schedule after an answer at `now`. */
export function answered(def: PuzzleDef, solved: boolean, now: number): PuzzleReview {
  return reviewOf(scheduleResult({ ...newItem(def.id, now), ...def.review }, solved, now));
}

/** One sitting with a puzzle: only the first answer moves its date, and a hint makes it a miss. */
export function newSitting() {
  let done = false;
  return (def: PuzzleDef, status: PuzzleStatus, hinted: boolean, now: number): PuzzleReview | undefined => {
    if (done || status === "playing") return undefined;
    done = true;
    return answered(def, status === "solved" && !hinted, now);
  };
}

function withSchedule(def: PuzzleDef, now: number): PuzzleDef {
  const { review, solved } = def;
  // The day of an old solve is not known: it counts as one solve, and is asked again at once.
  if (!review)
    return { ...def, review: solved ? { ...answered(def, true, now), dueAt: now } : reviewOf(newItem(def.id, now)) };
  // Further away than its box allows: the clock was wrong or the data is damaged.
  const latest = now + BOX_INTERVALS_MS[review.box];
  return review.dueAt > latest ? { ...def, review: { ...review, dueAt: latest } } : def;
}

/** Gives a schedule to the puzzles without one. The others stay the same objects. */
export const withSchedules = (puzzles: readonly PuzzleDef[], now: number) =>
  puzzles.map((def) => withSchedule(def, now));

/** The puzzles that are still asked, as review items. */
export const reviewItems = (puzzles: readonly PuzzleDef[]): ReviewItem[] =>
  puzzles.flatMap((def) =>
    def.review && !isLearned(def) ? [{ ...def.review, id: def.id, kind: "puzzle" as const }] : [],
  );

/** Everything to practise now, longest overdue first. */
export function duePuzzles(puzzles: readonly PuzzleDef[], now: number): PuzzleDef[] {
  const byId = new Map(puzzles.map((def) => [def.id, def]));
  return dueItems({ items: reviewItems(withSchedules(puzzles, now)) }, now).map(({ id }) => byId.get(id)!);
}

/** Rounded up, so that it is never due later than it says. */
function inTime(ms: number): string {
  const [size, unit] = ms <= HOUR ? [MIN, "minute"] : ms < DAY ? [HOUR, "hour"] : [DAY, "day"];
  const n = Math.max(1, Math.ceil(ms / Number(size)));
  return Math.ceil(ms / HOUR) === 24 ? "tomorrow" : `in ${n} ${unit}${n === 1 ? "" : "s"}`;
}

export function comeBackText(review: PuzzleReview, now: number): string {
  if (review.box >= MAX_BOX)
    return `You have learned it: ${MAX_BOX} solves in a row, so it does not come back.`;
  return `It comes back ${inTime(review.dueAt - now)}.`;
}

/** How many come back and when, or what to do while nothing is due. */
export function waitingText(puzzles: readonly PuzzleDef[], now: number): string {
  const items = reviewItems(withSchedules(puzzles, now));
  if (!items.length) return "You have learned all of these. Finish a drill and its mistakes will show up here.";
  const next = nextDueAt(items, now);
  if (next === null) return "";
  const when = inTime(next - now);
  if (!dueItems({ items }, now).length)
    return `Nothing is due now. The next one comes back ${when}. Until then, finish a drill: its mistakes will show up here.`;
  const waiting = items.filter(({ dueAt }) => dueAt > now);
  const soon = waiting.filter(({ dueAt }) => dueAt <= now + WEEK).length;
  if (!soon) return `${waiting.length} more ${when} or later.`;
  const rest = waiting.length - soon;
  return `${soon} more later this week${rest ? `, ${rest} after that` : ""}.`;
}
