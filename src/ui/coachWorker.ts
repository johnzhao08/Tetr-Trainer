import type { Placement } from "../core/game";
import type { PlayerView } from "../core/playerView";
import { bestFrom, judge } from "../core/verdict";
import type { Best, Verdict } from "../core/verdict";

export type JudgeAsk = {
  id: number;
  view: PlayerView;
  placement: Placement;
  msPerPiece: number;
};
export type JudgeReply = { id: number; verdict: Verdict | null };
export type BestAsk = Pick<JudgeAsk, "id" | "view" | "msPerPiece">;
export type BestReply = { id: number; best: Best | null };
export type CoachAsk = JudgeAsk | BestAsk;
export type CoachReply = JudgeReply | BestReply;

export function answerJudge({ id, view, placement, msPerPiece }: JudgeAsk): JudgeReply {
  try {
    return { id, verdict: judge(view, placement, msPerPiece) };
  } catch {
    return { id, verdict: null };
  }
}

export function answerBest({ id, view, msPerPiece }: BestAsk): BestReply {
  try {
    return { id, best: bestFrom(view, msPerPiece) };
  } catch {
    return { id, best: null };
  }
}

export const answer = (ask: CoachAsk): CoachReply =>
  "placement" in ask ? answerJudge(ask) : answerBest(ask);

declare const WorkerGlobalScope: unknown;

// Worker entry; elsewhere there is no worker scope and nothing is attached.
const scope = globalThis as unknown as {
  onmessage: ((e: MessageEvent<CoachAsk>) => void) | null;
  postMessage(reply: CoachReply): void;
};
if (typeof WorkerGlobalScope !== "undefined") {
  scope.onmessage = (e) => scope.postMessage(answer(e.data));
}
