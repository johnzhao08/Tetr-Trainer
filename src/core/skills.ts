// Eight skills whose goals are what the next rank reaches in real matches.
import { RANK_BENCHMARKS } from "./curriculum";
import type { Rank } from "./curriculum";
import { evaluateGate, METRIC_INFO, SPIN_PREFIX } from "./progress";
import type { Gate, MetricId, Progress } from "./progress";
import { nextRank, RANK_NUMBERS } from "./rankGoals";
import { TIER_PASS, TIER_TRIES, TIERS, tierStatus } from "./spinVision";

export type Start = { kind: "drill"; id: string; atPace?: true } | { kind: "spin"; tier?: string };
export type SkillLevel = { title: string; goal: string; start: Start } & ({ gates: Gate[] } | { tiers: string[] });
export type Skill = { id: string; title: string; blurb: string; levels: SkillLevel[] };

/** Match numbers start at B, so D and C are measured from there. */
const atLeastB = (rank: Rank): Rank => (rank === "D" || rank === "C" ? "B" : rank);
const numbers = (rank: Rank) => RANK_NUMBERS.find((r) => r.rank === rank)!;
const benchmark = (rank: Rank) => RANK_BENCHMARKS.find((b) => b.rank === rank)!;

/** A drill on a real board fails at this many times the real player's pieces. */
const TOO_MANY = 3;

/** The best typical time of all ranks up to this one, so it never gets easier. */
function fortyLineMs(rank: Rank) {
  const upTo = RANK_BENCHMARKS.slice(0, RANK_BENCHMARKS.indexOf(benchmark(rank)) + 1);
  return Math.min(...upTo.map((b) => b.median40LSec)) * 1000;
}

/** This rank and the next one up with a faster time; only itself at the top. */
function fortyLineRanks(first: Rank): Rank[] {
  const above = RANK_BENCHMARKS.slice(RANK_BENCHMARKS.indexOf(benchmark(first)) + 1);
  const faster = above.find((b) => fortyLineMs(b.rank) < fortyLineMs(first));
  return faster ? [first, faster.rank] : [first];
}

