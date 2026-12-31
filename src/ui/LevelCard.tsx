import { RANK_BENCHMARKS, estimateRank } from "../core/curriculum";
import { recentSkill } from "../core/level";
import { METRIC_INFO } from "../core/progress";
import type { Progress } from "../core/progress";
import { More } from "./More";

const { pps, app } = METRIC_INFO;

export function LevelCard({ progress }: { progress: Progress }) {
  const skill = recentSkill(progress);
  const rank = skill && estimateRank(skill);
  const typical = RANK_BENCHMARKS.find((b) => b.rank === rank);
  return (
    <section className="level-section" aria-labelledby="level-title">
      <div className="level-heading">
        <h2 id="level-title">Your level</h2>
      </div>
      {skill && rank ? (
        <div className="level-summary">
          <p className="level-rank">{rank}</p>
          <p className="level-detail">
            {pps.format(skill.pps)} pieces per second and {app.format(skill.app)} attack per piece
            in your last {skill.runs === 1 ? "run" : `${skill.runs} runs`}.
            {typical && ` ${rank} players: ${typical.pps} and ${typical.app}.`}
          </p>
        </div>
      ) : (
        <p className="step-note">Play a few drills to get a rank estimate.</p>
      )}
      <More title="What moves you up">
        <p>Below the median rank, attack per piece (APP) matters most. From SS on, speed (PPS) does.</p>
        <p><strong>PPS.</strong> {pps.explain}</p>
        <p><strong>APP.</strong> {app.explain}</p>
      </More>
    </section>
  );
}
