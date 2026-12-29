import type { CoverType } from "./donation";
import { MATCH_PUZZLES } from "./matchPuzzles";
import type { MatchPuzzle } from "./matchPuzzles";
import { sessionsFor, SPIN_PREFIX } from "./progress";
import type { Progress, SessionRecord } from "./progress";
import type { PuzzleSession } from "./puzzle";
import { nextRandom } from "./rng";

export type Tier = {
  id: string;
  title: string;
  description: string;
  puzzles: readonly MatchPuzzle[];
};
type Filter = (p: MatchPuzzle) => boolean;

const tier = (id: string, title: string, description: string, filter: Filter): Tier => ({
  id, title, description, puzzles: MATCH_PUZZLES.filter(filter),
});
const tsd = (n: number): Filter => (p) => p.kind === "tsd" && p.pieces === n;
const allSpin = (min: number, max = min): Filter => (p) =>
  p.kind === "allSpin" && p.pieces >= min && p.pieces <= max;

/** The rare covers and the longest puzzles are in one tier, which does not say what to look for. */
const covering = (kind: CoverType | "mixed"): Filter => (p) =>
  p.kind === "donation" && kind === (p.cover === "other" || p.pieces > 3 ? "mixed" : p.cover);

export const TIERS: readonly Tier[] = [
  tier("hand", "In your hand", "The T is ready. Find the double now.", tsd(1)),
  tier("setup-1", "One setup piece", "Place one piece, then spin the T.", tsd(2)),
  tier("setup-2", "Two setup pieces", "Build the slot with two pieces first.", tsd(3)),
  tier("setup-3", "Three setup pieces", "See the double four pieces ahead.", tsd(4)),
  tier("triple", "T-spin triples", "Find or build the tall slot.", (p) => p.kind === "tst"),
  tier("all-spin-1", "All-spin in hand", "Spin an S, Z, L or J right now.", allSpin(1)),
  tier("all-spin-2", "All-spin with setup", "Set up an S, Z, L or J spin.", allSpin(2, 4)),
  tier("all-clear", "All clears", "Leave the board completely empty.", (p) => p.kind === "allClear"),
  tier("donate-flat", "Donation: flat S or Z", "Lay it across the column, then open the column again with the T.", covering("flat")),
  tier("donate-upright", "Donation: upright S or Z", "Stand it on the step beside the column, as in Kaidan.", covering("upright")),
  tier("donate-jl", "Donation: J or L", "Hang it over the column, as in Parapet.", covering("jl")),
  tier("donate-mixed", "Donation: any cover", "Up to four pieces, and any of them may cover.", covering("mixed")),
  tier("single", "T-spin singles", "One line with a full T-spin, where no double is in reach.", (p) => p.kind === "single"),
  tier("mini", "T-spin minis", "Keep the chain with a T and one line, where no slot is near.", (p) => p.kind === "mini"),
  tier("kicks", "Kicks", "You see where the piece goes. Find the keys that turn it in under the roof.", (p) => p.kind === "kick"),
  tier("two-doubles", "Two doubles in a row", "Two Ts are in sight. Make a T-spin double with each.", (p) => p.kind === "twoDoubles"),
];

export const isDonation = (t: Tier) => t.puzzles[0].kind === "donation";

export function tierOf(puzzle: MatchPuzzle): Tier {
  return TIERS.find((t) => t.puzzles.includes(puzzle))!;
}

/** A random unseen puzzle of the tier; once all are seen, the longest unseen. */
export function nextPuzzle<P extends { id: string }>(
  t: { puzzles: readonly P[] },
  seen: readonly string[],
  seed: number,
): P {
  const age = new Map(seen.map((id, i) => [id, i]));
  const unseen = t.puzzles.filter((p) => !age.has(p.id));
  if (unseen.length) return unseen[Math.floor(nextRandom({ rng: seed }) * unseen.length)];
  return t.puzzles.reduce((a, b) => (age.get(b.id)! < age.get(a.id)! ? b : a));
}

export const SEEN_KEY = "tetr-trainer.spin-vision.v1";
export const MAX_SEEN = 700;

export function loadSeen(storage: Pick<Storage, "getItem">): string[] {
  try {
    const data = JSON.parse(storage.getItem(SEEN_KEY) ?? "null") as
      | { version?: unknown; ids?: unknown }
      | null;
    const ids = data?.version === 1 ? data.ids : null;
    if (!Array.isArray(ids)) return [];
    // Anything else, such as one huge string, would only fill the storage.
    const valid = ids.filter((id) => typeof id === "string" && /^match-[0-9a-f]{8}$/.test(id));
    return valid.slice(-MAX_SEEN) as string[];
  } catch {
    return [];
  }
}

export function saveSeen(storage: Pick<Storage, "setItem">, ids: readonly string[]): boolean {
  try {
    storage.setItem(SEEN_KEY, JSON.stringify({ version: 1, ids: ids.slice(-MAX_SEEN) }));
    return true;
  } catch {
    return false;
  }
}

