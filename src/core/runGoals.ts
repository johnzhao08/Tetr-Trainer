// What the results screen says first: this run beside its goals, and the one
// mistake to work on. Everything else there waits behind a click.
import type { Summary } from "./coachSummary";
import { betterOf, evaluateGate, gateValue, gateValues, METRIC_INFO } from "./progress";
import type { Gate, MetricId, Progress } from "./progress";
import type { Verdict } from "./verdict";

export type GoalRow = { label: string; run: string; goal: string; met: boolean };

/** "2.0" reads as "2" and "79.0%" as "79%"; digits that say something stay. */
const short = (text: string) => text.replace(/(\.\d*?)0+(?=\D*$)/, "$1").replace(/\.(?=\D*$)/, "");
const format = (metric: MetricId, n: number) => short(METRIC_INFO[metric].format(n));

export type RunResult = {
  metrics: Partial<Record<MetricId, number>>;
  /** Played to the end. */
  done: boolean;
  /** Undo or the best move was used, so it counts toward nothing. */
  assisted: boolean;
};
/** The rules of the drill a goal wants kept, where this run broke one. */
const broken = (gate: Gate, { metrics }: RunResult) => (gate.requireZero ?? []).filter((id) => metrics[id] !== 0);

function goalRow(gate: Gate, run: RunResult): GoalRow {
  const { metric, target, minPps } = gate;
  const { metrics, done, assisted } = run;
  const higher = betterOf(metric, gate.better) === "higher";
  const row = { label: METRIC_INFO[metric].label, goal: `${format(metric, target)} or ${higher ? "more" : "less"}` };
  const counted = gateValue(gate, { completed: done, metrics, ...(assisted && { assisted }) });
  if (!done && counted !== null && counted === gate.failedAs)
    return { ...row, run: `failed, counts as ${format(metric, counted)}`, met: false };
  const value = metrics[metric];
  if (value === undefined) return { ...row, run: "not measured", met: false };
  if (!done && metric === "timeMs") return { ...row, run: "not finished", met: false };
  // The same tolerance as the goals themselves have.
  const eps = 1e-9 * Math.max(1, Math.abs(target));
  const reached = higher ? value >= target - eps : value <= target + eps;
  const text = format(metric, value);
  const tooSlow = minPps !== undefined && !((metrics.pps ?? 0) >= minPps);
  const says = !reached && text === format(metric, target) ? `just ${higher ? "under" : "over"} ${text}` : text;
  return { ...row, run: tooSlow ? `${says}, too slow` : says, met: reached && counted !== null };
}

/**
 * One row for each number the goals ask for. Whether a match was won is what
 * the title of the screen says.
 */
export function goalRows(gates: readonly Gate[], run: RunResult): GoalRow[] {
  const shown = gates.filter((g) => g.metric !== "win");
  const minPps = shown.find((g) => g.minPps !== undefined)?.minPps;
  return [
    ...shown.map((gate) => goalRow(gate, run)),
    ...[...new Set(shown.flatMap((gate) => broken(gate, run)))].map((id) => ({
      label: METRIC_INFO[id].label,
      run: run.metrics[id] === undefined ? "not measured" : format(id, run.metrics[id]),
      goal: "none",
      met: false,
    })),
    // Slower runs are left out of the average, with no rounding.
    ...(minPps === undefined ? [] : [{
      ...goalRow({ drillId: "", metric: "pps", target: minPps, over: "best" }, { ...run, done: true }),
      met: !run.assisted && (run.metrics.pps ?? 0) >= minPps,
    }]),
  ];
}

/** What each goal asks for, before there is a run to set beside it. */
export function goalAims(gates: readonly Gate[]) {
  const rows = goalRows(gates, { metrics: {}, done: false, assisted: false }).map(({ label, goal }) => ({ label, goal }));
  // To win one match is how a match ends already.
  return [...rows, ...gates.flatMap(({ metric, target, over }) => (metric !== "win" || over === "best" ? []
    : { label: "Matches won", goal: `${Math.round(target * over.recent)} of your last ${over.recent}` }))];
}

/** The same in sentences, and how many runs each goal takes. */
export function goalText(gates: readonly Gate[]): string {
  const runs = ({ over }: Gate) => (over === "best" ? "One run is enough." : `Averaged over your last ${over.recent} runs.`);
  return [...new Set(gates.map(runs))].map((span) =>
    [...goalAims(gates.filter((g) => runs(g) === span)).map(({ label, goal }) => `${label}: ${goal}.`), span].join(" ")).join(" ");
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
