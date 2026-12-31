// What the results screen says first: this run beside its goals, and the one
// mistake to work on. Everything else there waits behind a click.
import type { Summary } from "./coachSummary";
import { betterOf, evaluateGate, gateValues, METRIC_INFO } from "./progress";
import type { Gate, MetricId, Progress } from "./progress";
import type { Verdict } from "./verdict";

export type GoalRow = { label: string; run: string; goal: string; met: boolean };

/** "2.0" reads as "2" and "79.0%" as "79%"; digits that say something stay. */
const short = (text: string) => text.replace(/(\.\d*?)0+(?=\D*$)/, "$1").replace(/\.(?=\D*$)/, "");
const format = (metric: MetricId, n: number) => short(METRIC_INFO[metric].format(n));

type Metrics = Partial<Record<MetricId, number>>;
/** The rules of the drill a goal wants kept, where this run broke one. */
const broken = (gate: Gate, metrics: Metrics) => (gate.requireZero ?? []).filter((id) => metrics[id] !== 0);

function goalRow(gate: Gate, metrics: Metrics, done: boolean): GoalRow {
  const { metric, target, failedAs } = gate;
  const higher = betterOf(metric, gate.better) === "higher";
  const row = { label: METRIC_INFO[metric].label, goal: `${format(metric, target)} or ${higher ? "more" : "less"}` };
  if (!done && failedAs !== undefined)
    return { ...row, run: `failed, counts as ${format(metric, failedAs)}`, met: false };
  const value = metrics[metric];
  if (value === undefined) return { ...row, run: "not measured", met: false };
  if (!done && metric === "timeMs") return { ...row, run: "not finished", met: false };
  // The same tolerance as the goals themselves have.
  const eps = 1e-9 * Math.max(1, Math.abs(target));
  const reached = higher ? value >= target - eps : value <= target + eps;
  const text = format(metric, value);
  const looksMet = !reached && text === format(metric, target);
  // The same runs count here as in `gateValues`.
  const counts = (done || !!gate.countLosses) && !broken(gate, metrics).length;
  return { ...row, run: looksMet ? `just ${higher ? "under" : "over"} ${text}` : text, met: reached && counts };
}

/**
 * One row for each number the goals ask for; `done` when the run was finished.
 * Whether a match was won is what the title of the screen says.
 */
export function goalRows(gates: readonly Gate[], metrics: Metrics, done: boolean): GoalRow[] {
  const shown = gates.filter((g) => g.metric !== "win");
  const minPps = shown.find((g) => g.minPps !== undefined)?.minPps;
  return [
    ...shown.map((gate) => goalRow(gate, metrics, done)),
    ...[...new Set(shown.flatMap((gate) => broken(gate, metrics)))].map((id) => ({
      label: METRIC_INFO[id].label,
      run: metrics[id] === undefined ? "not measured" : format(id, metrics[id]),
      goal: "none",
      met: false,
    })),
    // Slower runs are left out of the average.
    ...(minPps === undefined ? [] : [goalRow({ drillId: "", metric: "pps", target: minPps, over: "best" }, metrics, true)]),
  ];
}

/** How far along the goals are over several runs, or the best run so far. Gates of one level share their span. */
export function spanLine(gates: readonly Gate[], progress: Progress): string | null {
  if (!gates.length) return null;
  const [{ metric, over, target }] = gates;
  const values = gates.map((g) => ({ metric: g.metric, value: evaluateGate(progress, g).value }));
  const known = values.flatMap(({ metric, value }) => (value === null ? [] : format(metric, value)));
  if (over === "best") {
    // "Win one" is what the level is called already.
    return known.length && metric !== "win" ? `Your best: ${known.join(" and ")}.` : null;
  }
  const { recent } = over;
  const played = Math.min(recent, ...gates.map((g) => gateValues(progress, g).length));
  if (metric === "win") {
    const { value } = values[0];
    const so = value === null ? `${played} played` : `You won ${Math.round(value * recent)}`;
    return `Goal: win ${Math.round(target * recent)} of your last ${recent} matches. ${so}.`;
  }
  return played < recent
    ? `The goal is an average of ${recent} runs: ${played} played.`
    : `Average of your last ${recent} runs: ${known.join(" and ")}.`;
}

/** The worst case of what went wrong most often, and how often that was. */
export function fixNext({ leaks, moments }: Pick<Summary, "leaks" | "moments">): { moment: Verdict; count: number } | null {
  for (const { kind, count } of leaks) {
    const [moment] = moments.filter((m) => m.facts[0].kind === kind).sort((a, b) => b.loss - a.loss);
    if (moment) return { moment, count };
  }
  return null;
}
