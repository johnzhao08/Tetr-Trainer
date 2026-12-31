import { describe, expect, it, vi } from "vitest";
import { RANK_BENCHMARKS } from "../src/core/curriculum";
import type { Rank } from "../src/core/curriculum";
import { findDrill } from "../src/core/drillLookup";
import { createRun, finishRun } from "../src/core/drillRun";
import { emptyProgress, evaluateGate, exportProgress, FREEPLAY_ID, importProgress, loadProgress, MAX_FREEPLAY, MAX_PER_DRILL,
  MAX_TOTAL, PROGRESS_KEY, recordSession, saveProgress } from "../src/core/progress";
import type { Gate, MetricId, Progress } from "../src/core/progress";
import { nextRank, RANK_NUMBERS } from "../src/core/rankGoals";
import { activeSkills, keepPasses, skillsFor, skillStatus, weakestArea } from "../src/core/skills";
import type { Skill, SkillLevel } from "../src/core/skills";
import { defaultSettings } from "../src/core/settings";
import { TIERS } from "../src/core/spinVision";
import { readProgress } from "../src/ui/progressStorage";

const ranks = RANK_BENCHMARKS.map((r) => r.rank);
const skill = (id: string, rank: Rank = "B") => skillsFor(rank).find((s) => s.id === id)!;
const gates = (level: SkillLevel): Gate[] => ("gates" in level ? level.gates : []);
const ids = (list: readonly Skill[]) => list.map((s) => s.id);

let at = 0;
const add = (p: Progress, drillId: string, metrics: Partial<Record<MetricId, number>>, completed = true) =>
  recordSession(p, { id: `s${++at}`, drillId, endedAt: at, durationMs: 1, completed, metrics });
const times = (n: number, p: Progress, ...run: [string, Partial<Record<MetricId, number>>, boolean?]) =>
  Array.from({ length: n }).reduce<Progress>((acc) => add(acc, ...run), p);
/** The same, saved after every run as the app does. */
const played = (n: number, p: Progress, ...run: [string, Partial<Record<MetricId, number>>, boolean?]) =>
  Array.from({ length: n }).reduce<Progress>((acc) => keepPasses(add(acc, ...run)), p);
const clean = { lastingHoles: 1, wastedT: 0.5 };
const flat1 = (p: Progress) => times(3, p, "flat-stack", clean);
const flat2 = (p: Progress) => times(3, p, "flat-pace", { ...clean, pps: 1.2 });
const vision1 = (p: Progress) =>
  ["hand", "setup-1"].reduce((acc, t) => times(10, acc, `spin:${t}`, { accuracy: 1 }), p);

