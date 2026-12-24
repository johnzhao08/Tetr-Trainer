import { describe, expect, it } from "vitest";
import type { CoachEntry, CoachLog } from "../src/core/coachLog";
import type { Totals } from "../src/core/coachSummary";
import { addUp, MatchReview } from "../src/core/matchReview";
import { addPlay, noPlay } from "../src/core/situations";
import type { Verdict } from "../src/core/verdict";
import { MATCH as file, SOLO, threeRounds } from "./support/replays";

const [player] = file.players;
const [game] = player.games;
const three = threeRounds();
const logOf = (review: MatchReview, at: number) => (review.rounds[at] as { log: CoachLog }).log;
const good = (index: number) => ({ index, loss: 0, missed: 0, facts: [] }) as unknown as Verdict;

describe("the rounds of a match", () => {
  it("counts rounds from 1, with the result and the speed TETR.IO shows", () => {
    const review = new MatchReview(file, player);
    // 35 pieces and 20 attack in 899 frames.
    const [pps, apm] = [(35 * 60) / 899, (20 * 3600) / 899].map((n) => expect.closeTo(n, 5));
    expect(review.rounds).toMatchObject([{ round: 1, won: game.won, pps, apm }]);
    const { placement, msPerPiece } = logOf(review, 0).entries[34];
    expect(msPerPiece).toBeCloseTo(placement.atMs / 35, 5);
  });

  it("says why a round was left out and goes on with the others", () => {
    const [first, second, third] = three.rounds;
    expect(second).toMatchObject({ round: 2, won: false, error: expect.stringContaining("other rules") });
    expect("log" in first && "log" in third).toBe(true);
    expect(three.firstJudged()).toBe(0);
  });

  it("takes a solo run as one round nobody won", () => {
    const { rounds } = new MatchReview(SOLO, SOLO.players[0]);
    expect(rounds).toMatchObject([{ won: null, log: { entries: { length: 107 } } }]);
  });
});

describe("how it was played", () => {
  it("adds up the rounds that could be read, whatever the coach has judged", () => {
    const [first, , third] = three.rounds.map((r) => ("play" in r ? r.play : null));
    const total = three.play();
    expect(total).toEqual(addPlay([first!, third!]));
    // 35 pieces a round, but for the first one.
    expect(Object.values(total).reduce((n, { pieces }) => n + pieces, 0)).toBe(68);
    // 40 lines are played another way than a match.
    expect(new MatchReview(SOLO, SOLO.players[0]).play()).toEqual(noPlay());
  });
});

describe("what to judge next", () => {
  it("takes the picked round first, then the others, each piece once", () => {
    const busy = new Set<CoachEntry>();
    const order: number[][] = [];
    for (let ask; (ask = three.next(2, busy)); ) {
      busy.add(ask.entry);
      order.push([ask.log === logOf(three, 2) ? 2 : 0, ask.entry.placement.index]);
    }
    expect(order).toHaveLength(70);
    expect([order[0], order[34], order[35]]).toEqual([[2, 0], [2, 34], [0, 0]]);
    // The second round was left out.
    expect(three.next(1, new Set())!.log).toBe(logOf(three, 0));
  });

  it("skips what is judged, also when it could not be", () => {
    const review = new MatchReview(file, player);
    const log = logOf(review, 0);
    log.settle(log.entries[0], good(0));
    log.settle(log.entries[1], null);
    expect(review.next(0, new Set())!.entry.placement.index).toBe(2);
    expect(review.total()).toMatchObject({ judged: 1, asGood: 1 });
    expect(review.progress()).toEqual({ done: 2, total: 35 });
  });
});

describe("the whole match", () => {
  const none: Totals = { judged: 0, asGood: 0, leaks: [], attackMissed: 0 };

  it("weighs each round by its judged pieces and adds up the leaks", () => {
    const [wastedT, payoff] = [{ kind: "wastedT", count: 2 }, { kind: "payoff", count: 1 }] as const;
    const total = addUp([
      { judged: 30, asGood: 0.5, leaks: [wastedT, payoff], attackMissed: 4 },
      { judged: 10, asGood: 0.9, leaks: [{ ...payoff, count: 3 }], attackMissed: 2 },
      none,
    ]);
    expect(total.asGood).toBeCloseTo(0.6, 9);
    const leaks = [{ ...payoff, count: 4 }, wastedT];
    expect(total).toMatchObject({ judged: 40, attackMissed: 6, leaks });
    expect(addUp([])).toEqual(none);
  });
});