const percent = (n: number) => `${Math.round(n * 100)}%`;
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String((ms / 1000) % 60).padStart(2, "0")}`;

const PHRASES: Partial<Record<MetricId, (target: number) => string>> = {
  lastingHoles: (n) => `leave at most ${n} lasting holes per 100 pieces`,
  wastedT: (n) => `waste at most ${percent(n)} of your T pieces`,
  vsPro: (n) => `use at most ${n}x the pieces the real player used on the same board`,
  proAttack: (n) => `make at least ${percent(n)} of the attack the real player made from the same board`,
  attack7: (n) => `make at least ${n} lines of attack in your first 7 pieces`,
  digPerPiece: (n) => `clear at least ${n} garbage lines per piece`,
  plainClears: (n) => `keep singles, doubles and triples without a spin to at most ${percent(n)} of your clears`,
  best7: (n) => `make at least ${n} lines of attack with 7 pieces in a row`,
  app: (n) => `make at least ${n} lines of attack per piece`,
  timeMs: (n) => `clear 40 lines in ${clock(n)} or faster`,
};

/** The gates in plain words. Gates of one level share their span and speed. */
function goalText(gates: Gate[]): string {
  const [{ drillId, metric, target, over, minPps, failedAs }] = gates;
  const match = drillId === "spar";
  if (metric === "win")
    return over === "best" ? "Win a match against the bot"
      : `Win ${Math.round(target * over.recent)} of your last ${over.recent} matches against the bot`;
  const text = gates.map((g) => PHRASES[g.metric]!(g.target)).join(" and ");
  // Slower runs are left out of the average.
  const speed = minPps === undefined ? "" : ` at ${minPps} or more pieces per second`;
  const runs = match ? "matches" : failedAs === undefined ? "finished runs" : "runs";
  const span = over === "best" ? "in one run" : `averaged over your last ${over.recent} ${runs}`;
  const fails = failedAs === undefined ? "" : `. A run that fails counts as ${failedAs}${failedAs ? "x" : ""}`;
  return `${text[0].toUpperCase()}${text.slice(1)}, ${span}${speed}${fails}`;
}

function level(title: string, ...gates: Gate[]): SkillLevel {
  // A lost match is saved as not completed, but it still counts.
  const counted = gates.map((g) => (g.drillId === "spar" ? { ...g, countLosses: true } : g));
  const paced = gates.some((g) => g.minPps !== undefined);
  const start: Start = { kind: "drill", id: gates[0].drillId, ...(paced && { atPace: true }) };
  return { title, goal: goalText(counted), start, gates: counted };
}

function tierLevel(title: string, tiers: string[]): SkillLevel {
  const names = tiers.map((id) => `"${TIERS.find((t) => t.id === id)!.title}"`);
  const list = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const goal = `Pass ${list}: solve ${TIER_PASS} of your last ${TIER_TRIES} on the first try`;
  return { title, goal, start: { kind: "spin", tier: tiers[0] }, tiers };
}

export function skillsFor(rank: Rank): Skill[] {
  const own = atLeastB(rank);
  const next = nextRank(rank);
  const n = numbers(next);
  const pace = Math.round(benchmark(next).pps * 90) / 100;
  const gate = (drillId: string, metric: MetricId, target: number, recent: number, minPps?: number): Gate => ({
    drillId, metric, target, over: { recent }, ...(minPps !== undefined && { minPps }),
  });
  const inMatch = (metric: MetricId, target: number) => level("In a match", gate("spar", metric, target, 3));
  /**
   * A drill on real match boards: without a clock, then at speed. Failing it is
   * no way to a good average: it is no attack, or as many pieces as are allowed.
   */
  const drilled = (id: string, metric: MetricId, first: number, second: number) => {
    const failedAs = metric === "vsPro" ? TOO_MANY : 0;
    return [
      level("No clock", { ...gate(id, metric, first, 5), failedAs }),
      level("At speed", { ...gate(id, metric, second, 5, pace), failedAs }),
    ];
  };
  const flat = (id: string, minPps?: number) => [
    gate(id, "lastingHoles", 2, 3, minPps),
    gate(id, "wastedT", n.wastedT, 3, minPps),
  ];
  const forty = (aim: Rank) =>
    level(aim === rank ? `${aim} rank time` : `Toward ${aim} rank`, { drillId: "sprint-40", metric: "timeMs", target: fortyLineMs(aim), over: "best" });
  const skill = (id: string, title: string, blurb: string, ...levels: SkillLevel[]) => ({ id, title, blurb, levels });

  return [
    skill("flat", "Flat stacking", "Keep the board clean and save your T pieces.",
      level("No clock", ...flat("flat-stack")),
      level("At speed", ...flat("flat-pace", pace)),
      inMatch("lastingHoles", n.lastingHoles)),
    skill("vision", "Spin vision", "See T-spins and other spins before you place.",
      tierLevel("First spins", ["hand", "setup-1"]),
      tierLevel("Harder spins", ["setup-2", "triple", "all-spin-1"]),
      inMatch("wastedT", n.wastedT)),
    skill("dig", "Dig and send back", "Clear garbage and attack with the same pieces.",
      ...drilled("match-dig", "vsPro", 1.5, 1.25), inMatch("digPerPiece", n.digPerPiece)),
    skill("repair", "Fix a bad stack", "Open covered holes and get back to a clean board.",
      ...drilled("match-repair", "vsPro", 1.5, 1.25), inMatch("plainClears", n.plainClears)),
    skill("spike", "Send a spike", "Send a lot of attack at once.",
      ...drilled("match-spike", "proAttack", 0.6, 0.8), inMatch("best7", n.best7)),
    skill("survive", "Survive a spike", "Answer a big attack and stay alive.",
      ...drilled("match-survive", "attack7", numbers(own).answer7, n.answer7), inMatch("app", n.app)),
    skill("sprint", "40 lines", "Build your raw speed.", ...fortyLineRanks(next).map(forty)),
    skill("match", "Full match", "Play whole games against the bot.",
      level("Win one", { drillId: "spar", metric: "win", target: 1, over: "best" }),
      level("Win most", gate("spar", "win", 0.6, 5))),
  ];
}

export type Check = { label: string; value: number | null; target: number; progress: number };
export type LevelStatus = { passed: boolean; checks: Check[] };
export type SkillStatus = { levels: LevelStatus[]; current: number; done: boolean };

function checksFor(l: SkillLevel, progress: Progress): { met: boolean; check: Check }[] {
  if ("gates" in l)
    return l.gates.map((gate) => {
      const s = evaluateGate(progress, gate);
      const label = METRIC_INFO[gate.metric].label;
      return { met: s.met, check: { label, value: s.value, target: gate.target, progress: s.progress } };
    });
  return l.tiers.map((id) => {
    const s = tierStatus(progress, id);
    const share = s.passed ? 1 : Math.min(s.solved / TIER_PASS, s.tries / TIER_TRIES);
    const label = TIERS.find((t) => t.id === id)!.title;
    return { met: s.passed, check: { label, value: s.solved, target: TIER_PASS, progress: share } };
  });
}

/** A level counts only when the levels before it are passed. */
export function skillStatus(skill: Skill, progress: Progress): SkillStatus {
  let open = true;
  const levels = skill.levels.map((l) => {
    const results = checksFor(l, progress);
    open &&= results.every((r) => r.met);
    return { passed: open, checks: results.map((r) => r.check) };
  });
  const first = levels.findIndex((l) => !l.passed);
  return { levels, current: first < 0 ? levels.length - 1 : first, done: first < 0 };
}

/** What starting a level opens: for spin tiers, the first one not passed. */
export function startFor(level: SkillLevel, progress: Progress): Start {
  if (!("tiers" in level)) return level.start;
  const tier = level.tiers.find((id) => !tierStatus(progress, id).passed);
  return { kind: "spin", tier: tier ?? level.tiers[0] };
}

/**
 * The skill level a run of this drill belongs to: the first one using the drill
 * that `progress` (without that run) has not passed. A match is "Full match".
 */
export function levelFor(rank: Rank, progress: Progress, drillId: string) {
  const uses = (l: SkillLevel) => l.start.kind === "drill" && l.start.id === drillId;
  const all = skillsFor(rank);
  const skill = drillId === "spar" ? all.find((s) => s.id === "match") : all.find((s) => s.levels.some(uses));
  if (!skill) return null;
  const { levels } = skillStatus(skill, progress);
  const using = skill.levels.flatMap((l, i) => (uses(l) ? [i] : []));
  return { skill, index: using.find((i) => !levels[i].passed) ?? using[using.length - 1] };
}

/** How far along the skill is, 0 to 1. */
function share({ levels, current, done }: SkillStatus) {
  if (done) return 1;
  const { checks } = levels[current];
  const part = checks.reduce((sum, c) => sum + c.progress, 0) / checks.length;
  return (current + part) / levels.length;
}

/** Whether a saved run was practice for this skill. Matches feed several. */
function practises(skill: Skill, drillId: string) {
  if (skill.levels.some((l) => "tiers" in l) && drillId.startsWith(SPIN_PREFIX)) return true;
  return drillId !== "spar" && skill.levels.some((l) => l.start.kind === "drill" && l.start.id === drillId);
}

/** These are always open, so they are not part of the unlock order. */
const ALWAYS_OPEN = ["sprint", "match"];

/**
 * The first two skills are open, plus one more for each level 1 passed. `active`
 * is up to 3 open skills not done: the one played last, then the least progress.
 */
export function activeSkills(skills: Skill[], progress: Progress) {
  const ordered = skills.filter((s) => !ALWAYS_OPEN.includes(s.id));
  const status = new Map(ordered.map((s) => [s, skillStatus(s, progress)]));
  const passed = ordered.filter((s) => status.get(s)!.levels[0].passed).length;
  const open = ordered.slice(0, 2 + passed);
  const todo = open.filter((s) => !status.get(s)!.done)
    .sort((a, b) => share(status.get(a)!) - share(status.get(b)!));
  let last: Skill | undefined;
  for (let i = progress.sessions.length - 1; i >= 0 && !last; i--)
    last = todo.find((s) => practises(s, progress.sessions[i].drillId));
  const active = last ? [last, ...todo.filter((s) => s !== last)] : todo;
  return { active: active.slice(0, 3), open, locked: ordered.slice(open.length) };
}

/**
 * For a finished match: the skill whose number is furthest from the next rank's,
 * as a share of the way from the player's rank. Null when all are reached. With
 * no rank between (D, C and X+), a miss is a share of the number itself.
 */
export function weakestArea(metrics: Partial<Record<MetricId, number>>, rank: Rank): string | null {
  const own = numbers(atLeastB(rank));
  const top = own.rank === nextRank(rank);
  let worst: string | null = null;
  let furthest = 0;
  for (const skill of skillsFor(rank)) {
    const match = skill.levels[2];
    if (!match || !("gates" in match)) continue;
    const { metric, target } = match.gates[0];
    const you = metrics[metric];
    if (you === undefined) continue;
    const sign = METRIC_INFO[metric].better === "higher" ? 1 : -1;
    const missing = (target - you) * sign;
    if (missing <= 1e-9) continue;
    // Some ranks share a number: any miss then counts as the whole way.
    const step = (target - own[metric as keyof typeof own & MetricId]) * sign;
    const gap = top ? missing / target : step > 0 ? Math.min(1, missing / step) : 1;
    if (gap > furthest + 1e-9) {
      furthest = gap;
      worst = skill.id;
    }
  }
  return worst;
}
