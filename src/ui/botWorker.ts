import { planMove } from "../core/bot";
import type { BotAsk } from "../core/bot";
import type { FirstMove } from "../core/search";

/** `skipped` when the plan was over before its turn, so nobody looked. */
export type BotReply = { move: FirstMove | null; skipped?: boolean };

declare const WorkerGlobalScope: unknown;

// Worker entry; elsewhere there is no worker scope and nothing is attached.
const scope = globalThis as unknown as {
  onmessage: ((e: MessageEvent<BotAsk & { id: number }>) => void) | null;
  postMessage(reply: BotReply & { id: number }): void;
};
if (typeof WorkerGlobalScope !== "undefined") {
  scope.onmessage = (e) =>
    scope.postMessage({ id: e.data.id, move: planMove(e.data) });
}
