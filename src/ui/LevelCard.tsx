import { RANK_BENCHMARKS, estimateRank } from "../core/curriculum";
import { recentSkill } from "../core/level";
import { METRIC_INFO } from "../core/progress";
import type { Progress } from "../core/progress";

export function LevelCard({ progress }: { progress: Progress }) {
  const skill = recentSkill(progress);
  const rank = skill ? estimateRank(skill) : null;
  const target = rank ? RANK_BENCHMARKS.find((b) => b.rank === rank) : null;
  return (
    <section className="level-card" aria-labelledby="level-title">
      <h2 id="level-title">Your level</h2>
      {skill && rank ? (
        <div className="level-summary">
          <p className="level-rank">{rank}</p>
          <p className="level-detail">
            Estimated from {METRIC_INFO.pps.format(skill.pps)} PPS and{" "}
            {METRIC_INFO.app.format(skill.app)} APP over your last {skill.runs}{" "}
            {skill.runs === 1 ? "run" : "runs"}
            {target && ` (rank ${rank} averages ${target.pps} PPS, ${target.app} APP)`}.
          </p>
        </div>
      ) : (
        <p className="level-detail">Play a few drills to get a rank estimate.</p>
      )}
      <p className="level-detail dials">
        Two dials move you up: efficiency (APP) matters most below the median
        rank, and speed (PPS) matters most from SS upward.
      </p>
      <details className="metric-help">
        <summary>What do PPS and APP mean?</summary>
        <p>
          <strong>PPS.</strong> {METRIC_INFO.pps.explain}
        </p>
        <p>
          <strong>APP.</strong> {METRIC_INFO.app.explain}
        </p>
      </details>
    </section>
  );
}
