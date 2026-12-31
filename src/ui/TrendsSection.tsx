import { METRIC_INFO } from "../core/progress";
import type { Progress } from "../core/progress";
import { trendSeries, weekPositions } from "../core/trends";
import type { WeekPoint } from "../core/trends";
import { More } from "./More";

const W = 280;
const H = 90;
const PAD = 8;

// Inline SVG line chart. The data is repeated as text in the table beneath.
function LineChart({
  points,
  pick,
  label,
  format,
}: {
  points: readonly WeekPoint[];
  pick: (p: WeekPoint) => number;
  label: string;
  format: (n: number) => string;
}) {
  const values = points.map(pick);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const xs = weekPositions(points, W, PAD);
  const x = (i: number) => xs[i];
  const y = (v: number) => H - PAD - ((v - lo) / span) * (H - 2 * PAD);
  const first = points[0];
  const last = points[points.length - 1];
  const summary =
    points.length === 1
      ? `${label}: ${format(values[0])} in week ${first.week}.`
      : `${label} by week, ${first.week} to ${last.week}: from ${format(values[0])} to ${format(values[values.length - 1])}, low ${format(lo)}, high ${format(hi)}.`;
  return (
    <figure className="trend-chart">
      <figcaption>
        {label} <span>{format(values[values.length - 1])} latest</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
        />
        {values.map((v, i) => (
          <circle key={points[i].week} cx={x(i)} cy={y(v)} r="3" fill="var(--accent)" />
        ))}
      </svg>
    </figure>
  );
}

function Trend({ title, points }: { title: string; points: readonly WeekPoint[] }) {
  return (
    <div className="trend-group">
      <h3>{title}</h3>
      <div className="trend-charts">
        <LineChart points={points} pick={(p) => p.app} label="Attack per piece" format={METRIC_INFO.app.format} />
        <LineChart points={points} pick={(p) => p.pps} label="Pieces per second" format={METRIC_INFO.pps.format} />
      </div>
    </div>
  );
}

function WeekTable({ title, points }: { title: string; points: readonly WeekPoint[] }) {
  return (
    <table>
      <caption>{title}</caption>
      <thead>
        <tr>
          {["Week", "Games", "APP", "PPS", "Est. rank"].map((name) => <th key={name} scope="col">{name}</th>)}
        </tr>
      </thead>
      <tbody>
        {points.map((p) => (
          <tr key={p.week}>
            <th scope="row">{p.week}</th>
            <td>{p.count}</td>
            <td>{METRIC_INFO.app.format(p.app)}</td>
            <td>{METRIC_INFO.pps.format(p.pps)}</td>
            <td>{p.rank}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Weekly averages; nothing before the first game. */
export function TrendsSection({ progress }: { progress: Progress }) {
  const { freeplay, drills } = trendSeries(progress);
  const series = [{ title: "Freeplay", points: freeplay }, { title: "Drills", points: drills }].filter((s) => s.points.length > 0);
  if (!series.length) return null;
  return (
    <section className="level-section" aria-labelledby="trends-title">
      <div className="level-heading">
        <h2 id="trends-title">Your trends</h2>
        <p>Averages by week.{!freeplay.length && " Turn on saving in freeplay to compare it here."}</p>
      </div>
      <div className="trend-grid">
        {series.map((s) => <Trend key={s.title} {...s} />)}
      </div>
      <More title="Numbers by week">
        <div className="trend-table">{series.map((s) => <WeekTable key={s.title} {...s} />)}</div>
      </More>
    </section>
  );
}
