import { expect, it } from "vitest";
import { MatchReview } from "../src/core/matchReview";
import type { Verdict } from "../src/core/verdict";
import { judgeAll, poolSize } from "../src/ui/judgePool";
import type { Judge } from "../src/ui/judgePool";
import { MATCH, threeRounds } from "./support/replays";

/** Judges that answer when told to, at work on a match. */
function setup(size: number, match = new MatchReview(MATCH, MATCH.players[0])) {
  const open: { judge: number; index: number; answer: (verdict: Verdict | null) => void }[] = [];
  const off = Array<boolean>(size).fill(true);
  const count = { made: 0, judged: 0, disposed: 0 };
  const make = (): Judge => {
    const id = count.made++;
    return {
      offThread: () => off[id],
      judge: (_, { index }) => new Promise((answer) => open.push({ judge: id, index, answer })),
      dispose: () => count.disposed++,
    };
  };
  const picked = { at: 0 };
  const start = () => judgeAll(match, () => picked.at, () => count.judged++, size, make);
  return { open, off, match, count, picked, start };
}
const settled = () => new Promise((done) => setTimeout(done));

it("keeps one core free, and uses more than four judges only with 8 GB of memory", () => {
  const cores = [1, 2, 4, 16, undefined];
  expect(cores.map((n) => poolSize(n, 8))).toEqual([1, 1, 3, 8, 1]);
  expect(cores.map((n) => poolSize(n, 4))).toEqual([1, 1, 3, 4, 1]);
  // Not every browser says how much there is.
  expect(cores.map((n) => poolSize(n))).toEqual([1, 1, 3, 4, 1]);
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

it("goes on in the round picked meanwhile, with the same judges", async () => {
  const { open, match, count, picked, start } = setup(1, threeRounds());
  const [first, , third] = match.rounds;
  start();
  picked.at = 2;
  open[0].answer(null);
  await settled();
  const done = (round: typeof first) => "log" in round && round.log.entries.filter((e) => e.verdict !== undefined).length;
  expect([done(first), done(third)]).toEqual([1, 0]);
  open[1].answer(null);
  await settled();
  expect([done(first), done(third)]).toEqual([1, 1]);
  expect([count.made, count.disposed]).toEqual([1, 0]);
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
