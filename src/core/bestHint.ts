// When the best move on screen still belongs to the turn that asked for it.
import { paceOf } from "./coachLog";
import type { Game, GameState } from "./game";
import type { PlayerView } from "./playerView";
import type { Best } from "./verdict";

/** One press of the key: what to ask, and the turn it was asked in. */
export type HintTicket = {
  view: PlayerView;
  msPerPiece: number;
  state: GameState;
  pieces: number;
  held: boolean;
};

export class BestMoveHint {
  private ticket: HintTicket | null = null;
  private best: Best | null = null;

  /** Hides what is asked or shown; otherwise returns what to ask, if anything. */
  press(game: Game): HintTicket | null {
    const open = this.ticket && this.stands(game.state);
    this.clear();
    const view = game.view();
    if (open || !view || game.state.status !== "playing") return null;
    const { state } = game;
    const msPerPiece = paceOf(game.elapsedMs, state.pieces + 1);
    const held = state.usedHold;
    this.ticket = { view, msPerPiece, state, pieces: state.pieces, held };
    return this.ticket;
  }

  /** False when the answer came too late to be shown. */
  answer(state: GameState, ticket: HintTicket, best: Best | null): boolean {
    if (ticket !== this.ticket) return false;
    this.best = best;
    if (!best || !this.stands(state)) this.clear();
    return this.best !== null;
  }

  visible(state: GameState): Best | null {
    const { best } = this;
    if (!best || !this.stands(state)) return null;
    // Once the player has held, only the placement is left to say.
    const holdDone = best.move.held && state.usedHold;
    return holdDone ? { ...best, move: { ...best.move, held: false } } : best;
  }

  /** Drops what is out of date for good, so a pause cannot be resumed past. */
  sync(state: GameState) {
    if (!this.stands(state)) this.clear();
  }

  private clear() {
    this.ticket = null;
    this.best = null;
  }

  // Undo, retry and restart swap the state object; a lock counts a piece.
  private stands(state: GameState): boolean {
    const t = this.ticket;
    return (
      !!t &&
      state === t.state &&
      state.pieces === t.pieces &&
      state.status === "playing" &&
      // A hold the answer asked for is the way to follow it.
      (state.usedHold === t.held || !!this.best?.move.held)
    );
  }
}
