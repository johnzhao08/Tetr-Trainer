import type { Board } from "./board";
import { CoachLog } from "./coachLog";
import { drillController } from "./controller";
import type { Controller } from "./controller";
import type { DrillDef } from "./drill";
import { drillBest } from "./drillLookup";
import { DrillSession } from "./drillSession";
import { beats } from "./hardMoments";
import { addPuzzles } from "./harvest";
import { markBeaten } from "./momentStore";
import {
  emptyProgress,
  loadProgress,
  betterOf,
  recordSession,
  saveProgress,
} from "./progress";
import type { Progress } from "./progress";
import type { Settings } from "./settings";
import { keepPasses } from "./skills";

export type Outcome = {
  /** Saved progress including this run. */
  progress: Progress;
  priorBest: number | null;
  newBest: boolean;
  /** Undo or retry-from-here was used, so the run does not count. */
  assisted: boolean;
  /** The best move was shown, so the run does not count either. */
  peeked?: true;
  /** Better than the player did in the match this board is from. */
  beaten?: boolean;
  saved: boolean;
};

/** A drill session plus what the screen needs around it. */
export type DrillRun = {
  session: DrillSession;
  controller: Controller;
  /** Board before each placement, by index, for key-moment previews. */
  before: Board[];
  /** True once undo or retry-from-here rewound the run. */
  assisted: boolean;
  /** True once the best move was shown; only a restart clears it. */
  peeked: boolean;
  /** Placements for the coach, rewound along with the run. */
  coach: CoachLog;
  retryFrom(index: number): void;
  markPeeked(): void;
};

export function createRun(
  def: DrillDef,
  seed: number,
  settings: Settings,
): DrillRun {
  const session = new DrillSession(def, seed, settings);
  const run: DrillRun = {
    session,
    before: [],
    assisted: false,
    peeked: false,
    coach: new CoachLog(),
    controller: drillController(session, {
      onRewind: () => {
        run.assisted = true;
        run.coach.truncate(session.game.state.pieces);
      },
      onRestart: () => {
        run.before.length = 0;
        run.coach.truncate(0);
        run.assisted = false;
        run.peeked = false;
      },
    }),
    markPeeked() {
      run.peeked = true;
    },
    retryFrom(index) {
      if (index < 0 || index >= session.game.state.pieces) return;
      session.retryFrom(index);
      run.coach.truncate(session.game.state.pieces);
      // A paused game would otherwise stay paused after the rewind.
      session.game.resume();
      run.assisted = true;
    },
  };
  // DrillSession already owns onLock for grading; chain after it.
  const grade = session.game.onLock;
  session.game.onLock = (info) => {
    run.before[info.placement.index] = info.before;
    grade?.(info);
    // Grading has just recorded this lock's drill time.
    const { view, placement } = info;
    run.coach.add(view, placement, session.lockTimes[placement.index]);
  };
  return run;
}

/** Whether the run, played without help, went better than the player's own match. */
function beatMoment({ session: { moment, status, game }, assisted, peeked }: DrillRun): boolean {
  const { attack, garbageCleared: dug } = game.state.stats;
  return !!moment && !assisted && !peeked && beats(moment, { survived: status === "complete", attack, dug });
}

/**
 * Saves a finished run. A run that used undo, retry-from-here or the best move
 * is saved as assisted and not completed: it is kept in history but counts
 * toward nothing, because the player had help.
 */
export function finishRun(
  storage: (Pick<Storage, "getItem" | "setItem">) | null,
  run: DrillRun,
  id: string,
  now: number,
): Outcome {
  const { session } = run;
  // The passes first: saving this run can push the runs that earned one out.
  const loaded = storage ? keepPasses(loadProgress(storage)) : emptyProgress();
  // Without this id, so saving twice (strict mode) compares the same prior.
  // Only the comparison uses it; the write goes on top of `loaded` so a
  // retry keeps its place and an invalid record cannot erase a valid one.
  const base: Progress = {
    version: 1,
    sessions: loaded.sessions.filter((s) => s.id !== id),
  };
  const key = session.def.primary;
  const priorBest = drillBest(base, session.def);
  const record = session.record(id, now);
  if (run.assisted || run.peeked) {
    record.completed = false;
    record.assisted = true;
  }
  const value = record.metrics[key];
  const higher = betterOf(key, session.def.better) === "higher";
  const newBest =
    record.completed &&
    value !== undefined &&
    (priorBest === null || (higher ? value > priorBest : value < priorBest));
  const progress = keepPasses(recordSession(loaded, record));
  const saved = storage ? saveProgress(storage, progress) : false;
  // An older version of the app would otherwise grade the run itself.
  if (storage && saved) addPuzzles(storage, [], [record.id]);
  const { assisted, peeked } = run;
  const beaten = beatMoment(run);
  const kept = !beaten || (!!storage && markBeaten(storage, session.moment!.id));
  const marks = { assisted, ...(peeked && { peeked: true as const }), ...(session.moment && { beaten }) };
  return { progress, priorBest, newBest, ...marks, saved: saved && kept };
}
