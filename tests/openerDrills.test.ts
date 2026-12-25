import { describe, expect, it } from "vitest";
import { RANK_BENCHMARKS, STAGES } from "../src/core/curriculum";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { constraintLines } from "../src/core/drillView";
import { matchRank, OPENER_ROUNDS, PAST_OPENER, pickRound } from "../src/core/matchOpenings";
import type { OpenerName } from "../src/core/matchOpenings";
import { OPENER_CARDS } from "../src/core/openerCards";
import { drillAgainst, OPENER_DRILLS } from "../src/core/openerDrills";
import { Opponent } from "../src/core/opponent";
import { forPlayer, RANK_NUMBERS, rankLine } from "../src/core/rankGoals";
import { defaultSettings } from "../src/core/settings";
import { playGreedy } from "./support/greedy";

const NAMES = Object.keys(OPENER_ROUNDS) as OpenerName[];
const pace = (rank: string) => RANK_BENCHMARKS.find((b) => b.rank === rank)!.pps;

describe("the recorded rounds of each opener", () => {
  it("covers every card but the one hardly anybody starts with", () => {
    expect(NAMES).toEqual(OPENER_CARDS.map((c) => c.id).filter((id) => id !== "mechanical-tsd"));
  });

  it("holds clears in order and nothing that tells who played", () => {
    for (const name of NAMES) {
      expect(OPENER_ROUNDS[name].length, name).toBeGreaterThanOrEqual(5);
      for (const { rank, month, pps, apm, clears, ...rest } of OPENER_ROUNDS[name]) {
        expect(rest).toEqual({});
        expect(matchRank(rank)).toBe(rank);
        expect(month).toMatch(/^2026-1[12]$/);
        expect(pps).toBeGreaterThan(0.5);
        expect(apm).toBeGreaterThan(10);
        expect(clears.every(([at], i) => at > (clears[i - 1]?.[0] ?? 0))).toBe(true);
        expect(clears.every(([, attack, cleared, b2b]) => attack >= 0 && cleared >= 1 && cleared <= 4 && b2b >= -1)).toBe(true);
      }
    }
  });

  it("lasts for a run at three quarters of the rank's speed", () => {
    for (const name of NAMES) for (const { pps, clears } of OPENER_ROUNDS[name]) {
      const pieces = (clears[clears.length - 1][0] / 1000) * pps;
      expect(35 / pieces, name).toBeLessThan(0.75);
    }
  });

  it("attacks when the card says, by the pieces their speed allows", () => {
    // The first attack of each picture, give or take 5 pieces: the speed is an average.
    for (const name of NAMES.filter((n) => n !== "pco")) {
      const first = OPENER_CARDS.find((c) => c.id === name)!.steps.find((s) => s.spin)!;
      for (const { pps, clears } of OPENER_ROUNDS[name]) {
        const [at, attack] = clears.find((c) => c[1] >= 2)!;
        expect(Math.abs((at / 1000) * pps - first.piece!), `${name}, ${attack} at ${at}`).toBeLessThanOrEqual(5);
      }
    }
  });
});

describe("the round a run repeats", () => {
  it("is one of the player's part of the ranks, at the pace of their rank", () => {
    const low = OPENER_ROUNDS["sdpc-c-spin"].filter((r) => ["B", "A", "S", "SS"].includes(r.rank));
    expect(low.length).toBeGreaterThan(1);
    for (let seed = 0; seed < low.length + 1; seed++) {
      const real = low[seed % low.length], got = pickRound("sdpc-c-spin", "A", seed);
      expect(got).toMatchObject({ rank: real.rank, month: real.month, pps: pace("A") });
      const slower = real.pps / pace("A");
      expect(got.apm).toBeCloseTo(real.apm / slower);
      expect(got.clears.map(([, ...rest]) => rest)).toEqual(real.clears.map(([, ...rest]) => rest));
      got.clears.forEach(([at], i) => expect(at).toBeCloseTo(real.clears[i][0] * slower));
    }
  });

  it("comes from any rank when nobody of theirs was seen with the opener", () => {
    expect(OPENER_ROUNDS["honey-cup"].every((r) => r.rank === "X+")).toBe(true);
    expect(pickRound("honey-cup", "S", 1)).toMatchObject({ rank: "X+", pps: pace("S") });
  });

  it("is that of B rank below B", () => {
    expect(pickRound("lst", "D", 3)).toEqual(pickRound("lst", "B", 3));
  });
});

