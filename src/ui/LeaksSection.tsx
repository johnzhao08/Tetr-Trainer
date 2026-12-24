import { ENOUGH, leakReport, leakText, suggestion } from "../core/coachHistory";
import type { CoachHistory, LeakTrend } from "../core/coachHistory";
import { inline } from "../core/coachSummary";
import { FACT_LABELS, tipFor } from "../core/coachText";
import type { Rank } from "../core/curriculum";
import type { Progress } from "../core/progress";
import type { Start } from "../core/skills";
import { Icon } from "./Icon";

/** The bars repeat the sentence above them, so screen readers skip them. */
function LeakRow({ leak, max }: { leak: LeakTrend; max: number }) {
  const bar = (value: number, name: string) => (
    <span className={name} style={{ width: `${(value / max) * 100}%` }} />
  );
  return (
    <li>
      {leakText(leak)}
      <div className="leak-bars" aria-hidden="true">
        {bar(leak.now, "leak-now")}
        {leak.before !== null && bar(leak.before, "leak-before")}
      </div>
    </li>
  );
}

function Leaks({ leaks, compared }: { leaks: LeakTrend[]; compared: boolean }) {
  const max = Math.max(...leaks.flatMap((l) => [l.now, l.before ?? 0]));
  return (
    <>
      {compared ? (
        <p className="leak-key">
          <span className="leak-now" /> Last 7 days <span className="leak-before" /> The 3 weeks before
        </p>
      ) : (
        <p className="step-note">
          There is no comparison yet: it needs {ENOUGH} checked pieces from the 3 weeks before, too.
        </p>
      )}
      <ul className="leak-list">
        {leaks.map((leak) => <LeakRow key={leak.kind} leak={leak} max={max} />)}
      </ul>
    </>
  );
}

/** The coach's findings of the last weeks, and one drill for the worst. */
export function LeaksSection({ history, progress, rank, now, onStart }: {
  history: CoachHistory;
  progress: Progress;
  rank: Rank;
  now: number;
  onStart: (start: Start) => void;
}) {
  const report = leakReport(history, now);
  const { judged, earlier, leaks } = report;
  const drill = suggestion(report, rank, progress);
  return (
    <section className="level-section" aria-labelledby="leaks-title">
      <div className="level-heading">
        <h2 id="leaks-title">Your leaks</h2>
        <p>What the coach finds most often in your drills, freeplay games and replays.</p>
      </div>
      {judged < ENOUGH ? (
        <p className="step-note">
          The coach needs {ENOUGH} checked pieces from the last 7 days. It has {judged} so far.
          Play a drill or open a replay of this week, and stay there until the coach has read it.
        </p>
      ) : leaks.length === 0 ? (
        <p>No clear leaks in the last {judged} pieces checked.</p>
      ) : (
        <Leaks leaks={leaks} compared={earlier >= ENOUGH} />
      )}
      {drill && (
        <>
          <p>
            {/* Some of the runs may be from a drill without hold. */}
            <strong>Your most common leak: {inline(FACT_LABELS[drill.kind])}.</strong> {tipFor(drill.kind, false)}
          </p>
          <button className="button primary" onClick={() => onStart(drill.start)}>
            Start {drill.skill.title}
            <Icon name="arrow" />
          </button>
        </>
      )}
    </section>
  );
}
