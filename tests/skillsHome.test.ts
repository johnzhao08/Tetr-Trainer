import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STAGES } from "../src/core/curriculum";
import type { Rank } from "../src/core/curriculum";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { evaluateGate, emptyProgress, PROGRESS_KEY, recordSession } from "../src/core/progress";
import type { Gate, MetricId, Progress } from "../src/core/progress";
import { forPlayer } from "../src/core/rankGoals";
import { defaultSettings } from "../src/core/settings";
import { keepPasses, levelFor, playsAtPace, skillsFor, startFor } from "../src/core/skills";
import { DrillScreen } from "../src/ui/DrillScreen";
import { DrillResults } from "../src/ui/DrillResults";
import { HomeScreen } from "../src/ui/HomeScreen";
import type { HomeTab } from "../src/ui/HomeTabs";
import { readPlayer, writePlayer } from "../src/ui/progressStorage";
import { levelRows } from "../src/ui/skillText";

let at = 0;
type Run = [string, Partial<Record<MetricId, number>>, boolean?, boolean?];
const add = (p: Progress, ...[drillId, metrics, completed = true, assisted]: Run) =>
  // As the app saves a run.
  keepPasses(recordSession(p, { id: `h${++at}`, drillId, endedAt: at, durationMs: 1, completed, metrics, ...(assisted && { assisted }) }));
const times = (n: number, p: Progress, ...run: Run) =>
  Array.from({ length: n }).reduce<Progress>((acc) => add(acc, ...run), p);
const clean = { lastingHoles: 1, wastedT: 0.5 };
const flat1 = (p: Progress) => times(3, p, "flat-stack", clean);
/** Every level of every skill passed, at B. */
function everything() {
  let p = flat1(emptyProgress());
  p = times(3, p, "flat-pace", { ...clean, pps: 1.2 });
  for (const t of ["hand", "setup-1", "setup-2", "triple", "all-spin-1", "donate-flat", "donate-upright", "donate-jl", "donate-mixed", "single", "mini", "all-spin-2"])
    p = times(10, p, `spin:${t}`, { accuracy: 1 });
  p = times(5, p, "match-dig", { vsPro: 1, pps: 1.2 });
  p = times(5, p, "match-repair", { vsPro: 1, pps: 1.2 });
  p = times(5, p, "match-spike", { proAttack: 1, pps: 1.2 });
  p = times(5, p, "match-survive", { attack7: 9, pps: 1.2 });
  p = times(2, p, "sprint-40", { timeMs: 30000 });
  return times(5, p, "spar", { win: 1, lastingHoles: 0, wastedT: 0, digPerPiece: 1, plainClears: 0, best7: 20, app: 1 });
}

const memory = (saved: Record<string, string> = {}) => {
  const m = new Map(Object.entries(saved));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
};
afterEach(() => vi.unstubAllGlobals());

const noop = () => {};
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
function home(progress: Progress, tab: HomeTab = "train", rank: Rank | null = null) {
  memory({ [PROGRESS_KEY]: JSON.stringify(progress) });
  return text(renderToString(createElement(HomeScreen, {
    tab, onTab: noop, player: { version: 1, rank }, onPlayer: noop, onStart: noop,
    freeplayActive: false, onFreeplay: noop, onReplay: noop, onOpen: noop, instantSoftDrop: false,
    onReviewOpener: noop, onHandling: noop, onDecision: noop, onDrill: noop,
    onVision: noop, onSpinVision: noop, onPuzzle: noop, onPuzzleSet: noop,
    onLesson: noop, onSettings: noop,
  })));
}

describe("failed runs", () => {
  const gate: Gate = { drillId: "match-dig", metric: "vsPro", target: 1.5, over: { recent: 2 }, failedAs: 3 };
  const good = add(emptyProgress(), "match-dig", { vsPro: 1 });
  it("count as the set value", () => {
    expect(evaluateGate(add(good, "match-dig", { vsPro: 1.2 }, false), gate).value).toBe(2);
  });
  it("never count when assisted", () => {
    expect(evaluateGate(add(good, "match-dig", {}, false, true), gate).value).toBeNull();
  });
  it("are left out without the field", () => {
    const plain = { ...gate, failedAs: undefined };
    expect(evaluateGate(add(good, "match-dig", { vsPro: 3 }, false), plain).value).toBeNull();
  });
  it("are set on the match board drills", () => {
    const failedAs = (id: string) =>
      skillsFor("S").find((s) => s.id === id)!.levels.slice(0, 2)
        .map((l) => ("gates" in l ? l.gates[0].failedAs : null));
    expect(["dig", "repair", "spike", "survive"].map(failedAs)).toEqual([[3, 3], [3, 3], [0, 0], [0, 0]]);
  });
});

