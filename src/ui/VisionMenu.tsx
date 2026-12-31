import { VISION_KINDS, VISION_PROMPT } from "../core/vision";
import { best, METRIC_INFO } from "../core/progress";
import type { Progress } from "../core/progress";
import { drillIdOf, PRACTICE_QUESTIONS, STORM_MS } from "../core/visionRun";
import type { VisionMode } from "../core/visionRun";
import { Icon } from "./Icon";

const bestOf = (progress: Progress, mode: VisionMode) =>
  best(progress, drillIdOf(mode), "score", { completedOnly: true });
const LONG = [["streak", "streak"], ["storm", "storm"]] as const;

export function VisionMenu({
  progress,
  onStart,
}: {
  progress: Progress;
  onStart: (mode: VisionMode) => void;
}) {
  const bests = LONG.flatMap(([mode, name]) => {
    const score = bestOf(progress, mode);
    return score === null ? [] : [`${name} ${score}`];
  });
  return (
    <main className="home-layout">
      <section className="next-up" aria-labelledby="vision-modes">
        <h2 id="vision-modes">See the spin before you build it</h2>
        <p>
          Streak: answer until your first mistake. Storm: {STORM_MS / 60000} minutes, and a wrong answer costs 10
          seconds.
        </p>
        {bests.length > 0 && <p className="step-note">Best {METRIC_INFO.score.label}: {bests.join(", ")}</p>}
        <div className="board-actions">
          <button className="button primary" onClick={() => onStart("streak")}>Start streak</button>
          <button className="button" onClick={() => onStart("storm")}>Start storm</button>
        </div>
      </section>
      <section className="level-section" aria-labelledby="vision-practice">
        <div className="level-heading">
          <h2 id="vision-practice">Practise one question type</h2>
          <p>{PRACTICE_QUESTIONS} questions each.</p>
        </div>
        <ul className="skill-list">
          {VISION_KINDS.map((kind) => {
            const score = bestOf(progress, `practice:${kind}`);
            return (
              <li key={kind}>
                <button className="skill-row one-line" onClick={() => onStart(`practice:${kind}`)}>
                  <strong>{VISION_PROMPT[kind]}</strong>
                  <span>{score !== null && `Best ${METRIC_INFO.score.label}: ${score}`}</span>
                  <Icon name="arrow" />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
