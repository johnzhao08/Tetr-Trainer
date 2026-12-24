// The placements of a run, waiting for the coach's verdicts.
import type { Game, Placement } from "./game";
import type { PlayerView } from "./playerView";
import type { Verdict } from "./verdict";

/** The pace the search assumes is kept within what a player can really do. */
const [FASTEST, SLOWEST] = [200, 3000];

/** A long freeplay game keeps only its newest placements. */
export const FREEPLAY_KEPT = 300;

/** The pace the search assumes, from the average over `pieces` so far. */
export const paceOf = (elapsedMs: number, pieces: number) =>
  Math.min(SLOWEST, Math.max(FASTEST, elapsedMs / pieces));

export type CoachEntry = {
  view: PlayerView;
  placement: Placement;
  msPerPiece: number;
  /** Undefined while pending; null when it could not be judged. */
  verdict: Verdict | null | undefined;
};

export class CoachLog {
  /** Consecutive placements, oldest first. */
  entries: CoachEntry[] = [];
  constructor(private readonly kept = Infinity) {}

  /** `elapsedMs` is the run's time at this lock. */
  add(view: PlayerView, placement: Placement, elapsedMs: number) {
    const msPerPiece = paceOf(elapsedMs, placement.index + 1);
    this.truncate(placement.index);
    this.entries.push({ view, placement, msPerPiece, verdict: undefined });
    if (this.entries.length > this.kept) this.entries.shift();
  }
  /** Keep only the first `pieces`, after an undo, retry or restart. */
  truncate(pieces: number) {
    const keep = Math.max(0, pieces - (this.entries[0]?.placement.index ?? 0));
    if (keep < this.entries.length) this.entries.length = keep;
  }
  /** The next entry to judge, which is also the ticket for its answer. */
  next(): CoachEntry | null {
    return this.entries.find((entry) => entry.verdict === undefined) ?? null;
  }
  /** Ignores answers for entries that were since dropped or replaced. */
  settle(ticket: CoachEntry, verdict: Verdict | null) {
    if (this.entries.includes(ticket)) ticket.verdict = verdict;
  }
}

/**
 * Logs a game's locks, and drops them again as they are undone, until the
 * returned function is called. After a restart, `truncate` to nothing.
 */
export function followGame(log: CoachLog, game: Game, onUndo?: () => void): () => void {
  game.listenToLocks(({ view, placement }) =>
    log.add(view, placement, game.elapsedMs),
  );
  game.listenToUndo(() => {
    log.truncate(game.state.pieces);
    onUndo?.();
  });
  return () => {
    game.listenToLocks();
    game.listenToUndo();
  };
}
