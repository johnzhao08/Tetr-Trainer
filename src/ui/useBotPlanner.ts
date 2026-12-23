import { useEffect } from "react";
import { planMove } from "../core/bot";
import type { BotAsk } from "../core/bot";
import type { Game } from "../core/game";
import { askWorker } from "./askWorker";
import type { AskWorker } from "./askWorker";
import type { BotReply } from "./botWorker";

/**
 * Has a worker decide the open plan of `bot()`, one ask at a time. A plan that
 * is over before the worker is free is never asked, so nothing can pile up on a
 * slow machine. The worker stops when the bot leaves.
 */
export function botPlanner(bot: () => Game["planner"], make: () => Worker) {
  let asker: AskWorker<BotAsk, BotReply> | null = null;
  // The last answer. Undo can bring its plan back without the move.
  let last: { ticket: number; move: BotReply["move"] } | null = null;
  let busy = false;
  const dispose = () => {
    asker?.dispose();
    asker = null;
  };
  // Without a worker the page itself has to think, so skip a plan that is over.
  const inline = (ask: BotAsk): BotReply =>
    bot()?.planAsk()?.ticket === ask.ticket
      ? { move: planMove(ask) }
      : { move: null, skipped: true };
  return {
    /** Call once per frame. */
    check() {
      const planner = bot();
      if (!planner) return dispose();
      const ask = planner.planAsk();
      if (!ask) return;
      if (ask.ticket === last?.ticket) return planner.offer(ask.ticket, last.move);
      if (busy) return;
      busy = true;
      asker ??= askWorker<BotAsk, BotReply>({ make, inline });
      void asker.ask(ask).then((reply) => {
        busy = false;
        if (!reply || reply.skipped) return;
        last = { ticket: ask.ticket, move: reply.move };
        bot()?.offer(ask.ticket, reply.move);
      });
    },
    dispose,
  };
}

/** Has the game's bot plan its next piece in a worker, if it has a bot. */
export function useBotPlanner(game: Game) {
  useEffect(() => {
    const planner = botPlanner(
      () => game.planner,
      () => new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" }),
    );
    let frame = 0;
    const check = () => {
      frame = requestAnimationFrame(check);
      planner.check();
    };
    frame = requestAnimationFrame(check);
    return () => {
      cancelAnimationFrame(frame);
      planner.dispose();
    };
  }, [game]);
}
