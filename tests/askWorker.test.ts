import { afterEach, describe, expect, it, vi } from "vitest";
import { askWorker } from "../src/ui/askWorker";

type Reply = { id: number; double: number };

/** Just enough Worker to drive the helper. */
class FakeWorker {
  onmessage: ((e: { data: Reply }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminated = false;
  asks: { id: number; n: number }[] = [];
  postMessage = (ask: { id: number; n: number }) => this.asks.push(ask);
  terminate = () => (this.terminated = true);
  answer = (i: number) =>
    this.onmessage!({ data: { id: this.asks[i].id, double: this.asks[i].n * 2 } });
}
const setup = () => {
  (globalThis as { Worker?: unknown }).Worker = FakeWorker;
  const w = new FakeWorker();
  const asker = askWorker<{ n: number }, Reply>({
    make: () => w as unknown as Worker,
    inline: ({ n }) => ({ id: 0, double: n * 2 }),
  });
  return { w, asker };
};
afterEach(() => {
  delete (globalThis as { Worker?: unknown }).Worker;
  vi.useRealTimers();
});

describe("askWorker", () => {
  it("matches the worker's replies to asks", async () => {
    const { w, asker } = setup();
    const a = asker.ask({ n: 1 });
    const b = asker.ask({ n: 2 });
    w.answer(1);
    w.answer(0);
    expect((await a)!.double).toBe(2);
    expect((await b)!.double).toBe(4);
  });
  it("answers open and later asks on the main thread after a crash", async () => {
    const { w, asker } = setup();
    const open = asker.ask({ n: 3 });
    w.onerror!();
    expect(w.terminated).toBe(true);
    expect((await open)!.double).toBe(6);
    expect((await asker.ask({ n: 4 }))!.double).toBe(8);
    expect(w.asks).toHaveLength(1);
  });
  it("settles everything with null on dispose", async () => {
    const { w, asker } = setup();
    const open = asker.ask({ n: 1 });
    asker.dispose();
    expect(await open).toBeNull();
    expect(w.terminated).toBe(true);
    expect(await asker.ask({ n: 2 })).toBeNull();
  });
  it("without Worker runs one ask per task, after the pause", async () => {
    vi.useFakeTimers();
    const done: number[] = [];
    const asker = askWorker<{ n: number }, number>({
      make: () => {
        throw new Error("never called");
      },
      inline: ({ n }) => n,
      pauseMs: 5,
    });
    void asker.ask({ n: 1 }).then((n) => done.push(n!));
    void asker.ask({ n: 2 }).then((n) => done.push(n!));
    await vi.advanceTimersByTimeAsync(4);
    expect(done).toEqual([]);
    expect(vi.getTimerCount()).toBe(2);
    await vi.advanceTimersToNextTimerAsync();
    expect(done).toEqual([1]);
    await vi.advanceTimersToNextTimerAsync();
    expect(done).toEqual([1, 2]);
  });
});
