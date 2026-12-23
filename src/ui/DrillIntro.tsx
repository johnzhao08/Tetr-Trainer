import { useEffect, useRef } from "react";
import type { Rank, Stage } from "../core/curriculum";
import type { DrillDef } from "../core/drill";
import { coachable } from "../core/coachSummary";
import { constraintLines, endText } from "../core/drillView";
import { drillBest } from "../core/drillLookup";
import { METRIC_INFO } from "../core/progress";
import { levelFor } from "../core/skills";
import type { Progress } from "../core/progress";
import { GateBars } from "./GateBars";

export function DrillIntro({
  def,
  stage,
  progress,
  active,
  bestKey,
  onStart,
  rank = "B",
}: {
  def: DrillDef;
  stage: Stage;
  progress: Progress;
  /** False while a dialog is open, so Enter does not start the drill. */
  active: boolean;
  /** Label of the best move key. */
  bestKey?: string;
  onStart: () => void;
  rank?: Rank;
}) {
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (active) start.current?.focus();
  }, [active]);
  useEffect(() => {
    if (!active) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat) return;
      if (event.target instanceof Element && event.target.closest("button,a,input,select,textarea"))
        return;
      onStart();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [active, onStart]);
  const info = METRIC_INFO[def.primary];
  const personalBest = drillBest(progress, def);
  const constraints = constraintLines(def);
  const found = levelFor(rank, progress, def.id);
  const level = found?.skill.levels[found.index];
  return (
    <main className="drill-intro">
      <section aria-labelledby="drill-title">
        <h2 id="drill-title">{def.title}</h2>
        <p className="next-stage">
          {found && level ? (
            `${found.skill.title}, level ${found.index + 1} of ${found.skill.levels.length}: ${level.title}`
          ) : (
            <>{stage.title} <span className="rank-band">{stage.rankBand}</span></>
          )}
        </p>
        <p className="drill-why">{def.why}</p>
        <h3>How</h3>
        <ul className="plain-list">
          {def.how.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
        <h3>Objective</h3>
        <p>{endText(def.end)}. Your score is {info.label}.</p>
        {constraints.length > 0 && (
          <>
            <h3>Rules</h3>
            <ul className="plain-list">
              {constraints.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </>
        )}
        {bestKey && coachable(def) && (
          <p className="step-note">
            Stuck? Press <kbd>{bestKey}</kbd> while playing to see the best move.
            A run that uses it does not count toward your goals.
          </p>
        )}
        <p className="drill-best">
          Personal best {info.label}:{" "}
          <strong>
            {personalBest === null ? "none yet" : info.format(personalBest)}
          </strong>
        </p>
        <button ref={start} className="button primary large" onClick={onStart}>
          Start
        </button>
        <span className="step-note"> or press Enter</span>
      </section>
      <section aria-labelledby="gates-title">
        <h3 id="gates-title">{level ? "Goal to pass this level" : `Gates for ${stage.title}`}</h3>
        {level ? <p>{level.goal}.</p> : <GateBars stage={stage} progress={progress} />}
      </section>
    </main>
  );
}
