import { STAGES } from "../core/curriculum";
import type { Stage } from "../core/curriculum";
import type { DrillDef } from "../core/drill";
import { drillBest } from "../core/drillLookup";
import { DECISION_SET, DECISIONS } from "../core/decisions";
import { best, METRIC_INFO } from "../core/progress";
import type { Progress } from "../core/progress";
import { lessonStatus } from "../core/lesson";
import { LESSONS, STAGE_LESSONS } from "../core/lessons";

function bestText(progress: Progress, drill: DrillDef): string {
  const value = drillBest(progress, drill);
  const info = METRIC_INFO[drill.primary];
  return value === null
    ? "Not completed yet"
    : `Best ${info.label}: ${info.format(value)}`;
}

function visionBestText(progress: Progress): string {
  const value = best(progress, "vision:storm", "score", { completedOnly: true });
  return value === null
    ? "Storm: not played yet"
    : `Best storm score: ${value}`;
}

function decisionText(progress: Progress): string {
  const value = best(progress, `decision:${DECISION_SET}`, "accuracy");
  return value === null
    ? `${DECISIONS.length} scenarios`
    : `Best ${METRIC_INFO.accuracy.label}: ${METRIC_INFO.accuracy.format(value)}`;
}

// The older drills, grouped by stage. All of them stay open to play.
export function StageList({
  progress,
  onDrill,
  onVision,
  onLesson,
  onHandling,
  onDecision,
}: {
  progress: Progress;
  onDrill: (id: string) => void;
  onVision: () => void;
  onLesson: (id: string) => void;
  onHandling: () => void;
  onDecision: () => void;
}) {
  return (
      <ul className="stage-list">
        {STAGES.map((stage) => (
          <StageItem
            key={stage.id}
            stage={stage}
            progress={progress}
            onDrill={onDrill}
            onVision={onVision}
            onLesson={onLesson}
            onHandling={onHandling}
            onDecision={onDecision}
          />
        ))}
      </ul>
  );
}

function StageItem({
  stage,
  progress,
  onDrill,
  onVision,
  onLesson,
  onHandling,
  onDecision,
}: {
  stage: Stage;
  progress: Progress;
  onDrill: (id: string) => void;
  onVision: () => void;
  onLesson: (id: string) => void;
  onHandling: () => void;
  onDecision: () => void;
}) {
  const lessons = LESSONS.filter((l) => STAGE_LESSONS[stage.id]?.includes(l.id));
  return (
    <li>
      <section className="stage">
        <h3>{stage.title}</h3>
        <p className="stage-focus">{stage.focus}</p>
        <div className="drill-cards">
          {stage.drills.map((drill) => (
            <button
              key={drill.id}
              className="drill-card"
              onClick={() => onDrill(drill.id)}
            >
              <strong>{drill.title}</strong>
              <span>{drill.summary}</span>
              <span className="drill-card-best">{bestText(progress, drill)}</span>
            </button>
          ))}
          {stage.id === "tsd" && (
            <button className="drill-card" onClick={onVision}>
              <strong>T-spin vision</strong>
              <span>
                Spot slots, rule out dead boards and forecast what the next
                pieces build.
              </span>
              <span className="drill-card-best">
                {visionBestText(progress)}
              </span>
            </button>
          )}
          {stage.id === "b2b" && (
            <button className="drill-card" onClick={onDecision}>
              <strong>Break or keep? (simulated)</strong>
              <span>
                Simulated decision drill: positions are generated and scored by
                simulating both choices against a scripted opponent. They are practice
                for reading the situation, not rules.
              </span>
              <span className="drill-card-best">{decisionText(progress)}</span>
            </button>
          )}
          {stage.id === "controls" && (
            <button className="drill-card" onClick={onHandling}>
              <strong>Handling setup</strong>
              <span>
                Set ARR 0, then find the lowest DAS where finesse holds.
              </span>
              <span className="drill-card-best">6 short runs</span>
            </button>
          )}
        </div>
        {lessons.length > 0 && (
          <>
            <h3 className="stage-subhead">Structures</h3>
            <div className="drill-cards">
              {lessons.map((lesson) => {
                const { count, complete } = lessonStatus(progress, lesson);
                return (
                  <button
                    key={lesson.id}
                    className="drill-card"
                    onClick={() => onLesson(lesson.id)}
                  >
                    <strong>{lesson.title}</strong>
                    <span>{lesson.summary}</span>
                    <span className="drill-card-best">
                      {complete ? "Complete" : `${count} of ${lesson.steps.length} steps`}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>
    </li>
  );
}
