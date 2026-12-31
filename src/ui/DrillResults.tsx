import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { Rank, Stage } from "../core/curriculum";
import type { Board } from "../core/board";
import type { Start } from "../core/skills";
import { coachable } from "../core/coachSummary";
import type { Outcome } from "../core/drillRun";
import type { MomentResult } from "../core/harvest";
import type { DrillSession } from "../core/drillSession";
import { boardRows, END_TEXT } from "../core/drillView";
import { recommendedStage } from "../core/curriculum";
import { drillGates } from "../core/drillLookup";
import { drillPassed, firstUnpassedDrill } from "../core/level";
import { CoachSummary } from "./CoachSummary";
import type { CoachReport } from "./CoachSummary";
import { METRIC_INFO } from "../core/progress";
import { rankLine } from "../core/rankGoals";
import { goalRows, spanLine } from "../core/runGoals";
import type { GoalRow } from "../core/runGoals";
import { GateBars } from "./GateBars";
import { GuideLink } from "./GuideLink";
import { momentGoals, StillToBeat, ThenAndNow } from "./HardMoments";
import { Icon } from "./Icon";
import { MetricGrid } from "./MetricGrid";
import { MiniBoard } from "./MiniBoard";
import { More } from "./More";
import { PaceChart } from "./PaceChart";
import { ProCompare } from "./ProCompare";
import { skillRun, weakest } from "./SkillResults";

const MATCH_END: Record<string, string> = { opponentKO: "You won", topOut: "You lost" };

/**
 * A finished run at a glance: how it ended, this run beside its goals, one main
 * button and the one mistake to fix. The rest waits behind clicks below.
 */
