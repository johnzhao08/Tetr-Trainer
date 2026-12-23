export type AskWorker<Ask, Reply> = {
  /** Resolves to null only once dropped or disposed. */
  ask(ask: Ask): Promise<Reply | null>;
  /** Whether a worker answers, and not the main thread. */
  offThread(): boolean;
  /** Give up on the open asks that match. */
  drop(match: (ask: Ask) => boolean): void;
  dispose(): void;
};

/**
 * Ask a Web Worker and get a promise. Each ask is posted with an `id` that the
 * worker's reply must carry. Without a worker (unsupported, blocked, crashed)
 * `inline` answers on the main thread, one ask per task so the page can paint.
 */
export function askWorker<Ask extends object, Reply>({
  make,
  inline,
  pauseMs = 0,
}: {
  make: () => Worker;
  inline: (ask: Ask) => Reply;
  pauseMs?: number;
}): AskWorker<Ask, Reply> {
  type Open = { ask: Ask; done: (reply: Reply | null) => void };
  const pending = new Map<number, Open>();
  const queue: Open[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let worker: Worker | null = null;
  let disposed = false;
  let nextId = 0;
  // The next timer starts only once an ask is answered.
  const schedule = () => {
    if (timer !== undefined || !queue.length) return;
    timer = setTimeout(() => {
      timer = undefined;
      const { ask, done } = queue.shift()!;
      done(inline(ask));
      schedule();
    }, pauseMs);
  };
  const here = (open: Open) => {
    queue.push(open);
    schedule();
  };
  const drop = (match: (ask: Ask) => boolean) => {
    const open = queue.splice(0);
    queue.push(...open.filter((o) => !match(o.ask)));
    const gone = open.filter((o) => match(o.ask));
    for (const [id, o] of pending)
      if (match(o.ask)) {
        pending.delete(id);
        gone.push(o);
      }
    if (!queue.length) {
      clearTimeout(timer);
      timer = undefined;
    }
    for (const { done } of gone) done(null);
  };
  try {
    if (typeof Worker !== "undefined") worker = make();
  } catch {
    worker = null;
  }
  if (worker) {
    worker.onmessage = (e: MessageEvent<Reply & { id: number }>) => {
      pending.get(e.data.id)?.done(e.data);
      pending.delete(e.data.id);
    };
    // The script failed to load or crashed: answer the open asks here.
    worker.onerror = () => {
      if (disposed || !worker) return;
      worker.terminate();
      worker = null;
      const open = [...pending.values()];
      pending.clear();
      open.forEach(here);
    };
  }
  return {
    ask: (ask) =>
      new Promise((done) => {
        if (disposed) return done(null);
        if (!worker) return here({ ask, done });
        const id = nextId++;
        pending.set(id, { ask, done });
        worker.postMessage({ ...ask, id });
      }),
    offThread: () => worker !== null,
    drop,
    dispose() {
      disposed = true;
      worker?.terminate();
      drop(() => true);
    },
  };
}
