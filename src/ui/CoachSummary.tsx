import { useState } from "react";
import { besideRank, headline, lineBoards, plural } from "../core/coachSummary";
import type { Summary } from "../core/coachSummary";
import { advice, FACT_LABELS, tipFor } from "../core/coachText";
import type { Rank } from "../core/curriculum";
import { boardRows } from "../core/drillView";
import type { MomentResult } from "../core/harvest";
import type { PlayerView } from "../core/playerView";
import type { Line } from "../core/search";
import type { Verdict } from "../core/verdict";
import { MiniBoard } from "./MiniBoard";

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
  saved: "Saved to Your puzzles",
  failed: "Couldn't save, try again",
  none: "No puzzle for this one",
};

export function MomentActions({
  index,
  kept = false,
  onRetryFrom,
  onPractise,
}: Actions & { index: number; kept?: boolean }) {
  const [chosen, setResult] = useState<MomentResult>();
  const result = kept ? "saved" : chosen;
  return (
    <>
      <button className="button" onClick={() => onRetryFrom(index)}>
        Retry from here
      </button>{" "}
      <button
        className="button"
        disabled={result === "saved" || result === "none"}
        onClick={() => setResult(onPractise(index))}
      >
        {result ? PRACTISE[result] : "Practise this later"}
      </button>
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

function Moment({
  verdict,
  view,
  kept,
  ...actions
}: Partial<Actions> & { verdict: Verdict; view: PlayerView; kept?: boolean }) {
  const [open, setOpen] = useState(false);
  const said = advice(verdict)!; // Moments always have a fact.
  const { onRetryFrom, onPractise } = actions;
  const number = verdict.index + 1;
  const boards = ([["You", verdict.mine], ["Better", verdict.best]] as const).map(
    ([name, line]) => ({ name, rows: boardRows(view.board, line.moves[0].piece) }),
  );
  // Padded to one height, so both floors and labels line up.
  const height = Math.max(...boards.map((b) => b.rows.length));
  return (
    <li className="coach-moment">
      <h4>Piece {number}</h4>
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
      <p>{said.did}</p>
      <p><strong>{said.instead}.</strong></p>
      <p>{said.why}</p>
      <button className="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide the line" : "Show the line"}
      </button>{" "}
      {onRetryFrom && onPractise && (
        <MomentActions
          index={verdict.index}
          kept={kept}
          onRetryFrom={onRetryFrom}
          onPractise={onPractise}
        />
      )}
      {open && <LineViewer view={view} line={verdict.best} />}
    </li>
  );
}

/**
 * What the coach found in a run; fills in while it is still reading. Without
 * the actions, as in freeplay, moments can only be looked at.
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
  const canHold = views.some((view) => view.canHold);
  const beside = rank && besideRank(summary, rank);
  const [first, ...rest] = headline(summary, total);
  const lines = beside?.asGood ? [first, beside.asGood, ...rest] : [first, ...rest];
  return (
    <section className="coach-summary" aria-labelledby="coach-title">
      <h3 id="coach-title">Coach</h3>
      {reading && <p role="status">Reading piece {done + 1} of {total}</p>}
      {/* "No clear mistakes" must wait until every piece has been read. */}
      {(!reading || summary.moments.length > 0) &&
        lines.map((text) => <p key={text}>{text}</p>)}
      {summary.leaks.length > 0 && (
        <>
          <h4>What you missed</h4>
          <ul className="coach-leaks">
            {summary.leaks.map(({ kind, count }) => (
              <li key={kind}>
                <strong>{FACT_LABELS[kind]}: {plural(count, "time")}</strong> {tipFor(kind, canHold)}{" "}
                {beside?.leaks[kind]}
              </li>
            ))}
          </ul>
        </>
      )}
      <ul className="coach-moments">
        {summary.moments.map((v) => (
          <Moment key={v.index} verdict={v} view={views[v.index]} kept={kept.includes(v.index)} {...actions} />
        ))}
      </ul>
    </section>
  );
}
