import { useEffect, useRef, useState } from "react";
import { coachable, summarize } from "../core/coachSummary";
import type { DrillRun } from "../core/drillRun";
import { createJudge } from "./coachClient";
import type { CoachReport } from "./CoachSummary";

/** Judges the run's placements one at a time, while it is played and after. */
export function useCoach(run: DrillRun): CoachReport {
  const [, setJudged] = useState(0);
  const judge = useRef<ReturnType<typeof createJudge> | null>(null);
  const busy = useRef(false);
  const wanted = coachable(run.session.def);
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
    if (!current.offThread() && run.session.status === "playing")
      return current.drop();
    if (busy.current) return;
    const entry = run.coach.next();
    if (!entry) return;
    busy.current = true;
    const { view, placement, msPerPiece } = entry;
    void current.judge(view, placement, msPerPiece).then((verdict) => {
      if (judge.current !== current) return;
      busy.current = false;
      if (verdict !== undefined) run.coach.settle(entry, verdict);
      setJudged((n) => n + 1);
    });
  });
  const { entries } = run.coach;
  return {
    done: entries.filter((e) => e.verdict !== undefined).length,
    total: entries.length,
    summary: summarize(entries.map((e) => e.verdict ?? null)),
    views: entries.map((e) => e.view),
  };
}
