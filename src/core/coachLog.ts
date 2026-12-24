// The placements of a run, waiting for the coach's verdicts.
import type { Placement } from "./game";
import type { PlayerView } from "./playerView";
import type { Verdict } from "./verdict";

/** The pace the search assumes is kept within what a player can really do. */
const [FASTEST, SLOWEST] = [200, 3000];

export type CoachEntry = {
  view: PlayerView;
  placement: Placement;
  msPerPiece: number;
  /** Undefined while pending; null when it could not be judged. */
  verdict: Verdict | null | undefined;
};

export class CoachLog {
  /** By placement index. */
  entries: CoachEntry[] = [];

  /** `elapsedMs` is the run's time at this lock. */
  add(view: PlayerView, placement: Placement, elapsedMs: number) {
    const pace = elapsedMs / (placement.index + 1);
    const msPerPiece = Math.min(SLOWEST, Math.max(FASTEST, pace));
    this.truncate(placement.index);
    this.entries.push({ view, placement, msPerPiece, verdict: undefined });
  }
  /** Keep only the first `pieces`, after an undo, retry or restart. */
  truncate(pieces: number) {
    if (pieces < this.entries.length) this.entries.length = pieces;
  }
  /** The next entry to judge, which is also the ticket for its answer. */
  next(): CoachEntry | null {
    return this.entries.find((entry) => entry.verdict === undefined) ?? null;
  }
  /** Ignores answers for entries that were since dropped or replaced. */
  settle(ticket: CoachEntry, verdict: Verdict | null) {
    if (this.entries[ticket.placement.index] === ticket) ticket.verdict = verdict;
  }
}
