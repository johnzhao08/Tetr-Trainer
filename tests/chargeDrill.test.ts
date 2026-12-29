import { describe, expect, it } from "vitest";
import { cells, emptyBoard, project } from "../src/core/board";
import type { Piece } from "../src/core/board";
import { CHARGE_GOAL, CHARGE_ID, CHARGE_PIECES, ChargeDrill, targetsOf } from "../src/core/chargeDrill";
import type { ChargeTarget } from "../src/core/chargeDrill";
import { landingKey, optimalPath } from "../src/core/finesse";
import { emptyProgress, recordSession, best } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";
import type { Action, Settings } from "../src/core/settings";

const settings = (over: Partial<Settings> = {}): Settings => ({ ...defaultSettings(), das: 100, arr: 0, dcd: 0, ...over });
const turns = (landing: Piece) => optimalPath(landing).filter((k): k is "cw" | "ccw" | "flip" => k === "cw" || k === "ccw" || k === "flip");
const tap = (d: ChargeDrill, key: Action) => (d.keyDown(key), d.keyUp(key));

/** Plays the active piece onto its outline. `keep` leaves the key down when the next piece wants it too. */
function play(d: ChargeDrill, keep: boolean) {
  const [now, next] = d.targets;
  const other = now.side === "left" ? "right" : "left";
  d.keyUp(other);
  for (const turn of turns(now.landing)) tap(d, turn);
  if (now.step) {
    d.keyDown(now.side);
    if (!keep) d.keyUp(now.side);
  } else {
    d.keyDown(now.side);
    d.tick(120);
    // A charged key would carry a piece past its step.
    if (!keep || next?.side !== now.side || next.step) d.keyUp(now.side);
  }
  tap(d, "hardDrop");
}

describe("the targets", () => {
  it("lie at the wall, or one step from where the piece appears", () => {
    for (const type of [..."IJLOSTZ"] as Piece["type"][])
      for (const side of ["left", "right"] as const) {
        const wall = targetsOf(type, side, false);
        expect(wall.length, type).toBeGreaterThan(0);
        for (const landing of wall) {
          const xs = cells(landing).map(([x]) => x);
          expect(side === "left" ? Math.min(...xs) : Math.max(...xs)).toBe(side === "left" ? 0 : 9);
        }
        for (const landing of targetsOf(type, side, true)) {
          const path = optimalPath(landing);
          expect(path.filter((k) => k === side)).toHaveLength(1);
          expect(path.some((k) => k.startsWith("das"))).toBe(false);
        }
      }
  });
  it("can all be reached at the wall with the key down since before the piece came", () => {
    let seen = 0;
    for (let seed = 1; seed < 40; seed++) {
      const d = new ChargeDrill(seed, settings());
      while (!d.done) play(d, true);
      expect(d.results.every((r) => r.correct), String(seed)).toBe(true);
      expect(d.results.every((r) => !r.chance || r.kept)).toBe(true);
      seen += d.results.filter((r) => r.chance).length;
    }
    expect(seen).toBeGreaterThan(300);
  });
});

