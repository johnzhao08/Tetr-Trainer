import { useEffect, useRef } from "react";
import { boardRows } from "../core/drillView";
import { boardFromRows } from "../core/position";
import { best } from "../core/progress";
import type { Progress } from "../core/progress";
import { isDonation, RUSH_ID, RUSH_MISSES, RUSH_MS, TIERS, tierStatus } from "../core/spinVision";
import type { Tier, TierStatus } from "../core/spinVision";
import { MiniBoard } from "./MiniBoard";

export function statusText({ tries, solved, passed }: TierStatus): string {
  if (passed) return "Passed";
  return tries ? `${solved} of the last ${tries} on the first try` : "Not tried yet";
}

export function SpinMenu({
  progress,
  onTier,
  onRush,
  onGuide,
}: {
  progress: Progress;
  onTier: (id: string) => void;
  onRush: () => void;
  /** Opens a page of the Learn tab, by its id. */
  onGuide: (id: string) => void;
}) {
  const top = best(progress, RUSH_ID, "score");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  const grid = (tiers: readonly Tier[]) => (
    <div className="module-grid">
      {tiers.map((tier) => (
        <button key={tier.id} className="module-card" onClick={() => onTier(tier.id)}>
          <MiniBoard rows={boardRows(boardFromRows(tier.puzzles[0].position.rows))} />
          <strong>{tier.title}</strong>
          <span>{tier.description}</span>
          <span>{statusText(tierStatus(progress, tier.id))}</span>
        </button>
      ))}
    </div>
  );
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
        {grid(TIERS.filter((t) => !isDonation(t)))}
        <div className="data-actions">
          <button className="button" onClick={() => onGuide("t-singles")}>T-spin singles and minis, and when to take one</button>
          <button className="button" onClick={() => onGuide("two-t-spins")}>Two T-spins from one build</button>
          <button className="button" onClick={() => onGuide("all-spins")}>Spins of the other pieces, shape by shape</button>
          <button className="button" onClick={() => onGuide("kicks")}>Kicks: how a piece gets in under a roof</button>
          <button className="button" onClick={() => onGuide("stack-plan")}>Planning your stack, and slots seen ahead</button>
        </div>
      </section>
      <section className="level-section" aria-labelledby="spin-donations">
        <div className="level-heading">
          <h2 id="spin-donations">Donations</h2>
          <p>
            Cover an open column with your own piece for a moment. The T-spin clears the whole cover, so the
            column is open again.
          </p>
        </div>
        {grid(TIERS.filter(isDonation))}
        <button className="button" onClick={() => onGuide("donations")}>The kinds of donation, and when they are worth it</button>
      </section>
    </main>
  );
}
