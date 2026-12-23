import type { Placement } from "../core/game";
import type { PlayerView } from "../core/playerView";
import { askWorker } from "./askWorker";
import { answerJudge } from "./coachWorker";
import type { JudgeAsk, JudgeReply } from "./coachWorker";

/** Judges placements off the main thread; inline, with pauses, without a worker. */
export function createJudge(
  makeWorker: () => Worker = () =>
    new Worker(new URL("./coachWorker.ts", import.meta.url), { type: "module" }),
) {
  const asker = askWorker<Omit<JudgeAsk, "id">, JudgeReply>({
    make: makeWorker,
    inline: (ask) => answerJudge({ ...ask, id: 0 }),
    pauseMs: 100,
  });
  return {
    /** Undefined when dropped, null when the move cannot be judged. */
    judge: (view: PlayerView, placement: Placement, msPerPiece: number) =>
      asker
        .ask({ view, placement, msPerPiece })
        .then((reply) => reply?.verdict),
    /** False while judging would hold up the page. */
    offThread: asker.offThread,
    drop: asker.drop,
    dispose: asker.dispose,
  };
}
