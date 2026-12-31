// Eight skills whose goals are what the next rank reaches in real matches.
import { RANK_BENCHMARKS } from "./curriculum";
import type { Rank } from "./curriculum";
import { evaluateGate, METRIC_INFO, SPIN_PREFIX } from "./progress";
import type { Gate, MetricId, Pass, Progress } from "./progress";
import { nextRank, RANK_NUMBERS } from "./rankGoals";
import type { RankNumbers } from "./rankGoals";
import { TIER_PASS, TIER_TRIES, TIERS, tierStatus } from "./spinVision";

/** `skill`: whose goal counts, for the match, which several skills end with. */
export type Start = { kind: "drill"; id: string; skill?: string } | { kind: "spin"; tier?: string };
export type SkillLevel = { title: string; goal: string; start: Start } & ({ gates: Gate[] } | { tiers: string[] });
/** `rank` is the player's, which sets the goals. */
export type Skill = { id: string; rank: Rank; title: string; blurb: string; levels: SkillLevel[] };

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
    return over === "best" ? "Win a full match against the bot"
      : `Win ${Math.round(target * over.recent)} of your last ${over.recent} full matches against the bot`;
  const text = gates.map((g) => PHRASES[g.metric]!(g.target)).join(" and ");
  // Slower runs are left out of the average.
  const speed = minPps === undefined ? "" : ` at ${minPps} or more pieces per second`;
  const runs = match ? "full matches" : failedAs === undefined ? "finished runs" : "runs";
  const span = over === "best" ? "in one run" : `averaged over your last ${over.recent} ${runs}`;
  const fails = failedAs === undefined ? "" : `. A run that fails counts as ${failedAs}${failedAs ? "x" : ""}`;
  // Such as wasted T pieces in a match that ended before the first one.
  const gaps = match && metric !== "app" ? ". Matches with nothing to measure are left out" : "";
  return `${text[0].toUpperCase()}${text.slice(1)}, ${span}${speed}${fails}${gaps}`;
}

function level(title: string, ...gates: Gate[]): SkillLevel {
  // A lost match is saved as not completed, but it still counts.
  const counted = gates.map((g) => (g.drillId === "spar" ? { ...g, countLosses: true } : g));
  const start: Start = { kind: "drill", id: gates[0].drillId };
  return { title, goal: goalText(counted), start, gates: counted };
}

function tierLevel(title: string, tiers: string[]): SkillLevel {
  const names = tiers.map((id) => `"${TIERS.find((t) => t.id === id)!.title}"`);
  const list = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const goal = `Pass ${list}: solve ${TIER_PASS} of your last ${TIER_TRIES} on the first try`;
  return { title, goal, start: { kind: "spin", tier: tiers[0] }, tiers };
}