describe("skills", () => {
  it("lists the eight skills with their levels", () => {
    for (const rank of ranks) {
      const list = skillsFor(rank);
      expect(ids(list)).toEqual(["flat", "vision", "dig", "repair", "spike", "survive", "sprint", "match"]);
      // No rank is above X+, so there is only one time left to reach.
      const sprints = rank === "X" || rank === "X+" ? 1 : 2;
      const [time] = list.find((s) => s.id === "sprint")!.levels;
      expect(time.title).toBe(rank === "X+" ? "X+ rank time" : `Toward ${nextRank(rank)} rank`);
      expect(list.map((s) => s.levels.length)).toEqual([3, 5, 3, 3, 3, 3, sprints, 2]);
    }
  });
  it("aims D and C at B, the lowest rank with match numbers", () => {
    for (const rank of ["D", "C"] as const) {
      const n = RANK_NUMBERS[0];
      expect(gates(skill("flat", rank).levels[2])[0].target).toBe(n.lastingHoles);
      expect(gates(skill("survive", rank).levels[1])[0]).toMatchObject({ target: n.answer7, minPps: 0.96 });
      expect(skill("sprint", rank).levels.map((l) => l.title)).toEqual(["Toward B rank", "Toward S rank"]);
    }
  });
  it("adds new levels last, so that saved passes of Spin vision keep their places", () => {
    expect(skill("vision").levels.map((l) => l.title)).toEqual(["First spins", "Harder spins", "In a match", "Donations", "Keep the chain"]);
    expect(skill("vision").levels[3]).toMatchObject({
      start: { kind: "spin", tier: "donate-flat" },
      tiers: ["donate-flat", "donate-upright", "donate-jl", "donate-mixed"],
    });
  });
  it("never repeats a goal within a skill", () => {
    for (const s of ranks.flatMap(skillsFor))
      expect(new Set(s.levels.map((l) => l.goal)).size, s.id).toBe(s.levels.length);
  });
  it("only names drills, metrics and tiers that exist", () => {
    for (const level of skillsFor("S").flatMap((s) => s.levels)) {
      if (level.start.kind === "drill") expect(findDrill(level.start.id), level.start.id).not.toBeNull();
      if ("tiers" in level)
        for (const t of level.tiers) expect(TIERS.map((x) => x.id)).toContain(t);
      for (const g of gates(level)) {
        const drill = findDrill(g.drillId)!.drill;
        expect(drill.metrics, `${g.drillId} ${g.metric}`).toContain(g.metric);
      }
    }
  });
  it("uses the next rank's numbers for every rank", () => {
    for (const rank of ranks.slice(2)) {
      const next = nextRank(rank);
      const n = RANK_NUMBERS.find((r) => r.rank === next)!;
      const own = RANK_NUMBERS.find((r) => r.rank === rank)!;
      const target = (id: string, level: number) => gates(skill(id, rank).levels[level])[0].target;
      expect(["flat", "vision", "dig", "repair", "spike", "survive"].map((id) => target(id, 2)))
        .toEqual([n.lastingHoles, n.wastedT, n.digPerPiece, n.plainClears, n.best7, n.app]);
      expect([target("survive", 0), target("survive", 1)]).toEqual([own.answer7, n.answer7]);
      expect(gates(skill("flat", rank).levels[0])[1].target).toBe(n.wastedT);
      const pace = Math.round(RANK_BENCHMARKS.find((b) => b.rank === next)!.pps * 90) / 100;
      expect(gates(skill("dig", rank).levels[1])[0].minPps).toBe(pace);
    }
  });
  it("never gets easier as the rank goes up", () => {
    for (let i = 1; i < ranks.length; i++)
      for (const s of skillsFor(ranks[i])) {
        const before = skill(s.id, ranks[i - 1]).levels.flatMap(gates);
        s.levels.flatMap(gates).forEach((g, j) => {
          const lower = ["lastingHoles", "wastedT", "vsPro", "plainClears", "timeMs"].includes(g.metric);
          const step = (g.target - before[j].target) * (lower ? -1 : 1);
          expect(step, `${ranks[i]} ${g.drillId} ${g.metric}`).toBeGreaterThanOrEqual(0);
          expect(g.minPps ?? 0).toBeGreaterThanOrEqual(before[j].minPps ?? 0);
        });
      }
    // The typical 40 line time is slower at A than at B, so A keeps B's time.
    expect(gates(skill("sprint", "B").levels[0])[0].target).toBe(79000);
  });
  const shared = (pps: string) => [
    "Use at most 1.5x the pieces the real player used on the same board, averaged over your last 5 runs. A run that fails counts as 3x",
    `Use at most 1.25x the pieces the real player used on the same board, averaged over your last 5 runs at ${pps} or more pieces per second. A run that fails counts as 3x`,
  ];
  const wording = (n: Record<string, string>) => [
    `Leave at most 2 lasting holes per 100 pieces and waste at most ${n.t} of your T pieces, averaged over your last 3 finished runs`,
    `Leave at most 2 lasting holes per 100 pieces and waste at most ${n.t} of your T pieces, averaged over your last 3 finished runs at ${n.pps} or more pieces per second`,
    "Leave at most 0.9 lasting holes per 100 pieces, averaged over your last 3 full matches. Matches with nothing to measure are left out",
    'Pass "In your hand" and "One setup piece": solve 8 of your last 10 on the first try',
    'Pass "Two setup pieces", "T-spin triples" and "All-spin in hand": solve 8 of your last 10 on the first try',
    `Waste at most ${n.t} of your T pieces, averaged over your last 3 full matches. Matches with nothing to measure are left out`,
    'Pass "Donation: flat S or Z", "Donation: upright S or Z", "Donation: J or L" and "Donation: any cover": solve 8 of your last 10 on the first try',
    'Pass "T-spin singles", "T-spin minis" and "All-spin with setup": solve 8 of your last 10 on the first try',
    ...shared(n.pps),
    `Clear at least ${n.dig} garbage lines per piece, averaged over your last 3 full matches. Matches with nothing to measure are left out`,
    ...shared(n.pps),
    `Keep singles, doubles and triples without a spin to at most ${n.plain} of your clears, averaged over your last 3 full matches. Matches with nothing to measure are left out`,
    "Make at least 60% of the attack the real player made from the same board, averaged over your last 5 runs. A run that fails counts as 0",
    `Make at least 80% of the attack the real player made from the same board, averaged over your last 5 runs at ${n.pps} or more pieces per second. A run that fails counts as 0`,
    `Make at least ${n.best} lines of attack with 7 pieces in a row, averaged over your last 3 full matches. Matches with nothing to measure are left out`,
    `Make at least ${n.own} lines of attack in your first 7 pieces, averaged over your last 5 runs. A run that fails counts as 0`,
    `Make at least ${n.answer} lines of attack in your first 7 pieces, averaged over your last 5 runs at ${n.pps} or more pieces per second. A run that fails counts as 0`,
    `Make at least ${n.app} lines of attack per piece, averaged over your last 3 full matches`,
    `Clear 40 lines in ${n.one} or faster, in one run`,
    `Clear 40 lines in ${n.two} or faster, in one run`,
    "Win a full match against the bot",
    "Win 3 of your last 5 full matches against the bot",
  ];
  it("says each goal in plain words with the gate's numbers", () => {
    const goals = (rank: Rank) => skillsFor(rank).flatMap((s) => s.levels.map((l) => l.goal));
    expect(goals("B")).toEqual(wording({ t: "89%", pps: "1.14", dig: "0.11", plain: "81%", best: "10", own: "2.2", answer: "2.7", app: "0.36", one: "1:19", two: "0:53" }));
    expect(goals("A")).toEqual(wording({ t: "79%", pps: "1.44", dig: "0.15", plain: "77%", best: "12", own: "2.7", answer: "3.8", app: "0.45", one: "0:53", two: "0:36" }));
  });
});