export function DrillResults({
  session,
  skill: chosen,
  stage,
  outcome,
  before,
  coach,
  kept,
  restartKey,
  onRetry,
  onRepeat,
  onRetryFrom,
  onPractise,
  onNext,
  onStart,
  onGuide,
  rank = "B",
}: {
  session: DrillSession;
  /** The skill it was opened for. */
  skill?: string;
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
  /** Label of the key that plays again. */
  restartKey?: string;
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
}) {
  const { def, moment } = session;
  const heading = useRef<HTMLHeadingElement>(null);
  // Move focus off the unmounted board so keyboard users land on the result.
  useEffect(() => heading.current?.focus(), []);
  const metrics = session.metrics();
  const { progress } = outcome;
  const done = session.status === "complete";
  const breaks = breakItems(session, before, onRetryFrom);
  const report = coachable(def) ? coach : undefined;
  // A skill drill shows its skill goal in place of the old stage gates.
  const skill = skillRun(rank, progress, def.id, chosen);
  const gates = skill?.gates ?? (stage ? drillGates(stage, def.id) : []);
  const passed = !skill && !!stage && drillPassed(progress, stage, def);
  const next = firstUnpassedDrill(progress, recommendedStage(progress));
  const weak = def.id === "spar" ? weakest(rank, progress, metrics) : null;

  const title = def.end.opponentKO ? MATCH_END[session.endReason ?? ""] ?? "No winner"
    : skill?.passed ?? (outcome.beaten ? "Beaten"
    : !done ? (session.endReason ? END_TEXT[session.endReason] : "Drill failed.").replace(/\.$/, "")
    : moment ? "Not beaten yet" : passed ? "Passed" : "Drill complete");

  const main = onStart && skill?.next ? { text: `Next level: ${skill.next.title}`, go: () => onStart(skill.next!.start) }
    : passed && onNext && next.id !== def.id ? { text: `Next: ${next.title}`, go: () => onNext(next.id) }
    : null;
  const key = restartKey && <kbd>{restartKey}</kbd>;
  const primary = METRIC_INFO[def.primary];
  const value = metrics[def.primary];
  const span = spanLine(gates, progress);
  // The number the drill is scored on, where no goal asks for it.
  const scored = value !== undefined && def.primary !== "win" && !moment && !gates.some((g) => g.metric === def.primary);
  return (
    <main className="drill-results">
      <section className="results-head" aria-labelledby="results-title">
        <h2 id="results-title" ref={heading} tabIndex={-1} className={done ? "verdict done" : "verdict failed"}>
          {title}
        </h2>
        {/* The title of a match says who won. */}
        {skill?.passed && title !== skill.passed && <p>{skill.passed}</p>}
        {skill?.finished && <p>{skill.finished}</p>}
        {weak && <p>{weak.text}</p>}
        <Goals
          title={skill?.level}
          rows={moment ? momentGoals(moment, session, !!outcome.beaten) : goalRows(gates, { metrics, done, assisted: outcome.assisted || !!outcome.peeked })}
        >
          {scored && (
            <li>
              <span>{primary.label}</span>
              <strong>{primary.format(value)}</strong>
              <span className="goal-aim">{outcome.priorBest !== null && `best: ${primary.format(outcome.priorBest)}`}</span>
            </li>
          )}
        </Goals>
        {!moment && outcome.newBest && <p><span className="new-best">New best</span></p>}
        {span && <p className="step-note">{span}</p>}
        {moment && <StillToBeat />}
        {outcome.assisted && (
          <p role="note">
            You used undo or retry from here, so this run is not counted{moment ? "" : " toward your goals"}.
          </p>
        )}
        {outcome.peeked && (
          <p role="note">
            You looked at the best move, so this run does not count{moment ? "" : " toward your goals"}.
          </p>
        )}
        {!outcome.saved && <p role="note">Browser storage is unavailable, so progress was not saved.</p>}
        <div className="board-actions results-actions">
          {main && (
            <button className="button primary large" onClick={main.go}>
              {main.text}
              <Icon name="arrow" />
            </button>
          )}
          <button className={main ? "button large" : "button primary large"} onClick={onRetry}>
            <Icon name="restart" />
            {/* A match drill draws a new random board each time. */}
            {def.start || moment ? "Next board" : "Retry drill"}
            {!moment && key}
          </button>
          {moment && onRepeat && (
            <button className="button large" onClick={onRepeat}>
              <Icon name="undo" />
              Same board again
              {key}
            </button>
          )}
          {weak?.practise && onStart && (
            <button className="button large" onClick={() => onStart(weak.practise!.start)}>
              Practise {weak.practise.title}
            </button>
          )}
        </div>
        <GuideLink def={def} onGuide={onGuide} />
      </section>
      {report ? (
        <CoachSummary coach={report} rank={rank} kept={kept} onRetryFrom={onRetryFrom} onPractise={onPractise} />
      ) : (
        <section className="coach-summary" aria-labelledby="breaks-title">
          <h3 id="breaks-title">Rule breaks</h3>
          {breaks[0] ?? <p>You broke no rule.</p>}
          {breaks.length > 1 && <More title={`${breaks.length - 1} more`}>{breaks.slice(1)}</More>}
        </section>
      )}
      <div className="results-more">
        {report && breaks.length > 0 && <More title={`Rule breaks: ${breaks.length}`}>{breaks}</More>}
        {session.start && <More title="Compare with the pro"><ProCompare start={session.start} metrics={metrics} /></More>}
        <More title="All numbers">
          <MetricGrid
            className="metric-grid"
            items={def.metrics.map((id) => ({
              id,
              label: METRIC_INFO[id].label,
              value: metrics[id] === undefined ? "–" : METRIC_INFO[id].format(metrics[id]),
            }))}
          />
          {moment ? <ThenAndNow moment={moment} session={session} />
            : !scored && def.primary !== "win" && outcome.priorBest !== null && <p>Best before: {primary.format(outcome.priorBest)}.</p>}
          {rankLine(def, metrics, rank).map((line) => <p key={line}>{line}</p>)}
          {def.targetPps !== undefined && <PaceChart lockTimes={session.lockTimes} targetPps={def.targetPps} />}
        </More>
        {!skill && stage && <More title={`Goals of ${stage.title}`}><GateBars stage={stage} progress={progress} /></More>}
      </div>
    </main>
  );
}

/** This run beside each goal. Children are rows that no goal asks for. */
function Goals({ title, rows, children }: { title?: string; rows: readonly GoalRow[]; children?: ReactNode }) {
  return (
    <div className="goals">
      {title && <h3>{title}</h3>}
      <ul className="goal-rows">
        {children}
        {rows.map(({ label, run, goal, met }) => (
          <li key={label} className={met ? "met" : undefined}>
            <span>{label}</span>
            <strong>{run}</strong>
            <span className="goal-aim">
              goal: {goal}
              {met && <Icon name="check" />}
              <span className="visually-hidden">{met ? "reached" : "not reached"}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One entry for each broken rule, with the board it happened on. */
const breakItems = (session: DrillSession, before: readonly Board[], onRetryFrom: (index: number) => void) =>
  session.ruleBreaks.map(({ index, reason }, at) => (
    <div key={at} className="moment">
      {before[index] && (
        <MiniBoard
          rows={boardRows(before[index], session.game.log[index]?.landing)}
          label={`Board before piece ${index + 1}`}
        />
      )}
      <div>
        <p className="step-note">Piece {index + 1}</p>
        <p><strong>{reason}.</strong></p>
        <button className="button" onClick={() => onRetryFrom(index)}>Retry from here</button>
      </div>
    </div>
  ));
