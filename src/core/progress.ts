import { parseReplay, REPLAYS_KEPT } from "./replayFormat";
import type { Replay } from "./replayFormat";

export type MetricId =
  | "pps"
  | "app"
  | "apm"
  | "finesse"
  | "kpp"
  | "piecesPerGarbage"
  | "garbageShare"
  | "earlyDoubles"
  | "digEfficiency"
  | "holesPer100"
  | "maxB2b"
  | "timeMs"
  | "pieces"
  | "lines"
  | "attack"
  | "tsdRate"
  | "structureCount"
  | "violations"
  | "cancelled"
  | "win"
  | "b2bBreaks"
  | "score"
  | "accuracy"
  | "recognitionMs"
  | "vsPro"
  | "proAttack"
  | "attack7"
  | "wastedT"
  | "plainClears"
  | "lastingHoles"
  | "best7"
  | "digPerPiece"
  | "slow10Ms"
  | "wastedKeys";
export type SessionRecord = {
  id: string;
  drillId: string;
  endedAt: number;
  durationMs: number;
  completed: boolean;
  /** The best move, undo or retry was used, so the run counts toward nothing. */
  assisted?: true;
  /** Kept as a best only: the runs that came after it are gone. */
  old?: true;
  metrics: Partial<Record<MetricId, number>>;
  /** Drill runs only; kept for the newest REPLAYS_KEPT sessions. */
  replay?: Replay;
};
/** A skill level that was met with the goals of `rank`, and by which run. */
export type Pass = { level: string; rank: string; run: string };
export type Progress = { version: 1; sessions: SessionRecord[]; passes?: Pass[] };