/** The list with `id` as the newest entry. */
export function markSeen(ids: readonly string[], id: string): string[] {
  return [...ids.filter((x) => x !== id), id].slice(-MAX_SEEN);
}

/** The saved result of a puzzle's first finish. */
export function spinRecord(
  tierId: string,
  session: PuzzleSession,
  hinted: boolean,
  id: string,
  endedAt: number,
): SessionRecord {
  const base = session.record(id, endedAt);
  const solved = session.status === "solved";
  const clean = solved && !hinted && session.attempts === 1 && session.undos === 0;
  return {
    ...base,
    drillId: SPIN_PREFIX + tierId,
    metrics: { ...base.metrics, accuracy: clean ? 1 : 0 },
  };
}

/** The saved result of one question of a quiz, which `tierStatus` then reads like a tier. */
export const quizRecord = (quiz: string, right: boolean, id: string, endedAt: number, timeMs: number): SessionRecord => ({
  id,
  drillId: SPIN_PREFIX + quiz,
  endedAt,
  durationMs: timeMs,
  completed: true,
  metrics: { score: Number(right), accuracy: Number(right), timeMs },
});

/** A tier is passed with this many first-try solves in this many last tries. */
export const TIER_TRIES = 10;
export const TIER_PASS = 8;

export type TierStatus = {
  /** 0 to 10. */
  tries: number;
  /** First-try solves among them. */
  solved: number;
  passed: boolean;
  medianMs: number | null;
};

export function tierStatus(progress: Progress, tierId: string): TierStatus {
  const last = sessionsFor(progress, SPIN_PREFIX + tierId).slice(0, TIER_TRIES);
  const clean = last.filter((s) => s.metrics.accuracy === 1);
  const times = clean.map((s) => s.metrics.timeMs ?? s.durationMs).sort((a, b) => a - b);
  const mid = times.length >> 1;
  return {
    tries: last.length,
    solved: clean.length,
    passed: last.length === TIER_TRIES && clean.length >= TIER_PASS,
    medianMs: !times.length ? null : times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2,
  };
}

export const RUSH_ID = `${SPIN_PREFIX}rush`;
export const RUSH_MS = 180_000;
export const RUSH_MISSES = 3;

// Rising difficulty, three puzzles a step; the last step is everything longer.
const RUSH_STEPS: readonly Filter[] = [
  tsd(1),
  allSpin(1),
  tsd(2),
  (p) => p.kind === "tst" && p.pieces === 1,
  (p) => p.kind === "donation" && p.pieces === 2,
  allSpin(2),
  tsd(3),
  (p) => p.kind === "allClear",
];

function rushOrder(seed: number): MatchPuzzle[] {
  const random = { rng: seed };
  const used = new Set<MatchPuzzle>();
  const take = (filter: Filter, count?: number) => {
    const pool = MATCH_PUZZLES.filter((p) => !used.has(p) && filter(p));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(nextRandom(random) * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const taken = pool.slice(0, count);
    for (const p of taken) used.add(p);
    return taken;
  };
  return [...RUSH_STEPS.flatMap((step) => take(step, 3)), ...take((p) => p.pieces >= 3)];
}

/** A timed run. Every `now` is a millisecond clock supplied by the caller. */
export class RushRun {
  readonly queue: readonly MatchPuzzle[];
  solved = 0;
  readonly missed: MatchPuzzle[] = [];
  private used = 0;
  // Null while the clock is stopped.
  private since: number | null;

  constructor(seed: number, now: number) {
    this.queue = rushOrder(seed);
    this.since = now;
  }

  get tried() {
    return this.solved + this.missed.length;
  }
  get missesLeft() {
    return RUSH_MISSES - this.missed.length;
  }
  get current(): MatchPuzzle | null {
    const done = this.missesLeft <= 0 || this.used >= RUSH_MS;
    return done ? null : (this.queue[this.tried] ?? null);
  }
  private elapsedMs(now: number) {
    const running = this.since === null ? 0 : now - this.since;
    return Math.min(RUSH_MS, this.used + running);
  }
  remainingMs(now: number) {
    return RUSH_MS - this.elapsedMs(now);
  }
  over(now: number): boolean {
    if (this.remainingMs(now) <= 0) this.pause(now);
    return this.current === null;
  }
  pause(now: number) {
    this.used = this.elapsedMs(now);
    this.since = null;
  }
  resume(now: number) {
    if (this.current) this.since ??= now;
  }
  /** Counts the current puzzle; false once the run is over. */
  finish(solved: boolean, now: number): boolean {
    if (this.over(now)) return false;
    if (solved) this.solved++;
    else this.missed.push(this.current!);
    if (!this.current) this.pause(now);
    return true;
  }
  record(id: string, endedAt: number, now: number): SessionRecord {
    const timeMs = Math.round(this.elapsedMs(now));
    return {
      id,
      drillId: RUSH_ID,
      endedAt,
      durationMs: timeMs,
      completed: true,
      metrics: {
        score: this.solved,
        accuracy: this.tried ? this.solved / this.tried : 0,
        timeMs,
      },
    };
  }
}