describe("skill status", () => {
  it("counts a level only after the ones before it", () => {
    const flat = skill("flat");
    const spar = times(3, emptyProgress(), "spar", { lastingHoles: 0.5, win: 1 });
    let status = skillStatus(flat, spar);
    expect(status.levels.map((l) => l.passed)).toEqual([false, false, false]);
    expect([status.current, status.done]).toEqual([0, false]);
    expect(status.levels[0].checks[0]).toEqual({ label: "Lasting holes per 100", value: null, target: 2, progress: 0 });
    status = skillStatus(flat, flat1(spar));
    expect(status.levels.map((l) => l.passed)).toEqual([true, false, false]);
    expect(status.current).toBe(1);
    status = skillStatus(flat, flat2(flat1(spar)));
    expect([status.levels.every((l) => l.passed), status.current, status.done]).toEqual([true, 2, true]);
  });
  it("keeps a level passed once it was met, however the next one goes", () => {
    const met = times(5, emptyProgress(), "match-dig", { vsPro: 1.4, pps: 0.8 });
    const later = times(5, met, "match-dig", { vsPro: 2.5, pps: 1.5 });
    const { levels, current } = skillStatus(skill("dig"), later);
    expect([levels[0].passed, levels[0].checks[0].value, current]).toEqual([true, 2.5, 1]);
    expect(activeSkills(skillsFor("B"), later).open).toHaveLength(3);
    // Both goals of a level have to be met by the same runs.
    const holes = times(3, emptyProgress(), "flat-stack", { lastingHoles: 1, wastedT: 1 });
    const split = times(3, holes, "flat-stack", { lastingHoles: 9, wastedT: 0.5 });
    expect(skillStatus(skill("flat"), split).levels[0].passed).toBe(false);
    const missed = times(10, vision1(emptyProgress()), "spin:hand", { accuracy: 0 });
    expect(skillStatus(skill("vision"), missed).current).toBe(1);
  });
  it("keeps a pass when the runs that earned it are gone", () => {
    const met = played(5, emptyProgress(), "match-dig", { vsPro: 1.4, pps: 0.8 });
    const later = played(45, met, "match-dig", { vsPro: 2.5, pps: 1.5 });
    expect(later.sessions).toHaveLength(MAX_PER_DRILL);
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    saveProgress(storage, later);
    for (const p of [later, loadProgress(storage), importProgress(exportProgress(later))!]) {
      expect(skillStatus(skill("dig"), p).levels.map((l) => l.passed)).toEqual([true, false, false]);
      expect(activeSkills(skillsFor("B"), p).open).toHaveLength(3);
    }
    // Damaged ones are dropped, and the rest still loads.
    data.set(PROGRESS_KEY, JSON.stringify({ ...later, passes: [null, 5, { level: "flat 0" }, ...later.passes!] }));
    expect(loadProgress(storage)).toEqual(later);
    // Nor does a rank that does not exist unlock anything.
    const flat = { level: "flat 0", rank: "Z", run: "x" };
    expect(activeSkills(skillsFor("B"), { ...later, passes: [flat] }).open)
      .toEqual(activeSkills(skillsFor("B"), { ...later, passes: [] }).open);
    data.set(PROGRESS_KEY, JSON.stringify({ ...later, passes: "x" }));
    expect(loadProgress(storage).sessions).toHaveLength(MAX_PER_DRILL);
  });
  it("asks for the goals of a new rank, but never locks a skill again", () => {
    // Enough for the first goal up to rank A, where it is 2.7.
    const p = played(45, played(5, emptyProgress(), "match-survive", { attack7: 3 }), "match-survive", { attack7: 0 });
    const passed = (rank: Rank) => skillStatus(skill("survive", rank), p).levels[0].passed;
    expect((["D", "B", "A", "S", "X+"] as const).map(passed)).toEqual([true, true, true, false, false]);
    for (const rank of ranks) expect(activeSkills(skillsFor(rank), p).open).toHaveLength(3);
    // Goals that are the same at every rank stay passed at every rank.
    const won = played(45, played(1, emptyProgress(), "spar", { win: 1 }), "spar", { win: 0 }, false);
    for (const rank of ranks) expect(skillStatus(skill("match", rank), won).current).toBe(1);
  });
  it("writes down the passes of runs that were saved without them", () => {
    // As from an older version or backup: three clean runs, then as many as there is room for.
    const bare = times(MAX_PER_DRILL - 3, flat1(emptyProgress()), "flat-stack", { lastingHoles: 5, wastedT: 1 });
    expect([bare.passes, skillStatus(skill("flat"), bare).levels[0].passed]).toEqual([undefined, true]);
    const data = new Map([[PROGRESS_KEY, exportProgress(bare)]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v) });
    const flat = (p: Progress) => skillStatus(skill("flat"), p).levels[0].passed;
    // The next run pushes the first clean one out.
    const next = { drillId: "flat-stack", durationMs: 1, completed: true, metrics: { lastingHoles: 5, wastedT: 1 } };
    expect(flat(recordSession(readProgress(), { ...next, id: "n", endedAt: ++at }))).toBe(true);
    const run = createRun(findDrill("flat-stack")!.drill, 1, defaultSettings());
    expect(flat(finishRun(localStorage, run, "m", ++at).progress)).toBe(true);
    vi.unstubAllGlobals();
  });
  it("forgets a pass when its run is replaced", () => {
    const four = played(4, emptyProgress(), "match-dig", { vsPro: 1.4 });
    const run = { id: "x", drillId: "match-dig", endedAt: ++at, durationMs: 1, completed: true, metrics: { vsPro: 1.4 } };
    const five = keepPasses(recordSession(four, run));
    expect(skillStatus(skill("dig"), five).current).toBe(1);
    const undone = keepPasses(recordSession(five, { ...run, completed: false, assisted: true as const }));
    expect(skillStatus(skill("dig"), undone).current).toBe(0);
  });
  it("gives runs with help places of their own", () => {
    const good = played(4, emptyProgress(), "match-dig", { vsPro: 1.4 });
    let p = good;
    for (let i = 0; i < 60; i++)
      p = recordSession(p, { id: `h${i}`, drillId: "match-dig", endedAt: ++at, durationMs: 1, completed: false,
        assisted: true, metrics: {} });
    expect(p.sessions).toHaveLength(4 + MAX_PER_DRILL);
    expect(skillStatus(skill("dig"), played(1, p, "match-dig", { vsPro: 1.4 })).current).toBe(1);
  });
  it("lets runs with help in other drills and games push out none that count", () => {
    const helped = (n: number, p: Progress, drillId: string) =>
      Array.from({ length: n }).reduce<Progress>((acc) => recordSession(acc, { id: `h${++at}`, drillId,
        endedAt: at, durationMs: 1, completed: false, assisted: true, metrics: {} }), p);
    let p = add(played(4, emptyProgress(), "match-dig", { vsPro: 1.4 }), FREEPLAY_ID, { pps: 1, app: 0.3 });
    for (let i = 0; i < MAX_TOTAL / MAX_PER_DRILL; i++) p = helped(MAX_PER_DRILL, p, `other-${i}`);
    p = helped(MAX_FREEPLAY, p, FREEPLAY_ID);
    expect(p.sessions.filter((s) => !s.assisted)).toHaveLength(5);
    expect(skillStatus(skill("dig"), played(1, p, "match-dig", { vsPro: 1.4 })).current).toBe(1);
    // The newest ones with help are still there, but not all of them.
    expect(p.sessions.at(-1)!.assisted).toBe(true);
    expect(p.sessions.length).toBeLessThan(MAX_FREEPLAY);
  });
  it("shows a level as passed only at ranks whose own goal was met", () => {
    // The slow run counts at B, where the average is 1.3 of 1.25, but not at A.
    const p = [1, 1, 2.5, 1, 1, 1].reduce((acc, vsPro) =>
      played(1, acc, "match-dig", { vsPro, pps: vsPro > 1 ? 1.2 : 1.5 }), emptyProgress());
    const passed = (rank: Rank) => skillStatus(skill("dig", rank), p).levels.map((l) => l.passed);
    expect([passed("B"), passed("A")]).toEqual([[true, false, false], [true, true, false]]);
  });
  it("counts only runs that came one after the other as the last few", () => {
    // Never more than 2 wins in 5, but the fastest one outlives the losses after it.
    const lost = (n: number, p: Progress) => played(n, p, "spar", { win: 0 }, false);
    const start = lost(3, played(1, emptyProgress(), "spar", { win: 1, timeMs: 1 }));
    const p = lost(38, played(2, start, "spar", { win: 1, timeMs: 9 }));
    expect(p.sessions).toHaveLength(MAX_PER_DRILL + 1);
    expect(skillStatus(skill("match"), p).levels.map((l) => l.passed)).toEqual([true, false]);
  });
  it("keeps a fast time and a win past the 40 runs saved for a drill", () => {
    const fast = add(emptyProgress(), "sprint-40", { timeMs: 50_000 });
    const slow = times(45, fast, "sprint-40", { timeMs: 100_000 });
    expect(slow.sessions).toHaveLength(MAX_PER_DRILL + 1);
    expect(skillStatus(skill("sprint"), slow).done).toBe(true);
    const lost = times(45, add(emptyProgress(), "spar", { win: 1 }), "spar", { win: 0 }, false);
    expect(skillStatus(skill("match"), lost).current).toBe(1);
    // A rewound or failed run is no best.
    const failed = times(45, add(emptyProgress(), "sprint-40", { timeMs: 1 }, false), "sprint-40", { timeMs: 9e4 });
    expect(failed.sessions).toHaveLength(MAX_PER_DRILL);
  });
  it("counts only runs at pace for level 2", () => {
    const slow = times(3, flat1(emptyProgress()), "flat-pace", { ...clean, pps: 1 });
    expect(skillStatus(skill("flat"), slow).current).toBe(1);
  });
  it("checks spin tiers as 8 of the last 10", () => {
    const some = times(9, emptyProgress(), "spin:hand", { accuracy: 1 });
    const check = skillStatus(skill("vision"), some).levels[0].checks[0];
    expect(check).toEqual({ label: "In your hand", value: 9, target: 8, progress: 0.9 });
    expect(skillStatus(skill("vision"), vision1(emptyProgress())).current).toBe(1);
  });
  it("counts lost matches, but not rewound wins", () => {
    const won = (p: Progress, n: number) => times(n, p, "spar", { win: 1 });
    const lost = (p: Progress, n: number) => times(n, p, "spar", { win: 0 }, false);
    const passed = (p: Progress) => skillStatus(skill("match"), p).levels.map((l) => l.passed);
    expect(passed(lost(won(emptyProgress(), 3), 2))).toEqual([true, true]);
    expect(passed(won(lost(emptyProgress(), 3), 2))).toEqual([true, false]);
    const rewound = times(5, emptyProgress(), "spar", { win: 1 }, false);
    expect(passed(rewound)).toEqual([false, false]);
  });
  it("counts a run that fails as the worst result", () => {
    const first = (id: string, p: Progress) => skillStatus(skill(id), p).levels[0];
    const mixed = (id: string, good: number, bad: Partial<Record<MetricId, number>>) =>
      [1, 0, 1, 0, 1, 0, 1, 0, 1].reduce<Progress>((p, ok) => {
        const metric = id === "match-survive" ? "attack7" : "vsPro";
        return add(p, id, ok ? { [metric]: good } : bad, !!ok);
      }, emptyProgress());
    // Topping out early uses few pieces, which must not look like a good run.
    const repair = first("repair", mixed("match-repair", 1.4, { vsPro: 0.3 }));
    expect([repair.passed, repair.checks[0].value]).toEqual([false, (3 * 1.4 + 2 * 3) / 5]);
    const survive = first("survive", mixed("match-survive", 3, { attack7: 3 }));
    expect([survive.passed, survive.checks[0].value]).toEqual([false, 9 / 5]);
    // At speed, a failed run that was too slow is left out like any other.
    const pace = gates(skill("dig").levels[1])[0];
    const withFail = (pps: number) => evaluateGate(
      times(1, times(5, emptyProgress(), "match-dig", { vsPro: 1, pps: 2 }), "match-dig", { pps }, false), pace).value;
    expect([withFail(2), withFail(0.5)]).toEqual([(4 + 3) / 5, 1]);
    // Nor does one count in which a move was undone.
    const undone = { id: "u", drillId: "match-dig", endedAt: ++at, durationMs: 1, completed: false,
      assisted: true as const, metrics: { pps: 2 } };
    const five = times(5, emptyProgress(), "match-dig", { vsPro: 1, pps: 2 });
    expect(evaluateGate(recordSession(five, undone), pace).value).toBe(1);
  });
  it("knows when a drill on a real board fails", () => {
    for (const id of ["dig", "repair"])
      for (const gate of skill(id).levels.slice(0, 2).flatMap(gates))
        expect(gate.failedAs, id).toBe(findDrill(gate.drillId)!.drill.failOn!.overPro);
  });
  it("leaves out a lost match in which a move was undone", () => {
    const spar = findDrill("spar")!.drill;
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const lose = (undo: boolean) => {
      const run = createRun(spar, 1, defaultSettings());
      const { game } = run.session;
      const drop = () => { game.keyDown("hardDrop"); game.keyUp("hardDrop"); run.session.tick(500); };
      drop();
      if (undo) run.retryFrom(0);
      for (let i = 0; i < 60 && run.session.status === "playing"; i++) drop();
      expect(run.session.status).not.toBe("playing");
      return finishRun(storage, run, `${undo}`, ++at).progress;
    };
    const win = gates(skill("match").levels[1])[0];
    const value = (p: Progress) => evaluateGate(times(4, p, "spar", { win: 1 }), win).value;
    expect(value(lose(true))).toBeNull();
    expect(value(lose(false))).toBe(0.8);
  });
});

