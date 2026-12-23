import type { Placement } from "../core/game";
import type { PlayerView } from "../core/playerView";
import { judge } from "../core/verdict";
import type { Verdict } from "../core/verdict";

export type JudgeAsk = {
  id: number;
  view: PlayerView;
  placement: Placement;
  msPerPiece: number;
};
export type JudgeReply = { id: number; verdict: Verdict | null };

export function answerJudge({ id, view, placement, msPerPiece }: JudgeAsk): JudgeReply {
  try {
    return { id, verdict: judge(view, placement, msPerPiece) };
  } catch {
    return { id, verdict: null };
  }
}

declare const WorkerGlobalScope: unknown;

// Worker entry; elsewhere there is no worker scope and nothing is attached.
const scope = globalThis as unknown as {
  onmessage: ((e: MessageEvent<JudgeAsk>) => void) | null;
  postMessage(reply: JudgeReply): void;
};
if (typeof WorkerGlobalScope !== "undefined") {
  scope.onmessage = (e) => scope.postMessage(answerJudge(e.data));
}
