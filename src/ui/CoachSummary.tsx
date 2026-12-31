import { useState } from "react";
import { besideRank, headline, lineBoards, plural } from "../core/coachSummary";
import type { Beside, Summary } from "../core/coachSummary";
import { advice, FACT_LABELS, tipFor } from "../core/coachText";
import type { Rank } from "../core/curriculum";
import { boardRows } from "../core/drillView";
import type { MomentResult } from "../core/harvest";
import type { PlayerView } from "../core/playerView";
import { fixNext } from "../core/runGoals";
import type { Line } from "../core/search";
import type { Verdict } from "../core/verdict";
import { MiniBoard } from "./MiniBoard";
import { More } from "./More";

export type CoachReport = {
  /** Placements judged so far, out of `total`. */
  done: number;
  total: number;
  summary: Summary;
  /** What the player saw before each placement, by index. */
  views: readonly PlayerView[];
};

type Actions = {
  onRetryFrom: (index: number) => void;
  /** Saves the moment as a puzzle; says why when it could not. */
  onPractise: (index: number) => MomentResult;
};

const PRACTISE: Record<MomentResult, string> = {
  saved: "Saved in Puzzles",
  failed: "Couldn't save, try again",
  none: "No puzzle for this one",
};

export function MomentActions({
  index,
  kept = false,
  onRetryFrom,
  onPractise,
}: Partial<Actions> & { index: number; /** Saved already, which the summary says once for all. */ kept?: boolean }) {
  const [result, setResult] = useState<MomentResult>();
  return (
    <>
      {onRetryFrom && (
        <button className="button" onClick={() => onRetryFrom(index)}>
          Retry from here
        </button>
      )}
      {onPractise && !kept && (
        <button
          className="button"
          disabled={result === "saved" || result === "none"}
          onClick={() => setResult(onPractise(index))}
        >
          {result ? PRACTISE[result] : "Practise this later"}
        </button>
      )}
    </>
  );
}

/** Walks through a line one move at a time. */
export function LineViewer({ view, line }: { view: PlayerView; line: Line }) {
  const [at, setAt] = useState(0);
  const steps = lineBoards(view, line);
  const step = steps[at];
  return (
    <div className="line-viewer">
      <p aria-live="polite">
        <strong>Move {at + 1} of {steps.length}</strong>: {step.text}
      </p>
      <MiniBoard
        rows={boardRows(step.board, step.piece)}
        label={`Board at move ${at + 1}`}
      />
      <div>
        <button className="button" disabled={at === 0} onClick={() => setAt(at - 1)}>
          Previous
        </button>{" "}
        <button
          className="button"
          disabled={at === steps.length - 1}
          onClick={() => setAt(at + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

/** A mistake: both boards, what to do instead, and on request the moves and why. */
function Moment({
  verdict,
  view,
  kept,
  opened = false,
  ...actions
}: Partial<Actions> & { verdict: Verdict; view: PlayerView; kept?: boolean; /** Behind a click already, so nothing in words waits for another. */ opened?: boolean }) {
  const [open, setOpen] = useState(false);
  const said = advice(verdict)!; // Moments always have a fact.
  const number = verdict.index + 1;
  const boards = ([["You", verdict.mine], ["Better", verdict.best]] as const).map(
    ([name, line]) => ({ name, rows: boardRows(view.board, line.moves[0].piece) }),
  );
  // Padded to one height, so both floors and labels line up.
  const height = Math.max(...boards.map((b) => b.rows.length));
  return (
    <div className="coach-moment">
      <div className="coach-boards">
        {boards.map(({ name, rows }) => (
          <figure key={name}>
            <figcaption>{name}</figcaption>
            <MiniBoard
              rows={[...Array<string>(height - rows.length).fill(".........."), ...rows]}
              label={`${name}, piece ${number}`}
            />
          </figure>
        ))}
      </div>
      <div className="coach-advice">
        <p className="step-note">Piece {number}</p>
        <p><strong>{said.instead}.</strong></p>
        <p>{said.did}</p>
        {opened && <p>{said.why}</p>}
        <div className="coach-buttons">
          <MomentActions index={verdict.index} kept={kept} {...actions} />
          <button className="button quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide the moves" : "Show the moves"}
          </button>
        </div>
        {open && (
          <>
            {!opened && <p>{said.why}</p>}
            <LineViewer view={view} line={verdict.best} />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * What the coach found in a run, once every piece has been read: the one
 * mistake to work on, and the rest behind a click. Each action shows only where
 * it exists: freeplay has none, a replay no retry.
 */
export function CoachSummary({
  coach,
  rank,
  kept = [],
  ...actions
}: Partial<Actions> & {
  coach: CoachReport;
  /** The player's rank; the run is set beside the one above it. */
  rank?: Rank;
  /** Placements that are saved as puzzles already. */
  kept?: readonly number[];
}) {
  const { done, total, summary, views } = coach;
  const reading = done < total;
  const next = reading ? null : fixNext(summary);
  const [first, ...rest] = headline(summary, total);
  const others = summary.moments.filter((v) => v !== next?.moment);
  const moment = (v: Verdict, opened?: boolean) => (
    <Moment key={v.index} verdict={v} view={views[v.index]} kept={kept.includes(v.index)} opened={opened} {...actions} />
  );
  const beside = rank && besideRank(summary, rank);
  return (
    <section className="coach-summary" aria-labelledby="coach-title">
      <h3 id="coach-title">{next ? "Fix this next" : "Coach"}</h3>
      {/* Not one by one, as a mistake must not change while it is read. */}
      {reading && (
        <p className="coach-reading" role="status">
          <progress value={done} max={total} aria-hidden="true" />
          Checking your moves: {done} of {total}
        </p>
      )}
      {next ? (
        <>
          <p>{FACT_LABELS[next.moment.facts[0].kind]}, {plural(next.count, "time")}.{next.count > 1 && " This one cost you most:"}</p>
          {moment(next.moment)}
          {others.length > 0 && (
            <More title={`${others.length} more mistake${others.length === 1 ? "" : "s"}`}>
              <div className="coach-moments">{others.map((v) => moment(v, true))}</div>
            </More>
          )}
          <Overall summary={summary} beside={beside} lines={[first, ...rest.slice(1)]} canHold={views.some((view) => view.canHold)} />
          {kept.length > 0 && <p className="step-note">These are saved in Your puzzles, to practise later.</p>}
        </>
      ) : (
        !reading && [first, ...rest, ...(beside?.asGood ? [beside.asGood] : [])].map((text) => <p key={text}>{text}</p>)
      )}
    </section>
  );
}

/** How the whole run went, by kind of mistake and beside the next rank. */
function Overall({ summary, beside, lines, canHold }: { summary: Summary; beside?: Beside; lines: string[]; canHold: boolean }) {
  return (
    <More title="Mistakes by type">
      {[...lines, ...(beside?.asGood ? [beside.asGood] : [])].map((text) => <p key={text}>{text}</p>)}
      <ul className="coach-leaks">
        {summary.leaks.map(({ kind, count }) => (
          <li key={kind}>
            <strong>{FACT_LABELS[kind]}: {plural(count, "time")}</strong> {tipFor(kind, canHold)}{" "}
            {beside?.leaks[kind]}
          </li>
        ))}
      </ul>
    </More>
  );
}
