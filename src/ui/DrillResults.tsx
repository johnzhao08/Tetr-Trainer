import { useEffect, useRef } from "react";
import type { Rank, Stage } from "../core/curriculum";
import type { Board } from "../core/board";
import type { Start } from "../core/skills";
import { coachable } from "../core/coachSummary";
import type { Outcome } from "../core/drillRun";
import type { MomentResult } from "../core/harvest";
import type { DrillSession } from "../core/drillSession";
import {
  BAND_TEXT,
  BANDS,
  bandCounts,
  boardRows,
  END_TEXT,
  flagText,
} from "../core/drillView";
import { recommendedStage } from "../core/curriculum";
import { drillGates } from "../core/drillLookup";
import { drillPassed, firstUnpassedDrill } from "../core/level";
import { CoachSummary, MomentActions } from "./CoachSummary";
import type { CoachReport } from "./CoachSummary";
import { METRIC_INFO } from "../core/progress";
import { rankLine } from "../core/rankGoals";
import { DrillGates, GateBars } from "./GateBars";
import { Icon } from "./Icon";
import { MetricGrid } from "./MetricGrid";
import { MiniBoard } from "./MiniBoard";
import { PaceChart } from "./PaceChart";
import { ProCompare } from "./ProCompare";
import { skillRun, WeakestArea } from "./SkillResults";

const MATCH_END: Record<string, string> = { opponentKO: "You won", topOut: "You lost" };

