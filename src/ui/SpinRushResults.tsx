import { useEffect, useRef } from "react";
import { boardRows } from "../core/drillView";
import type { MatchPuzzle } from "../core/matchPuzzles";
import { boardFromRows } from "../core/position";
import { MiniBoard } from "./MiniBoard";

export function SpinRushResults({
  score,
  priorBest,
  saved,
  missed,
  onTry,
  onAgain,
  onMenu,
}: {
  score: number;
  priorBest: number | null;
  saved: boolean;
  missed: readonly MatchPuzzle[];
  onTry: (puzzle: MatchPuzzle) => void;
  onAgain: () => void;
  onMenu: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <main className="drill-results single">
      <h2 ref={heading} tabIndex={-1} className="verdict">
        Rush over
      </h2>
      <div className="headline">
        <span className="section-label">SOLVED</span>
        <strong>{score}</strong>
        {score > (priorBest ?? 0) && <span className="new-best">New best</span>}
        <span className="step-note">Best score: {Math.max(score, priorBest ?? 0)}</span>
      </div>
      {!saved && <p className="step-note">Browser storage is unavailable; not saved.</p>}
      <div className="board-actions results-actions">
        <button className="button primary" onClick={onAgain}>Play again</button>
        <button className="button" onClick={onMenu}>All kinds</button>
      </div>
      {missed.length > 0 && (
        <>
          <h3>Missed</h3>
          <ul className="spin-missed">
            {missed.map((puzzle, i) => (
              <li key={puzzle.id}>
                <MiniBoard rows={boardRows(boardFromRows(puzzle.position.rows))} />
                <span>{puzzle.title}</span>
                <button
                  className="button"
                  aria-label={`Try missed puzzle ${i + 1} of ${missed.length}: ${puzzle.title}`}
                  onClick={() => onTry(puzzle)}
                >
                  Try it
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