describe("rank picker", () => {
  it("saves the picked rank", () => {
    memory();
    expect(writePlayer({ version: 1, rank: "SS" })).toBe(true);
    expect(readPlayer().rank).toBe("SS");
  });
  it("shows the estimate and what the goals aim at", () => {
    const runs = add(emptyProgress(), "flat-stack", { pps: 1.6, app: 0.49 });
    const auto = home(runs);
    expect(auto).toContain("Goals are what SS players do.");
    expect(auto).toMatch(/<option value="" selected="">S, worked out from your runs<\/option>/);
    const picked = home(runs, "train", "U");
    expect(picked).toContain("Goals are what X players do.");
    expect(picked).toContain('<option value="U" selected="">U</option>');
    const low = home(runs, "train", "D");
    expect(low).toContain("Goals are what B players do.");
    expect(low).toContain('<option value="D" selected="">D</option>');
  });
});

describe("skills home", () => {
  it("shows a new player the first skill with its goal, and the level of the others", () => {
    const html = home(emptyProgress());
    const [flat, vision] = skillsFor("B");
    expect(html).toContain(flat.levels[0].goal);
    expect(html).toContain("Level 1 of 3: No clock");
    expect(html).toContain("0 of 3 runs played");
    expect(html).toContain("Level 1 of 5: First spins");
    expect(html).not.toContain(vision.levels[0].goal);
    // Nothing is behind an empty bar.
    expect(html).not.toContain("progressbar");
  });
  it("uses the goals of the picked rank and shows where the player is", () => {
    const p = times(3, emptyProgress(), "flat-stack", { lastingHoles: 3.4, wastedT: 0.5 });
    const html = home(p, "train", "S");
    const flat = skillsFor("S")[0];
    expect(html).toContain(flat.levels[0].goal);
    expect(html).toContain("Your last 3 runs, lasting holes per 100: 3.4");
    for (const bar of html.match(/role="progressbar"[^>]*>/g)!) expect(bar).toContain("aria-valuetext");
  });
  it("counts the runs on the way to an average, only those at pace for level 2", () => {
    const slow = times(2, emptyProgress(), "match-dig", { vsPro: 2, pps: 0.5 });
    const p = times(1, slow, "match-dig", { vsPro: 1, pps: 2 });
    const [calm, fast] = skillsFor("B").find((s) => s.id === "dig")!.levels;
    const row = (l: typeof calm) => levelRows(l, { passed: false, checks: [
      { label: "", value: null, target: 1, progress: 0 }] }, p)[0].text;
    expect(row(calm)).toBe("3 of 5 runs played");
    expect(row(fast)).toBe("1 of 5 runs at this speed played");
  });
  it("does not round a number up to a goal it missed", () => {
    const dig = (vsPro: number) => home(times(5, flat1(emptyProgress()), "match-dig", { vsPro, pps: 1 }));
    expect(dig(1.504)).toContain("Your last 5 runs: just over 1.50x<");
    expect(dig(1.52)).toContain("Your last 5 runs: 1.52x<");
    const [level] = skillsFor("B").find((s) => s.id === "spike")!.levels;
    const row = (value: number, progress: number) => levelRows(level, { passed: false, checks: [
      { label: "", value, target: 0.6, progress }] }, emptyProgress())[0].text;
    expect([row(0.5998, 0.9997), row(0.6, 1)]).toEqual(["Your last 5 runs: just under 60.0%", "Your last 5 runs: 60.0%"]);
  });
  it("says once, in the goal, what a failed run counts as", () => {
    const p = times(5, flat1(emptyProgress()), "match-dig", { vsPro: 2, pps: 1 });
    const html = home(p);
    expect(html).toContain("averaged over your last 5 runs. A run that fails counts as 3x");
    expect(html).toContain("Your last 5 runs: 2.00x<");
  });
  it("lists finished skills and still opens when everything is done", () => {
    const html = home(everything());
    expect(html).toContain("Every skill is done");
    expect(html.match(/All levels passed/g)!.length).toBeGreaterThanOrEqual(6);
    expect(html).not.toContain("Locked");
  });
  it("opens with progress saved before skills", () => {
    const old = {
      version: 1,
      sessions: [{ id: "a", drillId: "cheese-10", endedAt: 1, durationMs: 9, completed: true, metrics: { piecesPerGarbage: 3 } }],
    } as Progress;
    expect(home(old)).toContain("Next up: Flat stacking");
  });
  it("keeps the old drills under More drills, closed", () => {
    const html = home(emptyProgress(), "learn");
    expect(html).toContain('<details class="more"><summary>More drills</summary>');
    for (const drill of STAGES.flatMap((s) => s.drills)) expect(html).toContain(drill.title);
    expect(html).not.toContain("gates met");
    expect(html).not.toContain('role="progressbar"');
  });
});

