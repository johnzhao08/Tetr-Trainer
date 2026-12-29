import { useEffect, useRef } from "react";
import type { Rank, Stage } from "../core/curriculum";
import type { Board } from "../core/board";
import type { Start } from "../core/skills";
import { coachable } from "../core/coachSummary";
import type { Outcome } from "../core/drillRun";
import type { MomentResult } from "../core/harvest";
import type { DrillSession, RuleBreak } from "../core/drillSession";
import { boardRows, END_TEXT } from "../core/drillView";
import { recommendedStage } from "../core/curriculum";
import { drillGates } from "../core/drillLookup";
import { drillPassed, firstUnpassedDrill } from "../core/level";
import { CoachSummary } from "./CoachSummary";
import type { CoachReport } from "./CoachSummary";
import { METRIC_INFO } from "../core/progress";
import { rankLine } from "../core/rankGoals";
import { DrillGates, GateBars } from "./GateBars";
import { GuideLink } from "./GuideLink";
import { ThenAndNow } from "./HardMoments";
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
  kept,
  onRetry,
  onRepeat,
  onRetryFrom,
  onPractise,
  onNext,
  onStart,
  onGuide,
  onHome,
  rank = "B",
}: {
  session: DrillSession;
  /** Null for a drill outside the stages. */
  stage: Stage | null;
  rank?: Rank;
  outcome: Outcome;
  /** Board before each placement, by placement index. */
  before: readonly Board[];
  /** Shown where the drill's rules allow the advice. */
  coach?: CoachReport;
  /** Placements the run has saved as puzzles. */
  kept?: readonly number[];
  onRetry: () => void;
  /** Plays the same board once more, where the next one would be another. */
  onRepeat?: () => void;
  onRetryFrom: (index: number) => void;
  /** Saves the moment as a puzzle; says why when it could not. */
  onPractise: (index: number) => MomentResult;
  /** Opens another drill; absent where only retry makes sense. */
  onNext?: (id: string) => void;
  /** Opens what a skill level starts. */
  onStart?: (start: Start) => void;
  /** Opens the page that explains the drill. */
  onGuide?: (id: string) => void;
  onHome: () => void;
}) {
  const { def, moment } = session;
  const heading = useRef<HTMLHeadingElement>(null);
  // Move focus off the unmounted board so keyboard users land on the result.
  useEffect(() => heading.current?.focus(), []);
  const metrics = session.metrics();
  const primary = METRIC_INFO[def.primary];
  const value = metrics[def.primary];
  const done = session.status === "complete";
  const breaks = session.ruleBreaks;
  const report = coachable(def) ? coach : undefined;
  // A skill drill shows its skill goal in place of the old stage gates.
  const skill = skillRun(rank, outcome.progress, def.id);
  const nextLevel = onStart && skill?.next;
  const passed = !!stage && drillPassed(outcome.progress, stage, def);
  const next = firstUnpassedDrill(outcome.progress, recommendedStage(outcome.progress));
  const advance = !skill && passed && onNext && next.id !== def.id ? next : null;
  // A match drill draws a new random board each time.
  const again = def.start || moment ? "Next board" : null;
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
          {!moment && outcome.newBest && <span className="new-best">New best</span>}
          {!moment && (
            <span className="step-note">
              Best before:{" "}
              {outcome.priorBest === null ? "none" : primary.format(outcome.priorBest)}
            </span>
          )}
        </div>
        {rankLine(def, metrics, rank).map((line) => (
          <p key={line} className="step-note">{line}</p>
        ))}
        {skill ? (
          <p>{skill.line}</p>
        ) : stage && (
          <DrillGates
            stage={stage}
            drillId={def.id}
            progress={outcome.progress}
            label={`What passes ${def.title}`}
          />
        )}
        {def.id === "spar" && (
          <WeakestArea rank={rank} progress={outcome.progress} metrics={metrics} onStart={onStart} />
        )}
        {outcome.assisted && (
          <p className="step-note" role="note">
            You used undo or retry from here, so this run is not counted{moment ? "" : ` toward ${skill ? "your goals" : "gates"}`}.
          </p>
        )}
        {outcome.peeked && (
          <p className="step-note" role="note">
            You looked at the best move, so this run does not count{moment ? "" : " toward your goals"}.
          </p>
        )}
        {!outcome.saved && (
          <p className="step-note" role="note">
            Browser storage is unavailable, so progress was not saved.
          </p>
        )}
        {skill ? (
          skill.passed && <p className="next-step">{skill.passed}</p>
        ) : stage && (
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
        {moment && <ThenAndNow moment={moment} session={session} outcome={outcome} />}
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
                <button className="button primary large" onClick={() => onStart(nextLevel)}>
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
          {moment && onRepeat && (
            <button className="button large" onClick={onRepeat}>
              <Icon name="undo" />
              Same board again
            </button>
          )}
          <button className="button quiet large" onClick={onHome}>
            Home
          </button>
        </div>
        <GuideLink def={def} onGuide={onGuide} />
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
      </section>
      {!skill && stage && (
        <section aria-labelledby="gates-result-title">
          <h3 id="gates-result-title">Gates for {stage.title}</h3>
          <GateBars stage={stage} progress={outcome.progress} />
        </section>
      )}
      {(!report || breaks.length > 0) && (
        <RuleBreaks session={session} breaks={breaks} before={before} judged={!!report} onRetryFrom={onRetryFrom} />
      )}
      {report && <CoachSummary coach={report} rank={rank} kept={kept} onRetryFrom={onRetryFrom} onPractise={onPractise} />}
    </main>
  );
}

function RuleBreaks({ session, breaks, before, judged, onRetryFrom }: {
  session: DrillSession;
  breaks: readonly RuleBreak[];
  before: readonly Board[];
  /** The coach's own summary is shown too. */
  judged: boolean;
  onRetryFrom: (index: number) => void;
}) {
  return (
    <section className="key-moments" aria-labelledby="breaks-title">
      <h3 id="breaks-title">Rule breaks</h3>
      {!judged && (
        <p>The coach does not judge this drill, because its rules forbid moves it would advise.</p>
      )}
      {breaks.length === 0 && <p>You broke no rule.</p>}
      <ul>
        {breaks.map(({ index, reason }, at) => (
          <li key={at} className="moment">
            {before[index] && (
              <MiniBoard
                rows={boardRows(before[index], session.game.log[index]?.landing)}
                label={`Board before piece ${index + 1}`}
              />
            )}
            <div>
              <strong>Piece {index + 1}</strong>
              <p>{reason}.</p>
              <button className="button" onClick={() => onRetryFrom(index)}>Retry from here</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
