import { describe, expect, it } from "vitest";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { constraintLines } from "../src/core/drillView";
import { Game } from "../src/core/game";
import { matchRank, OPENINGS, PAST_OPENING, pickOpening } from "../src/core/matchOpenings";
import { Opponent } from "../src/core/opponent";
import type { ScriptedClear } from "../src/core/opponent";
import { forPlayer, RANK_NUMBERS, rankLine } from "../src/core/rankGoals";
import { defaultSettings } from "../src/core/settings";
import { playGreedy } from "./support/greedy";

const drill = () => findDrill("survive-opener")!.drill;

describe("an opponent that repeats recorded clears", () => {
  const script: ScriptedClear[] = [[1000, 2, 1, 0], [1500, 0, 1, -1], [2500, 5, 2, 0]];
  const rival = (more = {}) => new Opponent(7, { apm: 60, script, ...more });

  it("sends each attack at its time and nothing for a clear without one", () => {
    const o = rival();
    expect(o.advance(999)).toEqual([]);
    expect(o.advance(2)).toEqual([2]);
    expect(o.state.b2b).toBe(0);
    expect(o.advance(1000)).toEqual([]);
    expect(o.state.b2b).toBe(-1);
    expect(o.advance(500)).toEqual([5]);
    expect(o.state.b2b).toBe(0);
  });

  it("plays on at its own rate once the recording is over", () => {
    const o = rival();
    o.advance(2500);
    const later = Array.from({ length: 60 }, () => o.advance(1000)).flat();
    const lines = later.reduce((n, l) => n + l, 0);
    expect(lines).toBeGreaterThan(50);
    expect(lines).toBeLessThan(70);
  });

  it("clears its own incoming garbage first", () => {
    const o = new Opponent(7, { apm: 60, script: [[200, 6, 2, 0]], receives: true });
    o.receive(1);
    // Before that line can land, the attack of 6 clears it.
    expect(o.advance(201)).toEqual([5]);
    expect(o.state.dirt).toBe(0);
  });

  it("cannot be topped out before the recording is over", () => {
    const o = rival({ receives: true });
    o.receive(30);
    o.advance(2400);
    expect(o.state).toMatchObject({ alive: true, height: 19 });
    o.advance(3000);
    expect(o.state.alive).toBe(false);
  });

  it("goes back with undo, so an attack comes again at its time", () => {
    const game = new Game(1, defaultSettings(), { opponent: { seed: 1, apm: 60, script: [[1000, 6, 2, 0], [1200, 5, 2, 1]] } });
    const coming = () => game.state.incoming.map((e) => e.lines);
    game.tick(1100);
    expect(coming()).toEqual([6]);
    game.keyDown("hardDrop");
    game.tick(200);
    expect(coming()).toContain(5);
    game.undo();
    expect(coming()).toEqual([6]);
    game.tick(200);
    expect(coming()).toEqual([6, 5]);
  });
});

describe("the recorded openings", () => {
  it("has ten for every rank from B up, each a list of clears in order", () => {
    expect(Object.keys(OPENINGS)).toEqual(RANK_NUMBERS.map((r) => r.rank));
    for (const list of Object.values(OPENINGS)) {
      expect(list).toHaveLength(10);
      for (const { clears, month, pps, apm, ...rest } of list) {
        // Nothing else, such as who played it.
        expect(rest).toEqual({});
        expect(month).toMatch(/^202\d-\d\d$/);
        expect(pps).toBeGreaterThan(0.5);
        expect(apm).toBeGreaterThan(10);
        expect(clears.every(([at], i) => at > (clears[i - 1]?.[0] ?? 0))).toBe(true);
        expect(clears.every(([, attack, cleared, b2b]) => attack >= 0 && cleared >= 1 && cleared <= 4 && b2b >= -1)).toBe(true);
      }
    }
  });

  it("is picked by the seed, and B rank stands in below B", () => {
    expect(pickOpening("S", 13)).toEqual({ rank: "S", ...OPENINGS.S[3] });
    expect(pickOpening("D", 2)).toEqual({ rank: "B", ...OPENINGS.B[2] });
  });

  it("asks for more attack the higher the rank", () => {
    const goals = RANK_NUMBERS.map(({ rank }) => PAST_OPENING[matchRank(rank)]);
    expect(goals).toEqual([...goals].sort((a, b) => a - b));
  });
});

describe("the drill against them", () => {
  const session = (seed: number) => new DrillSession(forPlayer(drill(), "A"), seed, defaultSettings());

  it("faces a player of your rank, another one with another seed", () => {
    const run = session(4);
    expect(run.opening).toEqual(pickOpening("A", 4));
    const [at, attack] = OPENINGS.A[4].clears.find(([, lines]) => lines > 0)!;
    run.tick(at + 20);
    expect(run.game.state.incoming.map((e) => e.lines)).toEqual([attack]);
    run.restart(5);
    expect(run.opening).toEqual(pickOpening("A", 5));
    expect(run.game.state.opponent).toMatchObject({ clock: 0, size: OPENINGS.A[5].clears[0][1], wait: OPENINGS.A[5].clears[0][0], surge: true });
  });

  it("is passed by staying alive for 35 pieces and failed by topping out", () => {
    const { drill: def, stage } = findDrill("survive-opener")!;
    expect(def.end).toEqual({ pieces: 35 });
    expect(stage.gates.some((g) => g.drillId === def.id)).toBe(false);
    const run = session(4);
    // Stacking in the middle ends it long before.
    for (let i = 0; i < 35 && run.status === "playing"; i++) {
      run.keyDown("hardDrop");
      run.keyUp("hardDrop");
    }
    expect(run.status).toBe("failed");
    expect(run.endReason).toBe("topOut");
    const alive = session(5);
    playGreedy(alive, 34);
    expect(alive.status).toBe("playing");
    playGreedy(alive, 1);
    expect([alive.status, alive.endReason]).toEqual(["complete", "pieces"]);
  });

  it("explains the opponent and compares with those who got past one", () => {
    const def = forPlayer(drill(), "A");
    const rules = constraintLines(def).join(" ");
    expect(rules).toContain("The opponent repeats the attacks of a real A rank player");
    expect(rules).not.toContain("APM");
    expect(rankLine(def, { attack: 6, pieces: 12 }, "A")).toEqual([
      "When A rank players got past such an opener, half the time they made 10 or more lines of attack in 35 pieces. You made 6 in 12.",
    ]);
  });
});