describe("starting a skill", () => {
  it("gives a level 2 drill the next rank's pace, however it is opened", () => {
    const paced = (p: Progress, id: string) => playsAtPace("B", p, id);
    const calm = times(5, emptyProgress(), "match-dig", { vsPro: 1, pps: 0.5 });
    expect([paced(emptyProgress(), "match-dig"), paced(calm, "match-dig")]).toEqual([false, true]);
    // Still there once both levels are passed; not in a drill without a speed to reach.
    expect(paced(everything(), "match-dig")).toBe(true);
    for (const id of ["flat-stack", "sprint-40", "spar", "cheese-10"]) expect(paced(everything(), id), id).toBe(false);
    const dig = findDrill("match-dig")!.drill;
    expect(forPlayer(dig, "S", true).targetPps).toBe(1.98);
    // D and C aim at B, the same as the goals.
    expect(forPlayer(dig, "D", true).targetPps).toBe(1.07);
    expect(forPlayer(dig, "S").targetPps).toBeUndefined();
  });
  it("opens the first spin tier not yet passed", () => {
    const [first] = skillsFor("B")[1].levels;
    const p = times(10, emptyProgress(), "spin:hand", { accuracy: 1 });
    expect(startFor(first, p)).toEqual({ kind: "spin", tier: "setup-1" });
  });
  it("knows which level a run belongs to", () => {
    const of = (p: Progress, id: string) => {
      const found = levelFor("B", p, id);
      return found && [found.skill.id, found.index];
    };
    expect(of(emptyProgress(), "match-dig")).toEqual(["dig", 0]);
    expect(of(times(5, emptyProgress(), "match-dig", { vsPro: 1 }), "match-dig")).toEqual(["dig", 1]);
    expect(of(emptyProgress(), "flat-pace")).toEqual(["flat", 1]);
    expect(of(emptyProgress(), "spar")).toEqual(["match", 0]);
    expect(of(emptyProgress(), "cheese-10")).toBeNull();
  });
  it("keeps the skill a match was opened for", () => {
    const [flat] = skillsFor("B");
    const start = startFor(flat.levels[2], emptyProgress());
    expect(start).toEqual({ kind: "drill", id: "spar", skill: "flat" });
    expect(startFor(skillsFor("B").at(-1)!.levels[0], emptyProgress())).toEqual({ kind: "drill", id: "spar" });
    const found = levelFor("B", emptyProgress(), "spar", "flat")!;
    expect([found.skill.id, found.index]).toEqual(["flat", 2]);
    // Something else than a skill that has a match is the match itself.
    for (const none of [undefined, "sprint", "nothing"]) expect(levelFor("B", emptyProgress(), "spar", none)!.skill.id).toBe("match");

    memory();
    const intro = text(renderToString(createElement(DrillScreen, {
      id: "spar", skill: "flat", player: { version: 1, rank: "B" }, settings: defaultSettings(), onHome: noop,
    })));
    expect(intro).toContain("Flat stacking, level 3 of 3: In a match");
    expect(intro).toContain("Leave at most");
    const html = results("spar", emptyProgress(), { lastingHoles: 0.1, win: 0 }, "topOut", "flat");
    expect(html).toMatch(/Level 3 of 3: In a match.*Lasting holes per 100/);
  });
});