const isMatch = ({ start }: SkillLevel) => start.kind === "drill" && start.id === "spar";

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
  const skill = (id: string, title: string, blurb: string, ...levels: SkillLevel[]) => ({
    id, rank, title, blurb,
    levels: levels.map((l) => (id !== "match" && isMatch(l) ? { ...l, start: { ...l.start, skill: id } } : l)),
  });

  return [
    skill("flat", "Flat stacking", "Keep the board clean and save your T pieces.",
      level("No clock", ...flat("flat-stack")),
      level("At speed", ...flat("flat-pace", pace)),
      inMatch("lastingHoles", n.lastingHoles)),
    skill("vision", "Spin vision", "See T-spins and other spins before you place.",
      tierLevel("First spins", ["hand", "setup-1"]),
      tierLevel("Harder spins", ["setup-2", "triple", "all-spin-1"]),
      inMatch("wastedT", n.wastedT),
      // Saved passes go by the place in this list, so a new level comes last.
      tierLevel("Donations", ["donate-flat", "donate-upright", "donate-jl", "donate-mixed"]),
      tierLevel("Keep the chain", ["single", "mini", "all-spin-2"])),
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

function checksFor(l: SkillLevel, progress: Progress): Check[] {
  if ("gates" in l)
    return l.gates.map((gate) => {
      const s = evaluateGate(progress, gate);
      const label = METRIC_INFO[gate.metric].label;
      return { label, value: s.value, target: gate.target, progress: s.progress };
    });
  return l.tiers.map((id) => {
    const s = tierStatus(progress, id);
    const share = s.passed ? 1 : Math.min(s.solved / TIER_PASS, s.tries / TIER_TRIES);
    const label = TIERS.find((t) => t.id === id)!.title;
    return { label, value: s.solved, target: TIER_PASS, progress: share };
  });
}

/**
 * The first saved run after which the level was met, so that harder practice in
 * the same drill cannot take it away. All its goals have to be met at that moment.
 */
function metBy(l: SkillLevel, progress: Progress) {
  const ids = "gates" in l ? l.gates.map((g) => g.drillId) : l.tiers.map((id) => SPIN_PREFIX + id);
  const met = (then: Progress) =>
    "gates" in l ? l.gates.every((g) => evaluateGate(then, g).met) : l.tiers.every((id) => tierStatus(then, id).passed);
  const runs = progress.sessions.filter((s) => ids.includes(s.drillId));
  return runs.find((_, i) => met({ ...progress, sessions: runs.slice(0, i + 1) }));
}

const levelKey = (skill: Skill, index: number) => `${skill.id} ${index}`;

/** At this rank, or at any that exists when none is given. */
const hasPass = ({ passes = [] }: Progress, level: string, rank?: Rank) =>
  passes.some((p) => p.level === level &&
    (rank ? p.rank === rank : RANK_BENCHMARKS.some((known) => known.rank === p.rank)));

/**
 * `progress` with every level that its runs pass written down, for each rank
 * apart: a goal "at speed" for a higher rank leaves out runs that count lower
 * down. Only so many runs are saved, so call this whenever one is added.
 */
export function keepPasses(progress: Progress): Progress {
  const passes: Pass[] = [...(progress.passes ?? [])];
  for (const { rank } of RANK_BENCHMARKS)
    for (const skill of skillsFor(rank))
      skill.levels.forEach((l, i) => {
        const level = levelKey(skill, i);
        const run = !hasPass({ ...progress, passes }, level, rank) && metBy(l, progress);
        if (run) passes.push({ level, rank, run: run.id });
      });
  return passes.length ? { ...progress, passes } : progress;
}

/** A level counts only when the levels before it are passed. */
export function skillStatus(skill: Skill, progress: Progress): SkillStatus {
  let open = true;
  const levels = skill.levels.map((l, i) => {
    open &&= hasPass(progress, levelKey(skill, i), skill.rank) || !!metBy(l, progress);
    return { passed: open, checks: checksFor(l, progress) };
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
 * that `progress` (without that run) has not passed. A match is "Full match",
 * unless it was opened for the skill `chosen`.
 */
export function levelFor(rank: Rank, progress: Progress, drillId: string, chosen?: string) {
  const uses = (l: SkillLevel) => l.start.kind === "drill" && l.start.id === drillId;
  const all = skillsFor(rank);
  const skill = all.find((s) => s.id === chosen && s.levels.some(uses))
    ?? all.find((s) => (drillId === "spar" ? s.id === "match" : s.levels.some(uses)));
  if (!skill) return null;
  const { levels } = skillStatus(skill, progress);
  const using = skill.levels.flatMap((l, i) => (uses(l) ? [i] : []));
  return { skill, index: using.find((i) => !levels[i].passed) ?? using[using.length - 1] };
}

/** Whether the next run of this drill counts for a level with a speed to reach, and so needs the pacer. */
export function playsAtPace(rank: Rank, progress: Progress, drillId: string): boolean {
  const found = levelFor(rank, progress, drillId);
  const level = found?.skill.levels[found.index];
  return !!level && "gates" in level && level.gates.some((g) => g.minPps !== undefined);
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
 * The first two skills are open, plus one more for each level 1 passed. A new
 * rank brings new goals, but what was open stays open. `active` is up to 3 open
 * skills not done: the one played last, then the least progress. `keys` are the
 * open ones whose level 1 would open one more.
 */
export function activeSkills(skills: Skill[], progress: Progress) {
  const ordered = skills.filter((s) => !ALWAYS_OPEN.includes(s.id));
  const status = new Map(ordered.map((s) => [s, skillStatus(s, progress)]));
  const passed = ordered.filter((s) =>
    status.get(s)!.levels[0].passed || hasPass(progress, levelKey(s, 0)));
  const open = ordered.slice(0, 2 + passed.length);
  const todo = open.filter((s) => !status.get(s)!.done)
    .sort((a, b) => share(status.get(a)!) - share(status.get(b)!));
  let last: Skill | undefined;
  for (let i = progress.sessions.length - 1; i >= 0 && !last; i--)
    last = todo.find((s) => practises(s, progress.sessions[i].drillId));
  const active = last ? [last, ...todo.filter((s) => s !== last)] : todo;
  return { active: active.slice(0, 3), open, keys: open.filter((s) => !passed.includes(s)), locked: ordered.slice(open.length) };
}

/**
 * For a finished match: the skill whose number is furthest from the next rank's,
 * as a share of the way from B to X+. Null when all are reached.
 */
export function weakestArea(metrics: Partial<Record<MetricId, number>>, rank: Rank): string | null {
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
    // The same scale for all: steps between two ranks are uneven, and some are 0.
    const at = (r: Rank) => numbers(r)[metric as keyof RankNumbers & MetricId];
    const gap = missing / Math.abs(at("X+") - at("B"));
    if (gap > furthest + 1e-9) {
      furthest = gap;
      worst = skill.id;
    }
  }
  return worst;
}

/**
 * Where to train a skill: its current level, or its last drill once only the
 * match is left, since a match trains everything.
 */
export function trainSkill(id: string, rank: Rank, progress: Progress): { skill: Skill; start: Start } | null {
  const skill = skillsFor(rank).find((s) => s.id === id);
  if (!skill) return null;
  const drills = skill.levels.filter((l) => !isMatch(l));
  const level = drills[Math.min(skillStatus(skill, progress).current, drills.length - 1)];
  return { skill, start: startFor(level, progress) };
}
