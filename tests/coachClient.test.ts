import { afterEach, expect, it } from "vitest";
import { Game } from "../src/core/game";
import type { Placement } from "../src/core/game";
import type { PlayerView } from "../src/core/playerView";
import type { Verdict } from "../src/core/verdict";
import { createJudge } from "../src/ui/coachClient";

class FakeWorker {
  onmessage: ((e: { data: { id: number; verdict: Verdict | null } }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = false;
  asks: { id: number; msPerPiece: number }[] = [];
  postMessage = (ask: { id: number; msPerPiece: number }) => this.asks.push(ask);
  terminate = () => (this.terminated = true);
}
const setup = () => {
  (globalThis as { Worker?: unknown }).Worker = FakeWorker;
  const w = new FakeWorker();
  return { w, judge: createJudge(() => w as unknown as Worker) };
};
afterEach(() => {
  delete (globalThis as { Worker?: unknown }).Worker;
});

/** A real turn, so the main thread fallback has something to judge. */
function turn() {
  const game = new Game(3);
  let seen!: { view: PlayerView; placement: Placement };
  game.listenToLocks((info) => (seen = info));
  game.keyDown("hardDrop");
  return seen;
}

it("resolves to the worker's verdict", async () => {
  const { w, judge } = setup();
  const { view, placement } = turn();
  const answer = judge.judge(view, placement, 500);
  expect(w.asks[0].msPerPiece).toBe(500);
  w.onmessage!({ data: { id: w.asks[0].id, verdict: { index: 9 } as Verdict } });
  expect(await answer).toEqual({ index: 9 });
});

it("judges on the main thread after a crash", async () => {
  const { w, judge } = setup();
  const { view, placement } = turn();
  const answer = judge.judge(view, placement, 500);
  w.onerror!();
  expect((await answer)!.index).toBe(0);
});

it("answers nothing once disposed", async () => {
  const { w, judge } = setup();
  const { view, placement } = turn();
  const open = judge.judge(view, placement, 500);
  judge.dispose();
  expect(await open).toBeUndefined();
  expect(w.terminated).toBe(true);
});

it("drops what is still open, without a word on it, and goes on judging", async () => {
  const { view, placement } = turn();
  const judge = createJudge();
  const open = judge.judge(view, placement, 500);
  judge.dropJudging();
  expect(await open).toBeUndefined();
  expect(await judge.judge(view, placement, 500)).toMatchObject({ index: 0 });
  const { w, judge: other } = setup();
  const asked = other.judge(view, placement, 500);
  other.dropJudging();
  expect(await asked).toBeUndefined();
  // A late answer to it is for nobody.
  w.onmessage!({ data: { id: w.asks[0].id, verdict: null } });
  expect(w.terminated).toBe(false);
});

it("keeps a best move the player asked for when the judging is dropped", async () => {
  const { w, judge } = setup();
  const { view, placement } = turn();
  const [judged, best] = [judge.judge(view, placement, 500), judge.best(view, 500)];
  w.onerror!();
  judge.dropJudging();
  expect(await judged).toBeUndefined();
  expect(await best).toMatchObject({ move: expect.anything() });
});

it("tells whether judging stays off the main thread", () => {
  const { w, judge } = setup();
  expect(judge.offThread()).toBe(true);
  w.onerror!();
  expect(judge.offThread()).toBe(false);
  delete (globalThis as { Worker?: unknown }).Worker;
  expect(createJudge().offThread()).toBe(false);
});