const fixed = (digits: number) => (n: number) => n.toFixed(digits);
// Ratios (finesse, garbageShare, accuracy, tsdRate) are stored as fractions 0..1.
const percent = (n: number) => `${(n * 100).toFixed(1)}%`;
const whole = (n: number) => String(Math.round(n));
function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 10));
  const cs = total % 100;
  const sec = Math.floor(total / 100) % 60;
  const min = Math.floor(total / 6000);
  return `${min}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export const METRIC_INFO: Record<
  MetricId,
  {
    label: string;
    better: "higher" | "lower";
    format: (n: number) => string;
    /** Plain-language meaning, with rank context where it helps. */
    explain: string;
  }
> = {
  pps: {
    label: "PPS",
    better: "higher",
    format: fixed(2),
    explain:
      "Pieces placed per second: your speed. The median ranked player (A) is near 1.3 PPS and X+ near 3.5. Below the median, efficiency matters more than speed; from SS (about 2.0 PPS) upward, speed becomes the bigger lever.",
  },
  app: {
    label: "APP",
    better: "higher",
    format: fixed(2),
    explain:
      "Attack per piece: how much garbage each piece sends, a measure of efficiency. The A median is about 0.38 and X+ about 0.87. Below the median, raising APP moves your rank the most.",
  },
  apm: {
    label: "APM",
    better: "higher",
    format: fixed(1),
    explain:
      "Attack per minute, equal to APP x PPS x 60. It mixes efficiency and speed, and rises about 27-fold from D (about 7) to X+ (about 180).",
  },
  finesse: {
    label: "Finesse",
    better: "higher",
    format: percent,
    explain:
      "Share of pieces placed with the fewest key presses. About a third of D players are perfect, two thirds at A and 97-99% at X. It is cheap to improve and nearly mandatory higher up.",
  },
  kpp: {
    label: "KPP",
    better: "lower",
    format: fixed(2),
    explain:
      "Key presses per piece. Lower is better: fewer presses means cleaner finesse and more time to think.",
  },
  piecesPerGarbage: {
    label: "Pieces per garbage line",
    better: "lower",
    format: fixed(2),
    explain:
      "Pieces used per garbage line cleared. Lower is better: it shows how efficiently you dig. Digging efficiency quadruples from D to U, then flattens.",
  },
  garbageShare: {
    label: "Garbage share",
    better: "higher",
    format: percent,
    explain:
      "Share of cleared lines that were garbage. Higher means more of your clears went into digging.",
  },
  holesPer100: {
    label: "Holes per 100",
    better: "lower",
    format: fixed(1),
    explain:
      "Covered cells that no piece can reach any more, per 100 pieces. Lower is better: every one slows later placements.",
  },
  maxB2b: {
    label: "Max B2B",
    better: "higher",
    format: whole,
    explain:
      "Longest back-to-back chain reached. Quads and spin clears keep it alive and add bonus attack.",
  },
  timeMs: {
    label: "Time",
    better: "lower",
    format: clock,
    explain:
      "How long the drill took. For sprints, lower is better. Median 40-line times barely move from C to A (about 80 s), then fall to 18 s at X+, so pure speed pays little below the median.",
  },
  pieces: {
    label: "Pieces",
    better: "higher",
    format: whole,
    explain: "Pieces placed.",
  },
  lines: {
    label: "Lines",
    better: "higher",
    format: whole,
    explain: "Lines cleared.",
  },
  attack: {
    label: "Attack",
    better: "higher",
    format: whole,
    explain: "Total garbage lines your clears sent. APP is this divided by pieces.",
  },
  tsdRate: {
    label: "TSD rate",
    better: "higher",
    format: percent,
    explain:
      "T-spin doubles per bag of 7 pieces. A value near 100% is about one TSD per bag.",
  },
  // No drill records this now. Kept so saved results of the removed structure
  // runs still load and import.
  structureCount: {
    label: "Structures",
    better: "higher",
    format: whole,
    explain:
      "Complete structures built and fired in the drill: the setup cue followed by its landing.",
  },
  violations: {
    label: "Rule breaks",
    better: "lower",
    format: whole,
    explain:
      "How often you broke a rule of the drill, such as using hold in a no-hold drill or clearing fewer than four lines in a quad-only drill.",
  },
  score: {
    label: "Score",
    better: "higher",
    format: whole,
    explain: "The drill's headline number: its primary metric.",
  },
  cancelled: {
    label: "Cancelled",
    better: "higher",
    format: whole,
    explain:
      "Incoming garbage lines your attacks cancelled before they landed. Higher means you defended more.",
  },
  win: {
    label: "Win",
    better: "higher",
    format: whole,
    explain: "1 if you knocked the opponent out, otherwise 0.",
  },
  b2bBreaks: {
    label: "B2B breaks",
    better: "lower",
    format: whole,
    explain:
      "Times a live back-to-back chain was broken by a clear that was neither a quad nor a spin. All-Mini+ makes S, Z, L, J and I spins count, so digging does not have to break it.",
  },
  earlyDoubles: {
    label: "Early garbage doubles",
    better: "higher",
    format: whole,
    explain:
      "Garbage lines cleared with doubles early in a dig, before the stack gets tall. Hard Drop's downstacking guide says to take garbage in doubles early: it opens the stack while keeping it flat and controlled. Higher is better.",
  },
  digEfficiency: {
    label: "Dig efficiency",
    better: "higher",
    format: fixed(2),
    explain:
      "(Lines sent + garbage lines dug) divided by lines built. Hard Drop's downstacking guide treats efficient digging as getting more out of each piece you place: dig the garbage while still sending attack. Higher is better.",
  },
  accuracy: {
    label: "Accuracy",
    better: "higher",
    format: percent,
    explain: "Share of questions answered correctly.",
  },
  recognitionMs: {
    label: "Recognition time",
    better: "lower",
    format: (n) => `${(n / 1000).toFixed(2)} s`,
    explain: "Average time from seeing a board to answering.",
  },
  vsPro: {
    label: "Pieces vs pro",
    better: "lower",
    format: (n) => `${n.toFixed(2)}x`,
    explain:
      "Your pieces divided by the pieces the pro used from the same board. 1.00x matches the pro, and lower is better.",
  },
  proAttack: {
    label: "Attack vs pro",
    better: "higher",
    format: percent,
    explain:
      "Your attack as a share of what the pro sent from the same board. 100% matches the pro.",
  },
  attack7: {
    label: "Attack in 7 pieces",
    better: "higher",
    format: whole,
    explain:
      "Lines of attack your first 7 pieces made, including lines that cancelled incoming garbage.",
  },
  wastedT: {
    label: "Wasted T",
    better: "lower",
    format: percent,
    explain:
      "Share of T pieces placed without a spin that clears lines. B players waste 93% of their T pieces, X+ players 41%.",
  },
  plainClears: {
    label: "Plain clears",
    better: "lower",
    format: percent,
    explain:
      "Share of line clears that are singles, doubles or triples without a spin. It is 85% for B players and 38% for X+.",
  },
  lastingHoles: {
    label: "Lasting holes per 100",
    better: "lower",
    format: fixed(1),
    explain:
      "How much each piece raised the number of holes on the board, if it stayed up for the next 14 pieces. Per 100 pieces. In matches B players leave 1.6 and X+ players 0.4. Without garbage on the board it is 1.7 to 3.3, whatever the rank.",
  },
  best7: {
    label: "Best 7 pieces",
    better: "higher",
    format: whole,
    explain:
      "Most attack made by any 7 pieces in a row, counting what cancels garbage. In real rounds the best is about 9 lines at B rank and 20 at X+.",
  },
  digPerPiece: {
    label: "Dug per piece",
    better: "higher",
    format: fixed(2),
    explain:
      "Garbage lines cleared per piece. In matches B players dig 0.10 and X+ players 0.18.",
  },
  slow10Ms: {
    label: "Slowest 10 pieces",
    better: "lower",
    format: (n) => `${(n / 1000).toFixed(1)} s`,
    explain:
      "The longest any 10 pieces in a row took, which shows where you stalled. At their average speed, 10 pieces take B players about 9 s and X+ players about 3 s.",
  },
  wastedKeys: {
    label: "Wasted keys",
    better: "lower",
    format: whole,
    explain:
      "Key presses beyond the fewest needed, over the whole run. B players place 59% of pieces with no extra press, X+ players 99%.",
  },
};

export const PROGRESS_KEY = "tetr-trainer.progress.v1";
export const MAX_PER_DRILL = 40;
export const MAX_TOTAL = 600;
/** Drill id freeplay games are saved under. */
export const FREEPLAY_ID = "freeplay";
/** Saved freeplay games, capped apart from drill history. */
export const MAX_FREEPLAY = 200;
/** Spin vision results are saved under this prefix and a tier id. */
export const SPIN_PREFIX = "spin:";
/** Saved spin vision results, capped apart from drill history too: every tier, the rush and the two quizzes in full. */
export const MAX_SPIN = 760;
/** Runs with help of each of the three kinds. They count toward nothing, so a few will do. */
const MAX_HELPED = 60;

export function emptyProgress(): Progress {
  return { version: 1, sessions: [] };
}

const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isNonNeg = (v: unknown): v is number => isNum(v) && v >= 0;

// Metrics stored as fractions that must stay within 0..1. tsdRate is a
// per-bag rate and may exceed 1.
const FRACTION_METRICS: ReadonlySet<MetricId> = new Set([
  "finesse",
  "garbageShare",
  "win",
  "accuracy",
  "wastedT",
  "plainClears",
]);

function parseSession(value: unknown): SessionRecord | null {
  if (!value || typeof value !== "object") return null;
  const s = value as Record<string, unknown>;
  if (typeof s.id !== "string" || s.id === "") return null;
  if (typeof s.drillId !== "string" || s.drillId === "") return null;
  if (!isNonNeg(s.endedAt) || !isNonNeg(s.durationMs)) return null;
  if (typeof s.completed !== "boolean") return null;
  if (!s.metrics || typeof s.metrics !== "object" || Array.isArray(s.metrics))
    return null;
  const metrics: Partial<Record<MetricId, number>> = {};
  for (const [key, n] of Object.entries(s.metrics)) {
    if (!Object.hasOwn(METRIC_INFO, key) || !isNonNeg(n)) return null;
    if (FRACTION_METRICS.has(key as MetricId) && n > 1) return null;
    // A run uses at least one piece and never sends part of a line.
    if (key === "vsPro" && n === 0) return null;
    if (key === "attack7" && !Number.isInteger(n)) return null;
    metrics[key as MetricId] = n;
  }
  // A bad replay costs only the replay; the metrics are still good history.
  const replay = s.replay === undefined ? null : parseReplay(s.replay);
  return {
    id: s.id,
    drillId: s.drillId,
    endedAt: s.endedAt,
    durationMs: s.durationMs,
    completed: s.completed,
    ...(s.assisted === true && { assisted: true as const }),
    ...(s.old === true && { old: true as const }),
    metrics,
    ...(replay && { replay }),
  };
}

// Sessions are oldest first. Only the newest REPLAYS_KEPT sessions overall
// (with or without a replay) keep one, which bounds storage (about 15 bytes
// a placement). Spin vision results do not count: a few minutes of quick
// puzzles would push out the runs that "Your puzzles" are made from.
function stripOldReplays(sessions: SessionRecord[]): SessionRecord[] {
  let left = sessions.filter((s) => !isSpin(s)).length;
  return sessions.map((s) => {
    const kept = !isSpin(s) && left-- <= REPLAYS_KEPT;
    if (kept || !s.replay) return s;
    const rest = { ...s };
    delete rest.replay;
    return rest;
  });
}
const isSpin = (s: SessionRecord) => s.drillId.startsWith(SPIN_PREFIX);

// Sessions are kept oldest first; drops the oldest beyond each cap. Freeplay
// games and spin vision results have their own caps and never count toward the
// drill totals, so saving them cannot evict the drill history that unlocks gates.
function capSessions(sessions: SessionRecord[]): SessionRecord[] {
  return stripOldReplays(capCounts(sessions));
}
/** A goal can ask for one good run, so each drill's best by these outlives the caps. */
const KEPT_BESTS: readonly MetricId[] = ["timeMs", "win"];

function capCounts(sessions: SessionRecord[]): SessionRecord[] {
  const seen = new Map<string, number>();
  const keep = new Set<SessionRecord>();
  const bests = new Map<string, { run: SessionRecord; value: number }>();
  const drills: SessionRecord[] = [];
  const spins: SessionRecord[] = [];
  const free: SessionRecord[] = [];
  for (let i = sessions.length - 1; i >= 0; i--) {
    const s = sessions[i];
    if (s.drillId === FREEPLAY_ID) {
      free.push(s);
      continue;
    }
    const kind = `${s.drillId} ${!!s.assisted}`;
    const count = seen.get(kind) ?? 0;
    seen.set(kind, count + 1);
    if (count < MAX_PER_DRILL) (isSpin(s) ? spins : drills).push(s);
    if (isSpin(s) || !s.completed || s.assisted) continue;
    for (const metric of KEPT_BESTS) {
      const value = s.metrics[metric];
      const key = `${metric} ${s.drillId}`;
      const best = bests.get(key)?.value ?? null;
      if (value !== undefined && (best === null || bestOf([best, value], metric) !== best))
        bests.set(key, { run: s, value });
    }
  }
  // Runs with help take no place of those that count.
  for (const [runs, most] of [[free, MAX_FREEPLAY], [drills, MAX_TOTAL], [spins, MAX_SPIN]] as const) {
    for (const s of runs.filter((r) => !r.assisted).slice(0, most)) keep.add(s);
    for (const s of runs.filter((r) => r.assisted).slice(0, MAX_HELPED)) keep.add(s);
  }
  const old = new Set([...bests.values()].map(({ run }) => run).filter((s) => !keep.has(s)));
  return sessions
    .filter((s) => keep.has(s) || old.has(s))
    .map((s) => (old.has(s) ? { ...s, old: true as const } : s));
}

const isPass = (value: unknown): value is Pass => {
  const { level, rank, run } = (value ?? {}) as Record<string, unknown>;
  return [level, rank, run].every((s) => typeof s === "string");
};

function parseProgressCounted(
  value: unknown,
): ImportResult | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  if (p.version !== 1 || !Array.isArray(p.sessions)) return null;
  const ids = new Set<string>();
  const sessions: SessionRecord[] = [];
  for (const raw of p.sessions) {
    const s = parseSession(raw);
    if (!s || ids.has(s.id)) continue;
    ids.add(s.id);
    sessions.push(s);
  }
  sessions.sort((a, b) => a.endedAt - b.endedAt);
  const kept = capSessions(sessions);
  const passes = Array.isArray(p.passes) ? p.passes.filter(isPass) : [];
  return {
    progress: { version: 1, sessions: kept, ...(passes.length && { passes }) },
    accepted: kept.length,
    skipped: p.sessions.length - sessions.length,
    trimmed: sessions.length - kept.length,
  };
}

function parseProgress(value: unknown): Progress | null {
  return parseProgressCounted(value)?.progress ?? null;
}

export function loadProgress(storage: Pick<Storage, "getItem">): Progress {
  try {
    const raw = storage.getItem(PROGRESS_KEY);
    if (raw === null) return emptyProgress();
    return parseProgress(JSON.parse(raw)) ?? emptyProgress();
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(
  storage: Pick<Storage, "setItem">,
  p: Progress,
): boolean {
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

// Idempotent by id: recording an id already present replaces that record in
// place (sort is stable, so equal timestamps keep their order) and it never
// counts twice toward caps or recent-N gates. Invalid records are ignored, so
// a bad retry cannot replace a valid session.
export function recordSession(p: Progress, s: SessionRecord): Progress {
  const valid = parseSession(s);
  if (!valid) return p;
  const index = p.sessions.findIndex((x) => x.id === valid.id);
  const sessions =
    index < 0
      ? [...p.sessions, valid]
      : p.sessions.map((x, i) => (i === index ? valid : x));
  sessions.sort((a, b) => a.endedAt - b.endedAt);
  // What the record before it passed does not count for the new one.
  const passes = p.passes?.filter(({ run }) => run !== valid.id);
  return { version: 1, sessions: capSessions(sessions), ...(passes?.length && { passes }) };
}

// Newest first.
export function sessionsFor(p: Progress, drillId: string): SessionRecord[] {
  return p.sessions.filter((s) => s.drillId === drillId).reverse();
}

function pick(
  sessions: SessionRecord[],
  metric: MetricId,
  completedOnly: boolean,
): number[] {
  const values: number[] = [];
  for (const s of sessions) {
    const v = s.metrics[metric];
    if (v !== undefined && !s.assisted && (!completedOnly || s.completed))
      values.push(v);
  }
  return values;
}

/** Which direction wins: an explicit override, else the metric's own. */
export function betterOf(
  metric: MetricId,
  override?: "higher" | "lower",
): "higher" | "lower" {
  return override ?? METRIC_INFO[metric].better;
}

function bestOf(
  values: number[],
  metric: MetricId,
  better?: "higher" | "lower",
): number | null {
  if (values.length === 0) return null;
  return betterOf(metric, better) === "higher"
    ? Math.max(...values)
    : Math.min(...values);
}

function averageOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function best(
  p: Progress,
  drillId: string,
  metric: MetricId,
  opts: { completedOnly?: boolean; better?: "higher" | "lower" } = {},
): number | null {
  return bestOf(
    pick(sessionsFor(p, drillId), metric, opts.completedOnly ?? false),
    metric,
    opts.better,
  );
}

/** Over the last `n` completed runs, leaving out those without the metric and lone bests. */
export function recentAverage(
  p: Progress,
  drillId: string,
  metric: MetricId,
  n: number,
): number | null {
  if (!(n >= 1)) return null;
  const runs = sessionsFor(p, drillId).filter((s) => s.completed && !s.assisted && !s.old);
  return averageOf(pick(runs.slice(0, Math.floor(n)), metric, true));
}

export type Gate = {
  drillId: string;
  metric: MetricId;
  target: number;
  over: "best" | { recent: number };
  label?: string;
  // Overrides the metric's usual direction for this gate.
  better?: "higher" | "lower";
  // Only sessions with pps >= minPps count (e.g. APP at a target speed).
  minPps?: number;
  // Only sessions where each of these metrics is recorded as 0 count, e.g.
  // `violations` for a quad-only run. Sessions missing the metric do not count.
  requireZero?: MetricId[];
  // Matches that were lost (`win` saved as 0) count too, not only completed runs.
  countLosses?: boolean;
  // A run that was not completed counts with this value, unless it was assisted.
  failedAs?: number;
};
export type GateStatus = {
  gate: Gate;
  value: number | null;
  met: boolean;
  progress: number;
};

const clamp01 = (n: number) =>
  Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;

/**
 * What one run gives a gate: its number, or what a failed one counts as. Null
 * for a run the gate leaves out.
 */
export function gateValue(gate: Gate, { completed, assisted, metrics }: Pick<SessionRecord, "completed" | "assisted" | "metrics">): number | null {
  const { metric, failedAs, minPps, countLosses, requireZero = [] } = gate;
  if (assisted || !requireZero.every((m) => metrics[m] === 0)) return null;
  if (minPps !== undefined && !(metrics.pps !== undefined && metrics.pps >= minPps)) return null;
  if (!completed && failedAs !== undefined) return failedAs;
  return completed || (countLosses && metrics.win === 0) ? metrics[metric] ?? null : null;
}

/** What the runs give a gate, newest first. */
export function gateValues(p: Progress, gate: Gate): number[] {
  return sessionsFor(p, gate.drillId)
    .filter((s) => gate.over === "best" || !s.old)
    .flatMap((s) => gateValue(gate, s) ?? []);
}

/** A recent-N gate has no value until N qualifying sessions exist. */
export function evaluateGate(p: Progress, gate: Gate): GateStatus {
  const values = gateValues(p, gate);
  let value: number | null;
  if (gate.over === "best") value = bestOf(values, gate.metric, gate.better);
  else {
    const n = Math.max(1, Math.floor(gate.over.recent));
    value = values.length >= n ? averageOf(values.slice(0, n)) : null;
  }
  if (value === null) return { gate, value, met: false, progress: 0 };
  const higher = betterOf(gate.metric, gate.better) === "higher";
  // Tolerate float rounding (e.g. 0.6 / 0.7 style averages) at the boundary.
  const eps = 1e-9 * Math.max(1, Math.abs(gate.target));
  const met = higher ? value >= gate.target - eps : value <= gate.target + eps;
  let progress: number;
  if (met) progress = 1;
  else if (higher)
    progress = gate.target > 0 ? clamp01(value / gate.target) : 0;
  else progress = value > 0 ? clamp01(gate.target / value) : 0;
  return { gate, value, met, progress };
}

export function exportProgress(p: Progress): string {
  return JSON.stringify(p, null, 2);
}

export type ImportResult = {
  progress: Progress;
  accepted: number;
  /** Invalid or duplicate records that were left out. */
  skipped: number;
  /** Valid records dropped by the per-drill and total retention caps. */
  trimmed: number;
};

/**
 * Like importProgress, with counts. Null when the text is not progress data,
 * or when it held records but none of them were valid, so a bad file can
 * never replace real history with nothing.
 */
export function importProgressCounted(text: string): ImportResult | null {
  try {
    const result = parseProgressCounted(JSON.parse(text));
    if (!result) return null;
    if (result.accepted === 0 && result.skipped > 0) return null;
    return result;
  } catch {
    return null;
  }
}

export function importProgress(text: string): Progress | null {
  try {
    return parseProgress(JSON.parse(text));
  } catch {
    return null;
  }
}