function results(
  id: string,
  progress: Progress,
  metrics?: Partial<Record<MetricId, number>>,
  endReason: DrillSession["endReason"] = null,
  skill?: string,
) {
  const { drill, stage } = findDrill(id)!;
  const session = new DrillSession(drill, 1, defaultSettings());
  session.status = "complete";
  session.endReason = endReason;
  if (metrics) session.metrics = () => metrics;
  return text(renderToString(createElement(DrillResults, {
    session, stage, skill, before: [], rank: "S", onRetry: noop, onRetryFrom: noop,
    onStart: noop, onNext: noop, onPractise: () => "none" as const,
    outcome: { progress, priorBest: null, newBest: false, assisted: false, saved: true },
  })));
}

describe("skill results", () => {
  it("offers the next level after passing one", () => {
    const html = results("flat-stack", flat1(emptyProgress()));
    expect(html).toContain("Level 1 of 3: No clock");
    expect(html).toMatch(/<h2[^>]*>Level 1 passed</);
    expect(html).toContain("Next level: At speed");
    expect(html).not.toContain("Goals of");
  });
  it("says once that a level is passed, not after every later run", () => {
    const bad = { lastingHoles: 9, wastedT: 1 };
    // Also once the runs that passed it are no longer saved.
    for (const later of [3, 45]) {
      const html = results("flat-stack", times(later, flat1(emptyProgress()), "flat-stack", bad));
      expect(html).toContain("Average of your last 3 runs: 9 and 100%.");
      expect(html).not.toContain("Level 1 passed");
      expect(html).toContain("Next level: At speed");
    }
  });
  it("names every level a run passed and offers the first one left", () => {
    const run = (ms: number) => results("sprint-40", add(emptyProgress(), "sprint-40", { timeMs: ms }));
    // At S rank the two times are 36 and 29 seconds.
    expect(run(30_000)).toMatch(/<h2[^>]*>Level 1 passed<.*Next level: Toward/);
    const both = run(20_000);
    expect(both).toMatch(/<h2[^>]*>Levels 1 and 2 passed<.*40 lines is done\./);
    expect(both).not.toContain("Next level");
    // Level 2 was already met, and waited for level 1.
    const fast = times(3, emptyProgress(), "flat-pace", { ...clean, lastingHoles: 0, wastedT: 0, pps: 2 });
    const flat = (p: Progress) => results("flat-stack", times(3, p, "flat-stack", { lastingHoles: 0, wastedT: 0 }));
    expect(flat(fast)).toMatch(/<h2[^>]*>Levels 1 and 2 passed<.*Next level: In a match/);
    expect(flat(times(3, fast, "spar", { lastingHoles: 0 })))
      .toMatch(/<h2[^>]*>Levels 1, 2 and 3 passed<.*Flat stacking is done\./);
  });
  it("offers no next level before one is passed", () => {
    const html = results("flat-stack", add(emptyProgress(), "flat-stack", clean));
    expect(html).toContain("Level 1 of 3: No clock");
    expect(html).not.toContain("Next level");
  });
  it("names the weakest area after a full match", () => {
    const metrics = { lastingHoles: 0.5, wastedT: 0.81, digPerPiece: 0.2, plainClears: 0.5, best7: 14, app: 0.6, win: 1 };
    const html = results("spar", add(emptyProgress(), "spar", metrics), metrics);
    expect(html).toContain("Furthest from SS: T pieces. You wasted 81%, SS players waste 66%.");
    expect(html).toContain("Practise Spin vision");
  });
  it("does not call attack sent that was used up by garbage", () => {
    const metrics = { lastingHoles: 0, wastedT: 0, digPerPiece: 1, plainClears: 0, best7: 6, app: 0.9, win: 0 };
    const html = results("spar", add(emptyProgress(), "spar", metrics), metrics);
    expect(html).toContain("Your best 7 pieces made 6 lines of attack, SS players make 13.5.");
  });
  it("says who won a match", () => {
    const title = (end: DrillSession["endReason"]) =>
      results("spar", emptyProgress(), {}, end).match(/<h2[^>]*>([^<]*)/)![1];
    expect(title("opponentKO")).toBe("You won");
    expect(title("topOut")).toBe("You lost");
    expect(title("time")).toBe("No winner");
  });
});
