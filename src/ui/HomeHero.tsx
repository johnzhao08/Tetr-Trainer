import { estimateRank, recommendedStage, STAGES, stageStatus } from "../core/curriculum";
import { firstUnpassedDrill, recentSkill } from "../core/level";
import type { Progress } from "../core/progress";
import { DrillGates } from "./GateBars";
import { Icon } from "./Icon";

// The one thing to do next, plus the quickest way to just play.
export function HomeHero({
  progress,
  freeplayActive,
  due,
  onDrill,
  onFreeplay,
  onAllStages,
  onReview,
}: {
  progress: Progress;
  freeplayActive: boolean;
  due: number;
  onDrill: (id: string) => void;
  onFreeplay: () => void;
  onAllStages: () => void;
  onReview: () => void;
}) {
  const stage = recommendedStage(progress);
  const index = STAGES.indexOf(stage);
  const drill = firstUnpassedDrill(progress, stage);
  const skill = recentSkill(progress);
  const passed = STAGES.map((s) => stageStatus(progress, s).passed);
  return (
    <div className="home-hero">
      <section className="next-session" aria-labelledby="next-title">
        <h2 id="next-title">
          <span className="visually-hidden">Next session: </span>
          {drill.title}
        </h2>
        <ol className="stage-track" aria-label={`Stage ${index + 1} of ${STAGES.length}: ${stage.title}`}>
          {STAGES.map((s, i) => (
            <li
              key={s.id}
              className={passed[i] ? "passed" : i === index ? "current" : undefined}
              title={`${i + 1}. ${s.title}`}
            />
          ))}
        </ol>
        <p className="next-stage">
          Stage {index + 1} of {STAGES.length}: <strong>{stage.title}</strong>{" "}
          <span className="rank-band">{stage.rankBand}</span>
        </p>
        <p className="next-summary">{drill.summary}</p>
        <DrillGates
          stage={stage}
          drillId={drill.id}
          progress={progress}
          label={`What passes ${drill.title}`}
        />
        <div className="hero-actions">
          <button className="button primary large" onClick={() => onDrill(drill.id)}>
            Start {drill.title}
            <Icon name="arrow" />
          </button>
          <button className="button quiet large" onClick={onAllStages}>
            All stages
          </button>
        </div>
      </section>
      <div className="hero-side">
        <section className="freeplay-panel" aria-labelledby="freeplay-title">
          <h2 id="freeplay-title">Freeplay</h2>
          <p>Zero gravity and no score. Warm up, test handling, or add pressure and spar a bot.</p>
          <button className="button large" onClick={onFreeplay}>
            <Icon name="play" />
            {freeplayActive ? "Resume freeplay" : "Play freeplay"}
          </button>
        </section>
        <section className="status-panel" aria-label="Your status">
          <p>
            <span>Estimated rank</span>
            <strong>{skill ? estimateRank(skill) : "Not yet"}</strong>
          </p>
          <p>
            <span>Reviews due</span>
            {due > 0 ? (
              <button className="text-button due" onClick={onReview}>
                {due} due
              </button>
            ) : (
              <strong>None</strong>
            )}
          </p>
        </section>
      </div>
    </div>
  );
}
