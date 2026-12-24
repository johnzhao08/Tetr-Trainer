import { expect, it } from "vitest";
import { MatchReview } from "../src/core/matchReview";
import type { Verdict } from "../src/core/verdict";
import { judgeAll, poolSize } from "../src/ui/judgePool";
import type { Judge } from "../src/ui/judgePool";
import { MATCH } from "./support/replays";

/** Judges that answer when told to, at work on a match. */
function setup(size: number) {
  const open: { judge: number; index: number; answer: (verdict: Verdict | null) => void }[] = [];
  const off = Array<boolean>(size).fill(true);
  const match = new MatchReview(MATCH, MATCH.players[0]);
  const count = { made: 0, judged: 0, disposed: 0 };
  const make = (): Judge => {
    const id = count.made++;
    return {
      offThread: () => off[id],
      judge: (_, { index }) => new Promise((answer) => open.push({ judge: id, index, answer })),
      dispose: () => count.disposed++,
    };
  };
  const start = () => judgeAll(match, 0, () => count.judged++, size, make);
  return { open, off, match, count, start };
}
const settled = () => new Promise((done) => setTimeout(done));

it("keeps one core free and never uses more than four judges", () => {
  expect([1, 2, 4, 16, undefined].map(poolSize)).toEqual([1, 1, 3, 4, 1]);
});

it("gives every judge its own piece, and the next one with each answer", async () => {
  const { open, match, count, start } = setup(3);
  start();
  expect(open.map((o) => [o.judge, o.index])).toEqual([[0, 0], [1, 1], [2, 2]]);
  open[1].answer(null);
  await settled();
  expect(open[3]).toMatchObject({ judge: 1, index: 3 });
  expect([count.judged, match.progress().done]).toEqual([1, 1]);
});

it("uses one judge only when none has a worker", () => {
  const { open, off, start } = setup(4);
  off.fill(false);
  start();
  expect(open).toHaveLength(1);
});

it("stops with a judge whose worker crashed while others go on", async () => {
  const { open, off, start } = setup(2);
  start();
  off[0] = false;
  open[0].answer(null);
  await settled();
  expect(open).toHaveLength(2);
  open[1].answer(null);
  await settled();
  expect(open[2]).toMatchObject({ judge: 1, index: 2 });
});

it("leaves open pieces for the next time once stopped", async () => {
  const { open, match, count, start } = setup(2);
  start()();
  open[0].answer(null);
  await settled();
  expect([count.disposed, open.length]).toEqual([2, 2]);
  expect(match.progress().done).toBe(0);
});
