import { describe, expect, it } from "vitest";
import { emptyBoard } from "../src/core/board";
import type { Board } from "../src/core/board";
import { newCheeseState, refillCheese } from "../src/core/cheese";
import type { CheeseSpec } from "../src/core/cheese";
import { STAGES } from "../src/core/curriculum";
import { DrillSession } from "../src/core/drillSession";
import type { DrillDef } from "../src/core/drill";
import type { Placement } from "../src/core/game";
import { defaultSettings } from "../src/core/settings";

const cheeseDef = (cheese: CheeseSpec): DrillDef => ({
  id: "t", title: "t", summary: "t", why: "t", how: [],
  options: { cheese },
  end: { garbage: true }, primary: "digEfficiency", metrics: ["digEfficiency"],
});

describe("dig metrics", () => {
  it("computes early doubles and efficiency", () => {
    const s = new DrillSession(
      cheeseDef({ rows: 5, total: 7, messiness: 0.5 }),
      7,
      defaultSettings(),
    );
    for (const [index, garbageCleared] of [[0, 2], [1, 1], [25, 3]])
      s.game.log.push({ index, garbageCleared } as Placement);
    s.game.state.pieces = 10;
    s.game.state.stats.attack = 2;
    s.game.state.stats.garbageCleared = 6;
    const m = s.metrics();
    expect(m.earlyDoubles).toBe(1);
    expect(m.digEfficiency).toBeCloseTo((2 + 6) / (10 * 0.4));
  });
});

describe("cheese options", () => {
  const deal = (spec: CheeseSpec, seed = 3) => {
    const state = newCheeseState(seed);
    return { board: refillCheese(emptyBoard(), state, spec).board, state };
  };
  const holes = (b: Board, n: number) =>
    b.slice(0, n).map((row) => row.flatMap((c, x) => (c === null ? [x] : [])));

  it("deals two holes per row deterministically", () => {
    const spec = { rows: 8, total: 8, messiness: 1, holes: 2 } as const;
    expect(deal(spec).board).toEqual(deal(spec).board);
    for (const h of holes(deal(spec).board, 8)) expect(h).toHaveLength(2);
  });

  it("keeps clean holes in runs of 3 to 6 rows", () => {
    const { board: b } = deal({ rows: 30, total: 30, messiness: 0, clean: true });
    const cols = holes(b, 30).map((h) => h[0]);
    const runs: number[] = [];
    let run = 1;
    for (let i = 1; i < cols.length; i++) {
      if (cols[i] === cols[i - 1]) run++;
      else {
        runs.push(run);
        run = 1;
      }
    }
    expect(runs.length).toBeGreaterThan(2);
    for (const r of runs) expect(r).toBeLessThanOrEqual(6);
    // Rows are dealt bottom first, so only the last (top) run may be cut short.
    for (const r of runs.slice(1)) expect(r).toBeGreaterThanOrEqual(3);
  });

  it("leaves the default spec on one hole", () => {
    expect(deal({ rows: 6, total: 6, messiness: 0.5 }).state.hole2).toBe(-1);
  });

  it("undo restores two-hole clean cheese exactly", () => {
    const s = new DrillSession(
      cheeseDef({ rows: 5, total: 9, messiness: 0, holes: 2, clean: true }),
      5,
      defaultSettings(),
    );
    const snap = () => structuredClone([s.game.state.board, s.game.state.cheese]);
    const first = snap();
    s.keyDown("hardDrop");
    s.undo();
    expect(snap()).toEqual(first);
  });
});

describe("curriculum", () => {
  it("has the new dig drills with unique ids", () => {
    const ids = STAGES.flatMap((st) => st.drills.map((d) => d.id));
    expect(ids).toContain("cheese-clean");
    expect(ids).toContain("cheese-2hole");
    expect(new Set(ids).size).toBe(ids.length);
  });
});
