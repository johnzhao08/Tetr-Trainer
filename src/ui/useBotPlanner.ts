import { useEffect } from "react";
import { planMove } from "../core/bot";
import type { BotAsk } from "../core/bot";
import type { Game } from "../core/game";
import { askWorker } from "./askWorker";
import type { AskWorker } from "./askWorker";
import type { BotReply } from "./botWorker";

/** Has the game's bot plan its next piece in a worker, if it has a bot. */
export function useBotPlanner(game: Game) {
  useEffect(() => {
    let asker: AskWorker<BotAsk, BotReply> | null = null;
    let asked = 0;
    let frame = 0;
    const check = () => {
      frame = requestAnimationFrame(check);
      const ask = game.planner?.planAsk();
      if (!ask || ask.ticket === asked) return;
      asked = ask.ticket;
      asker ??= askWorker<BotAsk, BotReply>({
        make: () =>
          new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" }),
        inline: (a) => ({ move: planMove(a) }),
      });
      void asker.ask(ask).then((reply) => {
        if (reply) game.planner?.offer(ask.ticket, reply.move);
      });
    };
    frame = requestAnimationFrame(check);
    return () => {
      cancelAnimationFrame(frame);
      asker?.dispose();
    };
  }, [game]);
}
