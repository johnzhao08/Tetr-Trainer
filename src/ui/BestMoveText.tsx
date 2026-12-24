import { placeText } from "../core/coachText";
import type { Best } from "../core/verdict";

/** The best move in words; the region stays so screen readers hear it arrive. */
export function BestMoveText({ best }: { best: Best | null }) {
  return (
    <p className="best-move" role="status">
      {best && `${placeText(best.move, best)}.`}
    </p>
  );
}
