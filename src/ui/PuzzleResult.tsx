import { useEffect } from "react";
import { boardRows } from "../core/drillView";
import { boardFromRows } from "../core/position";
import type { PuzzleDef, PuzzleSession } from "../core/puzzle";
import { Icon } from "./Icon";
import { MiniBoard } from "./MiniBoard";

// Shown under the board once a puzzle ends: what happened, why the structure
// works, and where to go next.
export function PuzzleResult({
  session,
  def,
  canUndo,
  onRetry,
  onUndo,
  onNext,
  comeBack,
}: {
  session: PuzzleSession;
  def: PuzzleDef;
  canUndo: boolean;
  onRetry: () => void;
  onUndo: () => void;
  onNext: (() => void) | null;
  /** When a puzzle from your own games is asked again. */
  comeBack?: string | null;
}) {
  const solved = session.status === "solved";
  // Match puzzles are for quick repetition: move on whether or not you solved it.
  const match = def.credit !== undefined;
  const next = onNext && (solved || match) ? onNext : null;
  useEffect(() => {
    if (!match || !next) return;
    const enter = (e: KeyboardEvent) => {
      const control =
        e.target instanceof Element && e.target.closest("button,input,select,textarea,a,summary,dialog");
      if (e.key === "Enter" && !e.repeat && !control) next();
    };
    window.addEventListener("keydown", enter);
    return () => window.removeEventListener("keydown", enter);
  }, [match, next]);
  return (
    <div className="puzzle-result" role="status" aria-live="polite">
      <h2 className={solved ? "verdict done" : "verdict failed"}>
        {solved ? "Solved" : "Not this time"}
      </h2>
      <p>{session.explainResult()}</p>
      <p>{def.explanation}</p>
      {(def.source === "session" || match) && def.guide?.[0] && (
        <MiniBoard
          className="mini-board better-placement"
          rows={boardRows(boardFromRows(def.position.rows), def.guide[0])}
          label={match ? "The pro's first piece, outlined" : "Better placement, outlined"}
        />
      )}
      {comeBack && <p>{comeBack}</p>}
      {def.credit && <p className="puzzle-origin">{def.credit}</p>}
      <div className="board-actions">
        <button
          className={next ? "button" : "button primary"}
          onClick={onRetry}
        >
          <Icon name="restart" />
          Retry
        </button>
        {!solved && (
          <button className="button" disabled={!canUndo} onClick={onUndo}>
            Undo last piece
          </button>
        )}
        {next && (
          <button className="button primary" onClick={next}>
            Next puzzle
            <Icon name="arrow" />
          </button>
        )}
      </div>
    </div>
  );
}