describe("active skills", () => {
  const view = (p: Progress) => {
    const { active, open, locked } = activeSkills(skillsFor("B"), p);
    return { active: ids(active), open: ids(open), locked: ids(locked) };
  };
  it("opens one more skill for each level 1 passed", () => {
    expect(view(emptyProgress())).toEqual({
      active: ["flat", "vision"], open: ["flat", "vision"], locked: ["dig", "repair", "spike", "survive"],
    });
    expect(view(flat1(emptyProgress())).open).toEqual(["flat", "vision", "dig"]);
    expect(view(vision1(flat1(emptyProgress()))).open).toEqual(["flat", "vision", "dig", "repair"]);
    expect(ids(activeSkills(skillsFor("B"), flat1(emptyProgress())).keys)).toEqual(["vision", "dig"]);
  });
  it("puts the least progress first, but the last played skill before it", () => {
    const two = vision1(flat1(emptyProgress()));
    // Vision was played last; dig and repair are untouched.
    expect(view(two).active).toEqual(["vision", "dig", "repair"]);
    expect(view(add(two, "flat-pace", {})).active).toEqual(["flat", "dig", "repair"]);
    // A match feeds several skills, so it does not say which one was played.
    expect(view(add(two, "spar", { win: 1 })).active[0]).toBe("vision");
  });
  it("leaves out skills that are done", () => {
    const p = times(3, flat2(flat1(emptyProgress())), "spar", { lastingHoles: 0.5, win: 1 });
    expect(view(p).active).toEqual(["vision", "dig"]);
  });
});