describe("a run", () => {
  it("is 30 pieces on an empty board, the same for the same seed", () => {
    const plan = (seed: number) => {
      const d = new ChargeDrill(seed, settings());
      const seen: string[] = [];
      while (!d.done) {
        expect(d.state.board).toEqual(emptyBoard());
        expect(d.targets[0].landing.type).toBe(d.state.active!.type);
        d.targets.slice(1).forEach((t, i) => expect(t.landing.type).toBe(d.state.queue[i]));
        seen.push(`${landingKey(d.targets[0].landing)} ${d.targets[0].side}`);
        play(d, false);
      }
      return seen;
    };
    expect(plan(7)).toHaveLength(CHARGE_PIECES);
    expect(plan(7)).toEqual(plan(7));
    expect(plan(7)).not.toEqual(plan(8));
  });
  it("has a chance wherever two pieces in a row go the same way and the second goes to the wall", () => {
    for (let seed = 1; seed < 30; seed++) {
      const d = new ChargeDrill(seed, settings());
      const seen: ChargeTarget[] = [];
      while (!d.done) {
        seen.push(d.targets[0]);
        play(d, false);
      }
      d.results.forEach((r, i) => {
        expect(r.chance).toBe(i > 0 && !seen[i].step && seen[i - 1].side === seen[i].side);
        expect(r.kept).toBe(false);
      });
      // Enough of them to measure, and enough changes of side that holding for ever fails.
      expect(d.chances).toBeGreaterThanOrEqual(9);
      expect(new Set(seen.map((t) => t.side)).size).toBe(2);
      expect(seen.some((t) => t.step)).toBe(true);
    }
  });
  it("counts the time from when the piece came, which a kept key makes shorter", () => {
    const [kept, let_go] = [true, false].map((keep) => {
      const d = new ChargeDrill(3, settings());
      while (!d.done) play(d, keep);
      return d;
    });
    expect([kept.kept, let_go.kept]).toEqual([kept.chances, 0]);
    expect(let_go.keptMs).toBeNull();
    expect(kept.freshMs).toBeNull();
    // `play` waits for the wall all the same, so both take as long here.
    expect(kept.keptMs).toBe(120);
    expect(let_go.freshMs).toBe(120);
    const d = new ChargeDrill(3, settings());
    while (!d.targets[1] || d.targets[0].step || d.targets[1].step || d.targets[0].side !== d.targets[1].side) play(d, false);
    const { side } = d.targets[0];
    for (const turn of turns(d.targets[0].landing)) tap(d, turn);
    d.keyDown(side);
    d.tick(120);
    tap(d, "hardDrop");
    // It is at the wall the moment it comes.
    const xs = cells(d.state.active!).map(([x]) => x);
    expect(side === "left" ? Math.min(...xs) : Math.max(...xs)).toBe(side === "left" ? 0 : 9);
    for (const turn of turns(d.targets[0].landing)) tap(d, turn);
    tap(d, "hardDrop");
    expect(d.results.at(-1)).toMatchObject({ correct: true, chance: true, kept: true, ms: 0 });
  });
  it("does not count a miss as kept", () => {
    const d = new ChargeDrill(3, settings());
    d.keyDown("left");
    while (!d.done) tap(d, "hardDrop");
    const wrong = d.results.filter((r) => !r.correct);
    expect(wrong.length).toBeGreaterThan(0);
    expect(d.kept).toBe(d.results.filter((r) => r.chance && r.kept && r.correct).length);
    expect(d.kept).toBeLessThan(d.chances);
  });
  it("starts over with a new seed, and pauses for good at the end", () => {
    const d = new ChargeDrill(3, settings());
    play(d, true);
    d.restart(4);
    expect(d.results).toEqual([]);
    expect(d.targets[0].landing.type).toBe(d.state.active!.type);
    while (!d.done) play(d, true);
    expect(d.state.active).toBeNull();
    d.resume();
    expect(d.state.status).toBe("paused");
    d.keyDown("hardDrop");
    expect(d.results).toHaveLength(CHARGE_PIECES);
  });
  it("is saved with the share of chances, and the goal is within reach", () => {
    const d = new ChargeDrill(3, settings());
    while (!d.done) play(d, true);
    const record = d.record("a", 5);
    expect(record).toMatchObject({ id: "a", drillId: CHARGE_ID, endedAt: 5, completed: true, metrics: { accuracy: 1 } });
    expect(d.passed).toBe(true);
    expect(best(recordSession(emptyProgress(), record), CHARGE_ID, "accuracy")).toBe(1);
    expect(CHARGE_GOAL).toBeLessThan(1);
    const slow = new ChargeDrill(3, settings());
    while (!slow.done) play(slow, false);
    expect(slow.passed).toBe(false);
    expect(slow.record("b", 6).metrics.accuracy).toBe(0);
  });
  it("cannot be undone, not even with the key for it", () => {
    const d = new ChargeDrill(3, settings());
    for (let i = 0; i < 4; i++) play(d, true);
    const { targets, results } = d;
    const [active, queue, ms] = [d.state.active, [...d.state.queue], d.elapsedMs];
    d.undo();
    expect([d.state.active, d.state.queue, d.elapsedMs]).toEqual([active, queue, ms]);
    expect([d.targets, d.results]).toEqual([targets, results]);
    while (!d.done) play(d, true);
    d.undo();
    expect([d.state.active, d.results.length]).toEqual([null, CHARGE_PIECES]);
  });
  it("asks for no single step when a tap already goes to the wall", () => {
    const instant = settings({ das: 0, arr: 0 });
    // The second column comes after DAS alone, or after ARR when there is no DAS.
    for (const [das, arr, step] of [[10, 10, false], [0, 10, false], [0, 40, true], [40, 0, true]] as const) {
      const steps = Array.from({ length: 20 }, (_, i) => new ChargeDrill(i + 1, settings({ das, arr })).targets.some((t) => t.step));
      expect(steps.some(Boolean), `${das} ${arr}`).toBe(step);
    }
    for (let seed = 1; seed < 20; seed++) {
      const d = new ChargeDrill(seed, instant);
      while (!d.done) {
        expect(d.targets.some((t) => t.step)).toBe(false);
        play(d, true);
      }
      expect(d.missed).toBe(0);
    }
    // The same when the settings change in the middle of a run with a step in sight.
    const d = new ChargeDrill(2, settings());
    while (!d.targets.some((t) => t.step)) play(d, true);
    d.configure(instant);
    while (!d.done) play(d, true);
    expect(d.missed).toBe(0);
  });
  it("forgets a key that was down at a pause", () => {
    const d = new ChargeDrill(3, settings());
    while (d.targets[0].side !== d.targets[1].side || d.targets[1].step) play(d, true);
    d.keyDown(d.targets[0].side);
    d.tick(120);
    d.pause();
    d.clearInput();
    d.resume();
    tap(d, "hardDrop");
    tap(d, "hardDrop");
    expect(d.results.at(-1)).toMatchObject({ chance: true, kept: false });
  });
  it("shows no piece behind the last one", () => {
    const d = new ChargeDrill(3, settings());
    while (!d.done) {
      expect(d.targets.length).toBe(Math.min(4, CHARGE_PIECES - d.results.length));
      play(d, true);
    }
    expect(d.targets).toEqual([]);
  });
  it("lands on the drawn cells", () => {
    const d = new ChargeDrill(5, settings());
    const { landing } = d.targets[0];
    expect(project(emptyBoard(), landing)).toEqual(landing);
  });
});
