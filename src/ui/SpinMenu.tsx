import { useEffect, useRef } from "react";
import { boardRows } from "../core/drillView";
import { boardFromRows } from "../core/position";
import { best } from "../core/progress";
import type { Progress } from "../core/progress";
import { RUSH_ID, RUSH_MISSES, RUSH_MS, TIERS, tierStatus } from "../core/spinVision";
import type { TierStatus } from "../core/spinVision";
import { MiniBoard } from "./MiniBoard";

export function statusText({ tries, solved, passed }: TierStatus): string {
  if (passed) return "Passed";
  return tries ? `${solved} of the last ${tries} on the first try` : "Not tried yet";
}

export function SpinMenu({
  progress,
  onTier,
  onRush,
}: {
  progress: Progress;
  onTier: (id: string) => void;
  onRush: () => void;
}) {
  const top = best(progress, RUSH_ID, "score");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <main className="home-layout">
      <section className="level-section" aria-labelledby="spin-rush">
        <div className="level-heading">
          <h2 id="spin-rush" ref={heading} tabIndex={-1}>Rush</h2>
          <p>
            {RUSH_MS / 60_000} minutes, harder as you go, over at {RUSH_MISSES} misses.
          </p>
        </div>
        <div className="drill-cards">
          <button className="drill-card" onClick={onRush}>
            <strong>Start rush</strong>
            <span>No hints, undo or retry.</span>
            <span className="drill-card-best">
              {top === null ? "No runs yet" : `Best score: ${top}`}
            </span>
          </button>
        </div>
      </section>
      <section className="level-section" aria-labelledby="spin-tiers">
        <div className="level-heading">
          <h2 id="spin-tiers">Calm practice</h2>
          <p>No clock. A tier is passed at 8 of the last 10 on the first try.</p>
        </div>
        <div className="module-grid">
          {TIERS.map((tier) => (
            <button key={tier.id} className="module-card" onClick={() => onTier(tier.id)}>
              <MiniBoard rows={boardRows(boardFromRows(tier.puzzles[0].position.rows))} />
              <strong>{tier.title}</strong>
              <span>{tier.description}</span>
              <span>{statusText(tierStatus(progress, tier.id))}</span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
