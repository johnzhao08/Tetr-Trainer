import { useCallback, useEffect, useRef, useState } from "react";
import type { CoachLog } from "../core/coachLog";
import { summarize } from "../core/coachSummary";
import type { PlayerView } from "../core/playerView";
import type { Best } from "../core/verdict";
import { createJudge } from "./coachClient";
import type { CoachReport } from "./CoachSummary";

export type AskBest = (view: PlayerView, msPerPiece: number) => Promise<Best | null>;

/** What the coach has read of a run so far. */
export function reportOf({ entries }: CoachLog): CoachReport {
  // By placement index, since a long game drops its oldest entries.
  const views: PlayerView[] = [];
  for (const e of entries) views[e.placement.index] = e.view;
  return {
    done: entries.filter((e) => e.verdict !== undefined).length,
    total: entries.length,
    summary: summarize(entries.map((e) => e.verdict ?? null)),
    views,
  };
}

/**
 * Judges the logged placements one at a time, while they are played and after,
 * and finds the best move on request. Neither happens unless `wanted`.
 */
export function useCoach(
  log: CoachLog,
  wanted: boolean,
  playing: boolean,
): { report: CoachReport; askBest?: AskBest } {
  const [, setJudged] = useState(0);
  const judge = useRef<ReturnType<typeof createJudge> | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    if (!wanted) return;
    const created = createJudge();
    judge.current = created;
    return () => {
      created.dispose();
      judge.current = null;
      busy.current = false;
    };
  }, [wanted]);
  // After every render: a lock, a rewind or an answer may leave work to do.
  useEffect(() => {
    const current = judge.current;
    if (!current) return;
    // Judging takes too long to do it here during play; the results can wait.
    if (playing && !current.offThread()) {
      if (busy.current) current.dropJudging();
      return;
    }
    if (busy.current) return;
    const entry = log.next();
    if (!entry) return;
    busy.current = true;
    const { view, placement, msPerPiece } = entry;
    void current.judge(view, placement, msPerPiece).then((verdict) => {
      if (judge.current !== current) return;
      busy.current = false;
      if (verdict !== undefined) log.settle(entry, verdict);
      setJudged((n) => n + 1);
    });
  });
  const askBest = useCallback<AskBest>(
    (view, msPerPiece) =>
      judge.current?.best(view, msPerPiece) ?? Promise.resolve(null),
    [],
  );
  return { report: reportOf(log), ...(wanted && { askBest }) };
}
