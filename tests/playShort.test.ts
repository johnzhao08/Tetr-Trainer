// What a drill and freeplay show before and while you play: little enough to
// read at a glance, with the rest behind a click.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoachLog } from "../src/core/coachLog";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { clockText } from "../src/core/drillView";
import { Game } from "../src/core/game";
import { emptyProgress, recordSession } from "../src/core/progress";
import type { Progress } from "../src/core/progress";
import { goalAims } from "../src/core/runGoals";
import { defaultSettings } from "../src/core/settings";
import { skillsFor } from "../src/core/skills";
import { DrillGoal, DrillHud } from "../src/ui/DrillHud";
import { DrillIntro } from "../src/ui/DrillIntro";
import { FreeplayScreen } from "../src/ui/FreeplayScreen";
import type { Pressure } from "../src/ui/FreeplayStats";
import { closed, visible, wordCount } from "./support/visible";

const noop = () => {};
const html = (node: ReturnType<typeof createElement>) => renderToString(node).replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
const session = (id: string) => new DrillSession(findDrill(id)!.drill, 1, defaultSettings());
const tiles = (page: string) => [...page.matchAll(/<dt[^>]*>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<.*/, ""));

describe("the page before a drill", () => {
  const intro = (id: string, progress: Progress = emptyProgress()) => {
    const { drill: def, stage } = findDrill(id)!;
    return html(createElement(DrillIntro, { def, stage, progress, active: false, bestKey: "B", onStart: noop }));
  };

  it("says the goal first, right above the button", () => {
    const page = intro("flat-stack");
    expect(page).toMatch(/<h2[^>]*>Level 1 of 3: No clock<\/h2><p[^>]*>Leave at most 2 lasting holes/);
    expect(page.indexOf("Leave at most")).toBeLessThan(page.indexOf(">Start<"));
    for (const later of ["Keep the surface flat.", "Why this helps", "Stuck?"]) expect(page.indexOf(later), later).toBeGreaterThan(page.indexOf(">Start<"));
    // The header has the title already. It was 147 words with it.
    expect(visible(page)).not.toContain("Flat stacking");
    expect(wordCount(page)).toBeLessThan(90);
  });

  it("keeps the reasons and the goals of the whole stage behind a click", () => {
    expect(closed(intro("flat-stack"))).toEqual(["Why this helps"]);
    const cheese = intro("cheese-10");
    expect(closed(cheese)).toEqual(["Why this helps", expect.stringMatching(/^Goals of /)]);
    // Without a level, what ends the drill is the title, and its goal is written as on the results.
    expect(cheese).toMatch(/<h2[^>]*>Dig out all the garbage<\/h2><p[^>]*>Pieces per garbage line: 3 or less\. One run is enough\.<\/p>/);
    expect(intro("quads-40l")).toContain("Time: 1:30 or less. Rule breaks: none. One run is enough.");
  });

  it("says for each goal how many runs it takes, where that differs", () => {
    expect(visible(intro("tsd-hunt"))).toMatch(/TSD rate: 40% or more\. One run is enough\. Holes per 100: 4 or less\. Averaged over your last 3 runs\./);
  });

  it("never hides a rule", () => {
    expect(visible(intro("quads-40l"))).toContain("Fails after 3 rule breaks.");
    // Said once, and as the drill counts it: a spin that clears two lines is a break too.
    expect(visible(intro("quads-40l")).match(/breaks the rule[^.]*\./g)).toEqual(["breaks the rule, spins included."]);
    expect(visible(intro("no-hold-40l")).match(/breaks the rule/g)).toHaveLength(1);
  });

  it("names a best only once there is one", () => {
    expect(visible(intro("sprint-40"))).not.toMatch(/your best|none yet/i);
    const ran = recordSession(emptyProgress(), { id: "a", drillId: "sprint-40", endedAt: 1, durationMs: 1, completed: true, metrics: { timeMs: 61_230 } });
    expect(visible(intro("sprint-40", ran))).toContain("Time, your best: 1:01.23.");
  });
});

describe("a running drill", () => {
  const [flat] = skillsFor("B");
  const gates = "gates" in flat.levels[0] ? flat.levels[0].gates : [];

  it("shows what is left and what to reach, in as few words as the results", () => {
    expect(goalAims(gates)).toEqual([
      { label: "Lasting holes per 100", goal: "2 or less" },
      { label: "Wasted T", goal: "89% or less" },
    ]);
    const run = session("flat-stack");
    const page = html(createElement(DrillGoal, { session: run, state: run.game.state, stage: null, gates }));
    expect(visible(page)).toMatch(/Pieces left 100 .*2 or less.*89% or less/i);
    expect(wordCount(page)).toBeLessThan(20);
  });

  it("keeps how many matches to win in sight", () => {
    const run = session("spar");
    const match = skillsFor("B").at(-1)!;
    const goal = (level: (typeof match.levels)[number]) => visible(html(createElement(DrillGoal, {
      session: run, state: run.game.state, stage: null, gates: "gates" in level ? level.gates : [],
    })));
    expect(goal(match.levels[0])).toContain("Top out the opponent within 6 minutes.");
    expect(goal(match.levels[1])).toMatch(/Matches won 3 of your last 5/);
  });

  it("says how a drill without a goal ends", () => {
    const run = session("clean-100");
    expect(visible(html(createElement(DrillGoal, { session: run, state: run.game.state, stage: null })))).toContain("Place 100 pieces.");
  });

  it("shows only live numbers that the drill measures", () => {
    const hud = (id: string, chain: { b2b?: number; combo?: number } = {}) => {
      const run = session(id);
      return html(createElement(DrillHud, { session: run, state: { ...run.game.state, ...chain } }));
    };
    expect(tiles(hud("flat-stack"))).toEqual(["PPS", "APP", "B2B"]);
    expect(tiles(hud("sprint-40"))).toEqual(["PPS", "B2B"]);
    expect(tiles(hud("finesse-live"))).toEqual(["Finesse", "PPS", "B2B"]);
    expect(visible(hud("flat-stack"))).not.toMatch(/Combo|Surge/);
    expect(visible(hud("flat-stack", { combo: 3, b2b: 4 }))).toMatch(/Combo 3.*Surge charged/);
  });
});

describe("freeplay", () => {
  const page = (pressure: Pressure = "off") => html(createElement(FreeplayScreen, {
    session: new Game(5), coachLog: new CoachLog(300), pressure, onPressure: noop, onHome: noop,
  }));

  it("shows four numbers, and the rest behind a click", () => {
    const all = page();
    expect(tiles(all).slice(0, 4)).toEqual(["Lines", "PPS", "APP", "B2B"]);
    // None is there twice.
    expect(new Set(tiles(all)).size).toBe(tiles(all).length);
    expect(closed(all)).toEqual(["More numbers", "Options"]);
    // It was 86 words.
    expect(wordCount(all)).toBeLessThan(60);
  });

  it("keeps the way it plays in sight", () => {
    expect(page()).toMatch(/Mode.*<select.*<option value="off" selected="">No gravity<\/option>/s);
    expect(visible(page("spar"))).toContain("Bot at your level");
  });

  it("says what is saved, next to the switch for it", () => {
    expect(visible(page())).not.toContain("Save games");
    expect(page()).toContain("Games of 40 pieces or more. The coach keeps count of your mistakes either way.");
  });
});

it("writes a clock in minutes and seconds", () => {
  expect([0, 59_999, 61_000, 600_000].map(clockText)).toEqual(["0:00", "0:59", "1:01", "10:00"]);
});
