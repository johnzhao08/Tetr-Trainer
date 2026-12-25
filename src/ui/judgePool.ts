// Judges a whole replay with several workers at once.
import type { CoachEntry } from "../core/coachLog";
import type { MatchReview } from "../core/matchReview";
import { createJudge } from "./coachClient";

export type Judge = Pick<ReturnType<typeof createJudge>, "judge" | "offThread" | "dispose">;

/**
 * One core stays free for the page. Eight read a match in three quarters of the
 * time four take, but need up to 1.5 GB, so only where the browser says there is
 * plenty: `memory` is in GB, and not every browser tells.
 */
export const poolSize = (cores = 2, memory = 0) => Math.min(memory >= 8 ? 8 : 4, Math.max(1, cores - 1));

/** Judges every open piece until done, or until the returned function is called. */
export function judgeAll(
  review: MatchReview,
  /** The round to do first, asked again for every piece. */
  picked: () => number,
  onJudged: () => void,
  size = poolSize(navigator.hardwareConcurrency, (navigator as { deviceMemory?: number }).deviceMemory),
  make: () => Judge = createJudge,
): () => void {
  const judges = Array.from({ length: size }, () => make());
  const working = new Set(judges);
  const busy = new Set<CoachEntry>();
  let stopped = false;
  const work = async (judge: Judge) => {
    while (!stopped) {
      // Judges without a worker share the main thread, where one is enough.
      if (!judge.offThread() && working.size > 1) break;
      const ticket = review.next(picked(), busy);
      if (!ticket) break;
      const { log, entry } = ticket;
      busy.add(entry);
      const verdict = await judge.judge(entry.view, entry.placement, entry.msPerPiece);
      busy.delete(entry);
      if (stopped) return;
      log.settle(entry, verdict ?? null);
      onJudged();
    }
    working.delete(judge);
  };
  for (const judge of judges) void work(judge);
  return () => {
    stopped = true;
    for (const judge of judges) judge.dispose();
  };
}
