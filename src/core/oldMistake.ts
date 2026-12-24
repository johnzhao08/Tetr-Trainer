// Mistakes that were saved before the coach could name a better move. When one
// is opened it gets an answer, and from then on it is like the newer ones.
import { inline } from "./coachSummary";
import { aClear, clearText, placeText } from "./coachText";
import type { PlayerView } from "./playerView";
import { PuzzleSession } from "./puzzle";
import type { PuzzleDef } from "./puzzle";
import { defaultSettings } from "./settings";
import type { Best } from "./verdict";

/** The pace was not saved; this is an average player's. */
const MS_PER_PIECE = 600;

export const lacksAnswer = ({ goal, source }: PuzzleDef) => source === "session" && goal.kind === "band";

type Question = { view: PlayerView; msPerPiece: number };

/** What the coach is asked: the position as the puzzle shows it. Null when no piece fits. */
export function questionOf(def: PuzzleDef): Question | null {
  const view = new PuzzleSession(def, 1, defaultSettings()).game.view();
  if (!view) return null;
  // Past the saved pieces the queue is random, and another one each time.
  const queue = view.queue.slice(0, def.position.queue.length - 1);
  return { view: { ...view, queue }, msPerPiece: MS_PER_PIECE };
}

/** The puzzle with the coach's move as its answer; the same one when there is none. */
export function withAnswer(def: PuzzleDef, { view, msPerPiece }: Question, best: Best | null): PuzzleDef {
  if (!best) return def;
  const { move, score } = best;
  const kept = { ...def };
  // Both belong to the older coach.
  delete kept.hint;
  delete kept.dig;
  // The board is that of the puzzle.
  const seen: Partial<PlayerView> & Omit<PlayerView, "board"> = { ...view };
  delete seen.board;
  return {
    ...kept,
    title: "Find the best move",
    prompt: `Find the best move for this piece.${view.canHold ? " You may hold it." : ""}`,
    ...(move.lines && { hint: `There is ${aClear(move)} on the board right now.` }),
    explanation: `The coach's move: ${inline(placeText(move, best))}.${move.lines ? ` ${clearText(move)}` : ""}`,
    goal: {
      kind: "place",
      any: [{ piece: move.piece, spin: move.spin }],
      coach: { view: seen, msPerPiece, best: score, own: null },
    },
    guide: [move.piece],
    noMirror: true,
  };
}