export function DrillResults({
  session,
  stage,
  outcome,
  before,
  coach,
  onRetry,
  onRetryFrom,
  onPractise,
  onNext,
  onStart,
  onHome,
  rank = "B",
}: {
  session: DrillSession;
  stage: Stage;
  rank?: Rank;
  outcome: Outcome;
  /** Board before each placement, by placement index. */
  before: readonly Board[];
  /** Replaces the old review where the drill's rules allow the advice. */
  coach?: CoachReport;
  onRetry: () => void;
  onRetryFrom: (index: number) => void;
  /** Saves the moment as a puzzle; says why when it could not. */
  onPractise: (index: number) => MomentResult;
  /** Opens another drill; absent where only retry makes sense. */
  onNext?: (id: string) => void;
  /** Opens what a skill level starts. */
  onStart?: (start: Start) => void;
  onHome: () => void;
}) {
  const { def } = session;
  const heading = useRef<HTMLHeadingElement>(null);
  // Move focus off the unmounted board so keyboard users land on the result.
  useEffect(() => heading.current?.focus(), []);
  const metrics = session.metrics();
  const primary = METRIC_INFO[def.primary];
  const value = metrics[def.primary];
  const done = session.status === "complete";
  const counts = bandCounts(session.reviews);
  const moments = session.keyMoments(5);
  const report = coachable(def) ? coach : undefined;
  // A skill drill shows its skill goal in place of the old stage gates.
  const skill = skillRun(rank, outcome.progress, def.id);
  // Starting what is already open changes nothing, so that is a retry.
  const start = (to: Start) =>
    to.kind === "drill" && to.id === def.id && !!to.atPace === (def.targetPps !== undefined)
      ? onRetry()
      : onStart?.(to);
  const nextLevel = onStart && skill?.next;
  const passed = drillPassed(outcome.progress, stage, def);
  const next = firstUnpassedDrill(outcome.progress, recommendedStage(outcome.progress));
  const advance = !skill && passed && onNext && next.id !== def.id ? next : null;
  // A match drill draws a new random board each time.
  const again = def.start ? "Next board" : null;
  return (
    <main className="drill-results">
      <section className="results-head" aria-labelledby="results-title">
        <h2 id="results-title" ref={heading} tabIndex={-1} className={done ? "verdict done" : "verdict failed"}>
          {def.end.opponentKO
            ? MATCH_END[session.endReason ?? ""] ?? "No winner"
            : done ? "Drill complete" : "Drill failed"}
        </h2>
        <p>{session.endReason ? END_TEXT[session.endReason] : ""}</p>
        <div className="headline">
          <span className="section-label">{primary.label.toUpperCase()}</span>
          <strong>{value === undefined ? "–" : primary.format(value)}</strong>
          {outcome.newBest && <span className="new-best">New best</span>}
          <span className="step-note">
            Best before:{" "}
            {outcome.priorBest === null ? "none" : primary.format(outcome.priorBest)}
          </span>
        </div>
        {rankLine(def, metrics, rank).map((line) => (
          <p key={line} className="step-note">{line}</p>
        ))}
        {skill ? (
          <p>{skill.line}</p>
        ) : (
          <DrillGates
            stage={stage}
            drillId={def.id}
            progress={outcome.progress}
            label={`What passes ${def.title}`}
          />
        )}
        {def.id === "spar" && (
          <WeakestArea rank={rank} progress={outcome.progress} metrics={metrics} onStart={onStart && start} />
        )}
        {outcome.assisted && (
          <p className="step-note" role="note">
            You used undo or retry from here, so this run is not counted toward {skill ? "your goals" : "gates"}.
          </p>
        )}
        {outcome.peeked && (
          <p className="step-note" role="note">
            You looked at the best move, so this run does not count toward your goals.
          </p>
        )}
        {!outcome.saved && (
          <p className="step-note" role="note">
            Browser storage is unavailable, so progress was not saved.
          </p>
        )}
        {skill ? (
          skill.passed && <p className="next-step">{skill.passed}</p>
        ) : (
          <p className="next-step">
            {advance
              ? `Passed. Up next: ${advance.title}.`
              : passed
                ? "Passed. Run it again to push your best, or go home to pick another drill."
                : drillGates(stage, def.id).length > 0
                  ? "Not passed yet. Another run counts toward the gate."
                  : outcome.assisted
                    ? "Not passed yet. Finish one run without undo or retry from here to pass it."
                    : "Not passed yet. Finish one run to pass it."}
          </p>
        )}
        <div className="board-actions results-actions">
          {advance && onNext ? (
            <>
              <button className="button primary large" onClick={() => onNext(advance.id)}>
                Next: {advance.title}
                <Icon name="arrow" />
              </button>
              <button className="button large" onClick={onRetry}>
                <Icon name="restart" />
                {again ?? "Retry"}
              </button>
            </>
          ) : (
            <>
              {nextLevel && (
                <button className="button primary large" onClick={() => start(nextLevel)}>
                  Start next level
                  <Icon name="arrow" />
                </button>
              )}
              <button className={nextLevel ? "button large" : "button primary large"} onClick={onRetry}>
                <Icon name="restart" />
                {again ?? "Retry drill"}
              </button>
            </>
          )}
          <button className="button quiet large" onClick={onHome}>
            Home
          </button>
        </div>
      </section>
      {session.start && <ProCompare start={session.start} metrics={metrics} />}
      <section aria-labelledby="metrics-title">
        <h3 id="metrics-title">Metrics</h3>
        <MetricGrid
          className="metric-grid"
          items={def.metrics.map((id) => ({
            id,
            label: METRIC_INFO[id].label,
            value:
              metrics[id] === undefined ? "–" : METRIC_INFO[id].format(metrics[id]),
          }))}
        />
        {def.targetPps !== undefined && (
          <>
            <h3>Pace</h3>
            <PaceChart
              lockTimes={session.lockTimes}
              targetPps={def.targetPps}
            />
          </>
        )}
        {!report && (
          <>
            <h3>Placement quality</h3>
            <ul className="band-list" aria-label="Placement quality">
              {BANDS.map((band) => (
                <li key={band} className={`band-${band}`}>
                  <strong>{counts[band]}</strong> {BAND_TEXT[band]}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {!skill && (
        <section aria-labelledby="gates-result-title">
          <h3 id="gates-result-title">Gates for {stage.title}</h3>
          <GateBars stage={stage} progress={outcome.progress} />
        </section>
      )}
      {report ? (
        <CoachSummary coach={report} onRetryFrom={onRetryFrom} onPractise={onPractise} />
      ) : (
      <section className="key-moments" aria-labelledby="moments-title">
        <h3 id="moments-title">Key moments</h3>
        {moments.length === 0 && <p>No placements worth flagging. Clean run.</p>}
        <ul>
          {moments.map((m) => {
            const board = before[m.index];
            return (
              <li key={m.index} className="moment">
                {board && (
                  <MiniBoard
                    rows={boardRows(board, session.game.log[m.index]?.landing)}
                    label={`Board before piece ${m.index + 1}`}
                  />
                )}
                <div>
                  <span className={`coach-chip band-${m.band}`}>
                    <strong>{BAND_TEXT[m.band]}</strong>
                    <span>Piece {m.index + 1}</span>
                  </span>
                  <p>
                    {m.label ||
                      m.flags.map(flagText).join(", ") ||
                      "Placement could be better."}
                  </p>
                  <MomentActions
                    index={m.index}
                    onRetryFrom={onRetryFrom}
                    onPractise={onPractise}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      )}
    </main>
  );
}
