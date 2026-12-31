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

const DOUBLES = ["hand", "setup-1", "setup-2", "setup-3"];
type Group = { id: string; title: string; tiers: readonly Tier[]; guides: readonly [id: string, title: string][] };
/** The tiers by what is spun. A tier in no list lands among the other spins. */
const GROUPS: readonly Group[] = [
  {
    id: "spin-doubles", title: "One T-spin double", tiers: TIERS.filter((t) => DOUBLES.includes(t.id)),
    guides: [["stack-plan", "Planning your stack"]],
  },
  {
    id: "spin-others", title: "Other spins and all clears",
    tiers: TIERS.filter((t) => !DOUBLES.includes(t.id) && !isDonation(t)),
    guides: [
      ["t-singles", "T-spin singles and minis"], ["two-t-spins", "Two T-spins from one build"],
      ["kicks", "Kicks that matter"], ["all-spins", "Spins of the other pieces"],
    ],
  },
  { id: "spin-donations", title: "Donations", tiers: TIERS.filter(isDonation), guides: [["donations", "The kinds of donation"]] },
];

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
  return (
    <main className="home-layout">
      <section className="next-up" aria-labelledby="spin-rush">
        <h2 id="spin-rush" ref={heading} tabIndex={-1}>Rush</h2>
        <p>{RUSH_MS / 60_000} minutes without hints, undo or retry. Harder as you go, over at {RUSH_MISSES} misses.</p>
        {top !== null && <p className="step-note">Best score: {top}</p>}
        <button className="button primary" onClick={onRush}>Start rush</button>
      </section>
      <p className="spin-calm">Or practise one kind without a clock. 8 of the last 10 on the first try is a pass.</p>
      {GROUPS.map(({ id, title, tiers, guides }) => (
        <section key={id} className="level-section" aria-labelledby={id}>
          <div className="level-heading">
            <h2 id={id}>{title}</h2>
            <p className="read-first">
              Read first:{" "}
              {guides.map(([guide, name]) => (
                <button key={guide} className="text-button guide-link" onClick={() => onGuide(guide)}>{name}</button>
              ))}
            </p>
          </div>
          <div className="module-grid">
            {tiers.map((tier) => {
              const status = tierStatus(progress, tier.id);
              return (
                <button key={tier.id} className="module-card" onClick={() => onTier(tier.id)}>
                  <MiniBoard rows={boardRows(boardFromRows(tier.puzzles[0].position.rows))} />
                  <strong>{tier.title}</strong>
                  <span>{tier.description}</span>
                  {status.tries > 0 && <span>{statusText(status)}</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
