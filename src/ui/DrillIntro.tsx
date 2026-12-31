import { useEffect, useRef } from "react";
import type { Rank, Stage } from "../core/curriculum";
import type { DrillDef } from "../core/drill";
import { coachable } from "../core/coachSummary";
import { constraintLines, endText } from "../core/drillView";
import { drillBest, drillGates } from "../core/drillLookup";
import { METRIC_INFO } from "../core/progress";
import { goalAims } from "../core/runGoals";
import { levelFor } from "../core/skills";
import type { Progress } from "../core/progress";
import { GateBars } from "./GateBars";
import { GuideLink } from "./GuideLink";
import { LeftToBeat, NO_MOMENTS } from "./HardMoments";
import { More } from "./More";

/** Before a drill: what to reach and Start, then the rules and tips. The title is in the header. */
export function DrillIntro({
  skill,
  def,
  stage,
  progress,
  active,
  bestKey,
  onStart,
  onGuide,
  rank = "B",
}: {
  /** The skill it was opened for. */
  skill?: string;
  def: DrillDef;
  /** Null for a drill outside the stages. */
  stage: Stage | null;
  progress: Progress;
  /** False while a dialog is open, so Enter does not start the drill. */
  active: boolean;
  /** Label of the best move key. */
  bestKey?: string;
  onStart: () => void;
  /** Opens the page that explains the drill. */
  onGuide?: (id: string) => void;
  rank?: Rank;
}) {
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (active) start.current?.focus();
  }, [active]);
  const ready = def.moments?.length !== 0;
  useEffect(() => {
    if (!active || !ready) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat) return;
      if (event.target instanceof Element && event.target.closest("button,a,input,select,textarea,summary"))
        return;
      onStart();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [active, ready, onStart]);
  const info = METRIC_INFO[def.primary];
  // Your own boards differ too much for one best.
  const best = def.moments ? null : drillBest(progress, def);
  const constraints = constraintLines(def);
  const found = levelFor(rank, progress, def.id, skill);
  const level = found?.skill.levels[found.index];
  const gates = level || !stage ? [] : drillGates(stage, def.id);
  const goal = def.moments
    ? "Make more attack and dig more garbage than you did then, or stay alive where you lost the round."
    : level ? `${level.goal}.`
    : gates.length > 0 && `${goalAims(gates).map((aim) => `${aim.label}: ${aim.goal}.`).join(" ")} ${
      gates[0].over === "best" ? "One run is enough." : `Averaged over your last ${gates[0].over.recent} runs.`}`;
  // What ends the drill is the title where there is no level to name.
  const facts = [
    ...(level || def.moments?.length ? [`${endText(def.end)}.`] : []),
    ...(best === null ? [] : [`${info.label}, your best: ${info.format(best)}.`]),
  ];
  return (
    <main className="drill-intro">
      <h2>
        {found && level
          ? `${found.skill.title === def.title ? "Level" : `${found.skill.title}, level`} ${found.index + 1} of ${found.skill.levels.length}: ${level.title}`
          : def.moments?.length ? <LeftToBeat moments={def.moments} /> : endText(def.end)}
      </h2>
      {goal && <p className="intro-goal">{goal}</p>}
      {facts.length > 0 && <p className="step-note">{facts.join(" ")}</p>}
      {ready ? (
        <p className="intro-start">
          <button ref={start} className="button primary large" onClick={onStart}>Start</button>
          <span className="step-note">or press Enter</span>
        </p>
      ) : (
        <p>{NO_MOMENTS}</p>
      )}
      {constraints.length > 0 && <Lines title="Rules" lines={constraints} />}
      <Lines title="Tips" lines={def.how} />
      <GuideLink def={def} onGuide={onGuide} />
      {bestKey && coachable(def) && (
        <p className="step-note">
          Stuck? Press <kbd>{bestKey}</kbd> while playing to see the best move. That run does not count toward your goals.
        </p>
      )}
      <div className="intro-more">
        <More title="Why this helps"><p>{def.why}</p></More>
        {!level && stage && <More title={`Goals of ${stage.title}`}><GateBars stage={stage} progress={progress} /></More>}
      </div>
    </main>
  );
}

const Lines = ({ title, lines }: { title: string; lines: readonly string[] }) => (
  <section>
    <h3>{title}</h3>
    <ul className="plain-list">
      {lines.map((line) => <li key={line}>{line}</li>)}
    </ul>
  </section>
);
