// What a finished run means for the skills.
import type { Rank } from "../core/curriculum";
import { sessionsFor } from "../core/progress";
import type { MetricId, Progress } from "../core/progress";
import { nextRank, RANK_NUMBERS } from "../core/rankGoals";
import { levelFor, skillsFor, skillStatus, startFor, weakestArea } from "../core/skills";
import type { Start } from "../core/skills";
import { levelRows } from "./skillText";

/** The level the newest run of this drill belongs to, or null for other drills. */
export function skillRun(rank: Rank, progress: Progress, drillId: string) {
  const run = sessionsFor(progress, drillId)[0];
  const before: Progress = {
    ...progress,
    sessions: progress.sessions.filter((s) => s !== run),
    passes: progress.passes?.filter((p) => p.run !== run?.id),
  };
  const found = levelFor(rank, before, drillId);
  if (!found) return null;
  const { skill, index } = found;
  const level = skill.levels[index];
  const was = skillStatus(skill, before).levels;
  const { levels, current, done } = skillStatus(skill, progress);
  // One run can pass two levels, such as two times for 40 lines.
  const news = levels.flatMap((l, i) => (l.passed && !was[i].passed ? [i + 1] : []));
  const now = levelRows(level, levels[index], progress).map((r) => r.text).join(". ");
  const after = done ? null : skill.levels[current];
  return {
    line: `${skill.title}, level ${index + 1} of ${skill.levels.length}. Goal: ${level.goal}. ${now}.`,
    passed: news.length
      ? `Level${news.length > 1 ? "s" : ""} ${news.join(", ").replace(/, (?=\d$)/, " and ")} passed. ${after
        // "At speed" reads on as "at speed"; a rank name keeps its capitals.
        ? `Next: ${after.title.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}.`
        : `${skill.title} is done.`}`
      : null,
    next: levels[index].passed && after ? startFor(after, progress) : null,
  };
}

const percent = (n: number) => `${Math.round(n * 100)}%`;

type Compare = [name: string, line: (you: number, them: number, rank: Rank) => string];
const COMPARE: Partial<Record<MetricId, Compare>> = {
  lastingHoles: ["Lasting holes", (a, b, r) => `You left ${a.toFixed(1)} per 100 pieces, ${r} players leave ${b}.`],
  wastedT: ["T pieces", (a, b, r) => `You wasted ${percent(a)}, ${r} players waste ${percent(b)}.`],
  digPerPiece: ["Digging", (a, b, r) => `You dug ${a.toFixed(2)} garbage lines per piece, ${r} players dig ${b}.`],
  plainClears: ["Plain clears", (a, b, r) => `${percent(a)} of your clears were plain, for ${r} players it is ${percent(b)}.`],
  best7: ["Spikes", (a, b, r) => `Your best 7 pieces made ${a} lines of attack, ${r} players make ${b}.`],
  app: ["Attack", (a, b, r) => `You made ${a.toFixed(2)} lines of attack per piece, ${r} players make ${b}.`],
};

export function WeakestArea({
  rank,
  progress,
  metrics,
  onStart,
}: {
  rank: Rank;
  progress: Progress;
  metrics: Partial<Record<MetricId, number>>;
  onStart?: (start: Start) => void;
}) {
  const next = nextRank(rank);
  const skill = skillsFor(rank).find((s) => s.id === weakestArea(metrics, rank));
  if (!skill) return <p>You reached every {next} number this match measured.</p>;
  const match = skill.levels[2];
  if (!("gates" in match)) return null;
  const metric = match.gates[0].metric;
  const [name, line] = COMPARE[metric]!;
  const them = RANK_NUMBERS.find((n) => n.rank === next)![metric as keyof typeof COMPARE & "app"];
  const level = skill.levels[skillStatus(skill, progress).current];
  return (
    <>
      <p>Furthest from {next}: {name}. {line(metrics[metric]!, them, next)}</p>
      {onStart && (
        <button className="button" onClick={() => onStart(startFor(level, progress))}>
          Practise {skill.title}
        </button>
      )}
    </>
  );
}
