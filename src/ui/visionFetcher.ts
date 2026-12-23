import type { Fetcher } from "../core/visionFeed";
import { askWorker } from "./askWorker";
import { answerAsk } from "./visionWorker";
import type { WorkerAsk, WorkerReply } from "./visionWorker";

/** A Web Worker keeps the page responsive (a question can take a second); inline if it cannot start. */
export function createFetcher(
  makeWorker: () => Worker = () =>
    new Worker(new URL("./visionWorker.ts", import.meta.url), { type: "module" }),
): Fetcher {
  const asker = askWorker<Omit<WorkerAsk, "id">, WorkerReply>({
    make: makeWorker,
    inline: (ask) => answerAsk({ ...ask, id: 0 }),
  });
  return {
    fetch: (seed, kind) =>
      asker.ask({ seed, kind }).then((reply) => reply && reply.question),
    dispose: asker.dispose,
  };
}