describe("weakest area", () => {
  // A B player aims at A.
  const good = { lastingHoles: 0.9, wastedT: 0.89, digPerPiece: 0.11, plainClears: 0.81, best7: 10, app: 0.36 };
  it("is the number furthest off, on one scale for all ranks", () => {
    const poor = { lastingHoles: 1.7, wastedT: 0.89, digPerPiece: 0.11, plainClears: 0.81, best7: 2, app: 0.36 };
    expect(weakestArea(poor, "B")).toBe("spike");
    const x = RANK_NUMBERS.find((r) => r.rank === "X")!;
    expect(weakestArea({ ...x, lastingHoles: 0.5, best7: 4, app: 0.6 }, "U")).toBe("spike");
    expect(weakestArea({ ...good, app: 0.33, best7: 9.2 }, "B")).toBe("spike");
    expect(weakestArea({ ...good, app: 0.32, best7: 9.5 }, "B")).toBe("survive");
  });
  it("works where no rank lies between", () => {
    // C and D aim at B, X+ at itself.
    const b = RANK_NUMBERS[0];
    expect(weakestArea({ ...b, wastedT: 0.95, app: 0.15 }, "C")).toBe("survive");
    expect(weakestArea({ ...b, best7: 3, app: 0.29 }, "D")).toBe("spike");
    expect(weakestArea(b, "C")).toBeNull();
  });
  it("does not cap a big miss, or count a number that is better", () => {
    expect(weakestArea({ ...good, app: 0.01, wastedT: 0.94 }, "B")).toBe("survive");
    expect(weakestArea({ ...good, app: 9, best7: 9.9 }, "B")).toBe("spike");
    // A and S share their lasting holes, which does not make a small miss a big one.
    expect(weakestArea({ ...good, lastingHoles: 1 }, "A")).toBe("dig");
  });
  it("is null when all are reached, and skips missing numbers", () => {
    expect(weakestArea(good, "B")).toBeNull();
    expect(weakestArea({}, "B")).toBeNull();
    expect(weakestArea({ best7: 9 }, "B")).toBe("spike");
  });
});
