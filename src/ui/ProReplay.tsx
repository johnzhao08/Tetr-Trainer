import { useState } from "react";
import { boardRows } from "../core/drillView";
import type { ProStep } from "../core/matchStarts";
import { MiniBoard } from "./MiniBoard";

/** The pro's placements one at a time; the outline is where the piece goes. */
export function ProReplay({ steps }: { steps: readonly ProStep[] }) {
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const move = `Move ${index + 1} of ${steps.length}`;
  const clear = step.clear && `${step.clear}, ${step.attack} attack`;
  // aria-disabled keeps keyboard focus on the button at either end.
  const button = (label: string, to: number) => (
    <button
      className="button"
      aria-disabled={to < 0 || to >= steps.length}
      onClick={() => setIndex(Math.min(steps.length - 1, Math.max(0, to)))}
    >
      {label}
    </button>
  );
  return (
    <div className="pro-replay">
      <h3>Watch how the pro did it</h3>
      <MiniBoard
        rows={boardRows(step.board, step.landing)}
        label={`${move}: the outline is where the ${step.landing.type} piece goes`}
      />
      <p aria-live="polite">
        {move}
        {clear && `: ${clear}`}
      </p>
      <div className="board-actions results-actions">
        {button("Previous", index - 1)}
        {button("Next", index + 1)}
      </div>
    </div>
  );
}
