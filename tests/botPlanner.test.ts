import { afterEach, describe, expect, it, vi } from "vitest";
import { planMove } from "../src/core/bot";
import type { BotAsk } from "../src/core/bot";
import { Game } from "../src/core/game";
import { defaultSettings } from "../src/core/settings";
import { botPlanner } from "../src/ui/useBotPlanner";

// Counts the searches run on the main thread; the bot's own are in bot.ts.
vi.mock("../src/core/bot", async (load) => {
  const real = await load<typeof import("../src/core/bot")>();
  return { ...real, planMove: vi.fn(real.planMove) };
});

/** A worker that answers only when told to. */
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = false;
  asks: (BotAsk & { id: number })[] = [];
  postMessage = (ask: BotAsk & { id: number }) => this.asks.push(ask);
  terminate = () => (this.terminated = true);
  answer(move = planMove(this.asks.at(-1)!)) {
    this.onmessage!({ data: { id: this.asks.at(-1)!.id, move } });
  }
}
const bot = { seed: 4, pps: 4, rank: "D" } as const;
function setup() {
  (globalThis as { Worker?: unknown }).Worker = FakeWorker;
  const game = new Game(1, defaultSettings(), { bot });
  const made: FakeWorker[] = [];
  const planner = botPlanner(() => game.planner, () => {
    made.push(new FakeWorker());
    return made.at(-1) as unknown as Worker;
  });
  /** Play `ms` of the game, checking every frame as the hook does. */
  const play = (ms: number) => {
    for (let t = 0; t < ms; t += 1000 / 60) {
      planner.check();
      game.tick(1000 / 60);
    }
    planner.check();
  };
  return { game, made, planner, play };
}
const settle = () => new Promise((done) => setTimeout(done, 5));
afterEach(() => {
  delete (globalThis as { Worker?: unknown }).Worker;
});

describe("botPlanner", () => {
  it("asks once per plan and hands the answer to the bot", async () => {
    const { game, made, planner } = setup();
    planner.check();
    planner.check();
    expect(made).toHaveLength(1);
    expect(made[0].asks).toHaveLength(1);
    made[0].answer();
    await settle();
    expect(game.planner!.planAsk()).toBeNull();
  });
  it("never has more than one ask open, and asks for the newest plan next", async () => {
    const { game, made, planner, play } = setup();
    play(2000);
    expect(game.state.bot!.pieces).toBeGreaterThanOrEqual(7);
    expect(made[0].asks).toHaveLength(1);
    made[0].answer();
    await settle();
    planner.check();
    expect(made[0].asks).toHaveLength(2);
    expect(made[0].asks[1].ticket).toBe(game.planner!.planAsk()!.ticket);
  });
  it("does not work out an old plan after the worker crashed", async () => {
    const { game, made, planner, play } = setup();
    play(500);
    vi.mocked(planMove).mockClear();
    made[0].onerror!();
    await settle();
    expect(planMove).not.toHaveBeenCalled();
    // The plan that is open now is still answered on the main thread.
    planner.check();
    await settle();
    expect(planMove).toHaveBeenCalledTimes(1);
    expect(game.planner!.planAsk()).toBeNull();
  });
  it("stops the worker when the bot leaves, and starts one for the next", async () => {
    const { game, made, planner, play } = setup();
    play(300);
    game.setOptions({ bot: undefined });
    game.restart(2);
    planner.check();
    expect(made[0].terminated).toBe(true);
    await settle();
    game.setOptions({ bot });
    game.restart(3);
    planner.check();
    expect(made).toHaveLength(2);
    expect(made[1].asks).toHaveLength(1);
    planner.dispose();
    expect(made[1].terminated).toBe(true);
  });
  it("still has a late answer when undo brings its plan back", async () => {
    const { game, made, planner, play } = setup();
    play(100);
    game.keyDown("hardDrop");
    const { ticket } = game.planner!.planAsk()!;
    play(300); // The bot is on its next plan by now.
    made[0].answer();
    await settle();
    planner.check();
    game.undo();
    expect(game.planner!.planAsk()!.ticket).toBe(ticket);
    planner.check();
    expect(game.planner!.planAsk()).toBeNull();
  });
  it("asks again for a plan it skipped on the page, once undo brings it back", async () => {
    const { game, made, planner, play } = setup();
    play(100);
    game.keyDown("hardDrop");
    play(300);
    made[0].onerror!(); // The first plan is over, so the page skips it.
    await settle();
    game.undo();
    planner.check();
    await settle();
    expect(game.planner!.planAsk()).toBeNull();
  });
  it("does not ask again when there is no move", async () => {
    const { made, planner } = setup();
    planner.check();
    made[0].onmessage!({ data: { id: made[0].asks[0].id, move: null } });
    await settle();
    planner.check();
    expect(made[0].asks).toHaveLength(1);
  });
});