describe("a drill for each opener", () => {
  it("is found by its id but stays out of the list of drills", () => {
    expect(OPENER_DRILLS.map((d) => d.against)).toEqual(NAMES);
    const listed = STAGES.flatMap((s) => s.drills);
    for (const def of OPENER_DRILLS) {
      expect(findDrill(def.id)).toMatchObject({ drill: { title: def.title }, stage: { id: "pressure" } });
      expect(listed).not.toContain(def);
    }
  });

  it("tells what to do in the words of the card", () => {
    for (const card of OPENER_CARDS.filter((c) => c.id !== "mechanical-tsd")) {
      const def = findDrill(drillAgainst(card.id))!.drill;
      expect(def.title).toBe(`Against: ${card.name}`);
      expect(def.how).toEqual(expect.arrayContaining([...card.answer]));
      expect(def.why).toContain(card.bags!.join(", "));
    }
  });

  it("sends whoever faces mechanical T-spins to the T-spin player", () => {
    expect(drillAgainst("mechanical-tsd")).toBe("versus-tspinner");
  });

  it("repeats the round of its seed", () => {
    const def = forPlayer(findDrill(drillAgainst("lst"))!.drill, "S");
    const run = new DrillSession(def, 4, defaultSettings());
    expect(run.opening).toEqual(pickRound("lst", "S", 4));
    const [at, attack] = run.opening!.clears[0];
    run.tick(at + 20);
    expect(run.game.state.incoming.map((e) => e.lines)).toEqual([attack]);
    run.restart(5);
    expect(run.opening).toEqual(pickRound("lst", "S", 5));
  });

  it("does not let a slow player wait until the recording is over", () => {
    const { clears, apm, pps } = pickRound("tki", "X+", 0);
    const def = forPlayer(findDrill(drillAgainst("tki"))!.drill, "X+");
    const foe = new Opponent(1, { ...def.options!.opponent!, script: clears, apm, pps });
    foe.advance(clears[clears.length - 1][0]);
    const later = foe.advance(60000).reduce((a, b) => a + b, 0);
    expect(later / apm).toBeGreaterThan(0.8);
    expect(later / apm).toBeLessThan(1.2);
    expect(constraintLines(def).join(" ")).toContain("When the recording ends, they go on at the same rate.");
  });

  it("is passed by staying alive for 35 pieces", () => {
    const run = new DrillSession(forPlayer(OPENER_DRILLS[0], "B"), 5, defaultSettings());
    playGreedy(run, 35);
    expect([run.status, run.endReason]).toEqual(["complete", "pieces"]);
  });

  it("explains the opponent and compares with those who got past one", () => {
    const def = forPlayer(findDrill(drillAgainst("pco"))!.drill, "A");
    const rules = constraintLines(def).join(" ");
    expect(rules).toContain("The opponent repeats the attacks of a real player who started with this opener, at the average speed of A rank.");
    expect(rankLine(def, { attack: 6, pieces: 12 }, "A")).toEqual([
      "When A rank players got past one of these openers, half the time they made 11 or more lines of attack in 35 pieces. You made 6 in 12.",
    ]);
    const goals = RANK_NUMBERS.map(({ rank }) => PAST_OPENER[matchRank(rank)]);
    expect(goals).toEqual([...goals].sort((a, b) => a - b));
  });
});
