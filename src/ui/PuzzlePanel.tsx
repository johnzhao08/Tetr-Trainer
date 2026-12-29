import { conditions } from "../core/position";
import { goalLabel } from "../core/puzzle";
import type { GoalProgress, PuzzleDef } from "../core/puzzle";
import { keyLabel } from "../core/settings";
import type { Settings } from "../core/settings";
import { SourceNote } from "./SourceNote";

// Left column: what to do, how far along you are, and the hint.
export function PuzzlePanel({
  def,
  progress,
  pieces,
  seconds,
  hintShown,
  onHint,
  settings,
  rush = false,
}: {
  def: PuzzleDef;
  progress: GoalProgress;
  pieces: number;
  seconds: number;
  hintShown: boolean;
  onHint: () => void;
  settings: Settings;
  /** No undo or retry to explain. */
  rush?: boolean;
}) {
  const b = settings.bindings;
  const timeLeft =
    def.timeMs === undefined ? null : Math.max(0, def.timeMs / 1000 - seconds);
  return (
    <section className="drill-instructions" aria-labelledby="puzzle-prompt">
      <h2 id="puzzle-prompt">{def.prompt}</h2>
      {def.note && <p>{def.note}</p>}
      {def.source === "session" && <p className="puzzle-origin">From your games</p>}
      {/* The coach's move can depend on what the board does not show. */}
      {def.goal.kind === "place" &&
        conditions(def.position).map((text) => <p key={text}>{text}</p>)}
      <ol className="goal-list" aria-label="Goals">
        {progress.steps.map((step, i) => (
          <li
            key={i}
            className={
              i < progress.met ? "goal-done" : i === progress.met ? "goal-current" : undefined
            }
          >
            {def.outline ? "The piece in the outline" : goalLabel(step)}
          </li>
        ))}
      </ol>
      <p className="key-help">
        Pieces {pieces} / {def.pieceLimit}
        {timeLeft !== null && <> · {Math.ceil(timeLeft)}s left</>}
      </p>
      {def.hint && (
        <>
          <button className="button" onClick={onHint} aria-expanded={hintShown}>
            {hintShown ? "Hide hint" : "Show hint"}
          </button>
          {hintShown && <p>{def.hint}</p>}
        </>
      )}
      <p className="key-help">
        {def.allowHold !== false && <>Hold <kbd>{keyLabel(b.hold)}</kbd> · </>}
        {!rush && (
          <>Undo <kbd>{keyLabel(b.undo)}</kbd> · Retry <kbd>{keyLabel(b.restart)}</kbd> · </>
        )}
        Pause <kbd>{keyLabel(b.pause)}</kbd>
      </p>
      {def.credit && <p className="puzzle-origin">{def.credit}</p>}
      {def.from && <SourceNote sources={[def.from]} />}
    </section>
  );
}
