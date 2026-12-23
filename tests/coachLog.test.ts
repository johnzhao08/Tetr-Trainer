import { expect, it } from "vitest";
import { CoachLog } from "../src/core/coachLog";
import type { DrillDef } from "../src/core/drill";
import { createRun } from "../src/core/drillRun";
import type { Placement } from "../src/core/game";
import type { PlayerView } from "../src/core/playerView";
import { defaultSettings } from "../src/core/settings";
import type { Verdict } from "../src/core/verdict";

const view = {} as PlayerView;
const at = (index: number) => ({ index }) as Placement;
const verdict = (index: number) => ({ index }) as Verdict;

it("hands out pending entries in order until all are judged", () => {
  const log = new CoachLog();
  log.add(view, at(0), 500);
  log.add(view, at(1), 1000);
  const first = log.next()!;
  expect(first.placement.index).toBe(0);
  log.settle(first, verdict(0));
  const second = log.next()!;
  expect(second.placement.index).toBe(1);
  log.settle(second, null);
  expect(log.next()).toBeNull();
  expect(log.entries.map((e) => e.verdict)).toEqual([verdict(0), null]);
});

it("uses the average pace so far, within 200 to 3000 ms", () => {
  const log = new CoachLog();
  log.add(view, at(0), 50);
  log.add(view, at(1), 1600);
  log.add(view, at(2), 60_000);
  expect(log.entries.map((e) => e.msPerPiece)).toEqual([200, 800, 3000]);
});

it("ignores answers for entries that were undone or replaced", () => {
  const log = new CoachLog();
  log.add(view, at(0), 500);
  const old = log.next()!;
  log.truncate(0);
  log.settle(old, verdict(0));
  expect(log.entries).toEqual([]);
  log.add(view, at(0), 700);
  log.settle(old, verdict(0));
  expect(log.entries[0].verdict).toBeUndefined();
  expect(log.next()).not.toBe(old);
});

const def: DrillDef = {
  id: "t", title: "t", summary: "t", why: "t", how: [],
  end: { pieces: 5 }, primary: "pieces", metrics: ["pieces"],
};

it("fills, rewinds and clears with the run", () => {
  const run = createRun(def, 1, defaultSettings());
  const play = (n: number) => {
    for (let i = 0; i < n; i++) {
      run.controller.keyDown("hardDrop");
      run.controller.keyUp("hardDrop");
    }
  };
  play(3);
  expect(run.coach.entries.map((e) => e.placement.index)).toEqual([0, 1, 2]);
  expect(run.coach.entries[1].view.pieces).toBe(1);
  run.controller.undo();
  expect(run.coach.entries).toHaveLength(2);
  run.retryFrom(1);
  expect(run.coach.entries).toHaveLength(1);
  play(1);
  expect(run.coach.entries).toHaveLength(2);
  run.controller.restart(2);
  expect(run.coach.entries).toEqual([]);
});
