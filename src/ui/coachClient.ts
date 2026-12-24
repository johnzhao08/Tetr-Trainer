import type { Placement } from "../core/game";
import type { PlayerView } from "../core/playerView";
import { askWorker } from "./askWorker";
import { answer } from "./coachWorker";
import type { BestAsk, CoachReply, JudgeAsk } from "./coachWorker";

type Ask = Omit<JudgeAsk, "id"> | Omit<BestAsk, "id">;

/** Judges placements and finds best moves off the main thread; inline, with pauses, without a worker. */
export function createJudge(
  makeWorker: () => Worker = () =>
    new Worker(new URL("./coachWorker.ts", import.meta.url), { type: "module" }),
) {
  const asker = askWorker<Ask, CoachReply>({
    make: makeWorker,
    inline: (ask) => answer({ ...ask, id: 0 }),
    pauseMs: 100,
  });
  return {
    /** Undefined when dropped, null when the move cannot be judged. */
    judge: (view: PlayerView, placement: Placement, msPerPiece: number) =>
      asker
        .ask({ view, placement, msPerPiece })
        .then((reply) => (reply && "verdict" in reply ? reply.verdict : undefined)),
    best: (view: PlayerView, msPerPiece: number) =>
      asker
        .ask({ view, msPerPiece })
        .then((reply) => (reply && "best" in reply ? reply.best : null)),
    /** False while judging would hold up the page. */
    offThread: asker.offThread,
    /** Gives up on the judging, not on a best move the player asked for. */
    dropJudging: () => asker.drop((ask) => "placement" in ask),
    dispose: asker.dispose,
  };
}
