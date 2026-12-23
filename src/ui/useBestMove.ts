import { useCallback, useEffect, useState } from "react";
import { BestMoveHint } from "../core/bestHint";
import type { Game } from "../core/game";
import type { AskBest } from "./useCoach";

/**
 * The best move on screen, and the key that asks for it. Without `ask` the key
 * does nothing. `onShown` runs once an answer is actually put on screen.
 */
export function useBestMove(game: Game, ask: AskBest | undefined, onShown: () => void) {
  const [hint] = useState(() => new BestMoveHint());
  const [, setVersion] = useState(0);
  const redraw = () => setVersion((n) => n + 1);
  // A pause has to drop the hint even if play resumes before the answer.
  useEffect(() => hint.sync(game.state));
  const press = useCallback(() => {
    if (!ask) return;
    const ticket = hint.press(game);
    redraw();
    if (!ticket) return;
    void ask(ticket.view, ticket.msPerPiece).then((best) => {
      if (!hint.answer(game.state, ticket, best)) return;
      onShown();
      redraw();
    });
  }, [ask, game, hint, onShown]);
  return { best: hint.visible(game.state), press };
}
