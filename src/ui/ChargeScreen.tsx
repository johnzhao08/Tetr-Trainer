import { useEffect, useMemo, useRef, useState } from "react";
import { cells } from "../core/board";
import { CHARGE_GOAL, CHARGE_ID, CHARGE_MISSES, CHARGE_PIECES, ChargeDrill } from "../core/chargeDrill";
import type { ChargeResult, ChargeTarget } from "../core/chargeDrill";
import { best, recordSession } from "../core/progress";
import { keyLabel } from "../core/settings";
import { hardDrop } from "../core/sources";
import { BoardCanvas, COLORS } from "./BoardCanvas";
import { ModuleHeader } from "./ModuleHeader";
import { More } from "./More";
import type { ModuleScreenProps } from "./ModuleScreen";
import { PiecePreview } from "./PiecePreview";
import { readProgress, writeProgress } from "./progressStorage";
import { newSessionId } from "./sessionId";
import { SettingsDialog } from "./SettingsDialog";
import { SourceNote } from "./SourceNote";
import { useTrainer } from "./useTrainer";

const GOAL = `Keep ${CHARGE_GOAL * 100}% of the chances, with at most ${CHARGE_MISSES} pieces beside the outline.`;
const place = ({ side, step }: ChargeTarget) => `${side} ${step ? "step" : "wall"}`;

function said({ correct, chance, kept, ms }: ChargeResult): string {
  if (!correct) return "Beside the outline.";
  if (!chance) return `Dropped after ${ms} ms.`;
  return kept ? `Kept: dropped after ${ms} ms.` : `The key was up when it came. Dropped after ${ms} ms.`;
}

function summary(drill: ChargeDrill): string {
  const { kept, chances, missed, keptMs, freshMs, passed } = drill;
  const times = [
    keptMs !== null && `${keptMs} ms with the key down`,
    freshMs !== null && `${freshMs} ms without it down`,
  ].filter(Boolean).join(", ");
  return `${passed ? "Goal reached" : "Not there yet"}: kept ${kept} of ${chances} chances, ${missed} beside the outline.` +
    (times && ` Middle time to the drop: ${times}.`);
}

/** Pieces to the walls in a row, to practise leaving the direction key down. */
export function ChargeScreen({ settings: initial, onHome }: ModuleScreenProps) {
  const [drill] = useState(() => new ChargeDrill(crypto.getRandomValues(new Uint32Array(1))[0], initial));
  const {
    state, settings, settingsOpen, restart, togglePause, openSettings, closeSettings, applySettings,
  } = useTrainer(drill);
  const board = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(() => best(readProgress(), CHARGE_ID, "accuracy"));
  const { done } = drill;
  const saved = useRef(false);
  useEffect(() => board.current?.focus(), []);
  useEffect(() => {
    if (!done) saved.current = false;
    if (!done || saved.current) return;
    saved.current = true;
    const progress = recordSession(readProgress(), drill.record(newSessionId(), Date.now()));
    writeProgress(progress);
    setTop(best(progress, CHARGE_ID, "accuracy"));
  }, [done, drill]);
  const act = (action: () => void) => {
    action();
    board.current?.focus();
  };
  const target = done ? undefined : drill.targets[0];
  const guide = useMemo(
    () => (target ? cells(target.landing).map(([x, y]) => ({ x, y, color: COLORS[target.landing.type] })) : []),
    [target],
  );
  const last = drill.results.at(-1);
  const { left, right, hardDrop: drop, restart: again } = settings.bindings;
  return (
    <div className="app-shell">
      <ModuleHeader title="Keep DAS charged" onHome={() => onHome(settings)} onSettings={openSettings} />
      <main className="drill-layout">
        <section className="drill-instructions" aria-labelledby="charge-goal">
          <h2 id="charge-goal">Leave the direction key down when the next piece goes the same way.</h2>
          <p>{GOAL} The words under the next pieces say where each one goes.</p>
          <dl className="drill-stats">
            <div><dt>Pieces</dt><dd>{drill.results.length} / {CHARGE_PIECES}</dd></div>
            <div><dt>Chances kept</dt><dd>{drill.kept} / {drill.chances}</dd></div>
            <div><dt>Beside the outline</dt><dd>{drill.missed}</dd></div>
            {top !== null && <div><dt>Best run</dt><dd>{Math.round(top * 100)}% kept</dd></div>}
          </dl>
          <More title="When to hold and when to let go" onToggle={() => board.current?.focus()}>
            <ul>
              <li>Wall, then the same wall: hold <kbd>{keyLabel(left)}</kbd> or <kbd>{keyLabel(right)}</kbd> through the <kbd>{keyLabel(drop)}</kbd>.</li>
              <li>Step, then the wall behind it: press for the step, drop at once and stay on the key. The wait goes on meanwhile.</li>
              <li>The side changes, or a step comes next: let go in time.</li>
            </ul>
            <p>
              A held key waits {settings.das} ms (your DAS) before it takes the piece to the wall. Do not let go
              between two pieces: the time already waited still counts, so the second one starts for the wall
              sooner, or at once.
            </p>
          </More>
          <More title="How the best players do it" onToggle={() => board.current?.focus()}>
            <p>
              In 300 TETRA LEAGUE matches, X+ players still had the key down in 42 of 100 cases where two pieces in a
              row went to the same wall, U and X players in 27. At X+ rank a piece that DAS took to a wall was
              dropped after 178 ms with the key down already, and after 227 ms when it was pressed first.
            </p>
            <SourceNote sources={[hardDrop("DAS Optimization")]} label="The idea is explained at" />
          </More>
        </section>
        <section className="drill-play drill-with-queue" aria-label="Keep DAS charged">
          <div className="arena">
            <div className="hold-slot" />
            <div
              className="board-frame"
              ref={board}
              tabIndex={0}
              aria-label="Keyboard controls of the drill"
              onPointerDown={() => board.current?.focus()}
            >
              <BoardCanvas board={state.board} active={state.active} paused={!done && state.status !== "playing"} guide={guide} />
              {!done && state.status === "paused" && (
                <div className="board-overlay">
                  <h2>Paused</h2>
                  <button className="button primary" onClick={() => act(togglePause)}>Resume</button>
                </div>
              )}
            </div>
            <div className="next-slot">
              <div className="section-label">NEXT</div>
              {drill.targets.slice(1).map((next, i) => (
                <div key={drill.results.length + i} className="next-piece charge-next">
                  <PiecePreview type={next.landing.type} />
                  <span>{place(next)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="drill-result" role="status" aria-live="polite">
            {done ? summary(drill) : last ? said(last) : target && `First: ${place(target)}.`}
          </div>
          <div className="board-actions">
            <button className="button" onClick={() => act(restart)}>
              {done ? "Try again" : "Restart"} <kbd>{keyLabel(again)}</kbd>
            </button>
            {!done && (
              <button className="button" onClick={() => act(togglePause)}>
                {state.status === "paused" ? "Resume" : "Pause"}
              </button>
            )}
          </div>
        </section>
      </main>
      {settingsOpen && (
        <SettingsDialog settings={settings} seed={state.seed} onApply={applySettings} onClose={closeSettings} />
      )}
    </div>
  );
}
