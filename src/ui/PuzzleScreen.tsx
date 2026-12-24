import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { cells } from "../core/board";
import { puzzleController } from "../core/controller";
import { lacksAnswer, questionOf, withAnswer } from "../core/oldMistake";
import { PuzzleSession } from "../core/puzzle";
import type { PuzzleDef } from "../core/puzzle";
import { PUZZLES, findPuzzle } from "../core/puzzles";
import { comeBackText, newSitting } from "../core/puzzleSchedule";
import { recordSession } from "../core/progress";
import { saveSettings } from "../core/settings";
import type { Settings } from "../core/settings";
import { BoardCanvas, COLORS } from "./BoardCanvas";
import { createJudge } from "./coachClient";
import { ModuleHeader } from "./ModuleHeader";
import { PiecePreview } from "./PiecePreview";
import { PuzzlePanel } from "./PuzzlePanel";
import { PuzzleResult } from "./PuzzleResult";
import { readProgress, writeAnswer, writeProgress, writeResult } from "./progressStorage";
import { SettingsDialog } from "./SettingsDialog";
import { newSessionId } from "./sessionId";
import { useTrainer } from "./useTrainer";

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function PuzzleScreen({
  id,
  set,
  settings,
  onHome,
}: {
  id: string;
  /** Your own puzzles to play in order; built-in puzzles when absent. */
  set?: PuzzleDef[];
  settings: Settings;
  onHome: (settings?: Settings) => void;
}) {
  // Next puzzle swaps the id here, so the whole run remounts fresh.
  const [current, setCurrent] = useState(id);
  const [saved, setSaved] = useState(settings);
  const list = set ?? PUZZLES;
  const def = set ? set.find((p) => p.id === current) : findPuzzle(current);
  const ready = useAnswer(def);
  const [dialog, setDialog] = useState(false);
  if (!def) return null;
  const next = list[list.findIndex((p) => p.id === current) + 1];
  return (
    <div className="app-shell">
      {ready && !dialog ? (
        <PuzzleRun
          key={current}
          def={ready}
          settings={saved}
          onSettingsChange={setSaved}
          onNext={next ? () => setCurrent(next.id) : null}
          onHome={onHome}
        />
      ) : (
        <>
          <ModuleHeader title={def.title} onHome={() => onHome(saved)} onSettings={() => setDialog(true)} />
          <main className="coach-look">
            <p role="status">The coach is looking for the best move...</p>
          </main>
          {dialog && (
            <SettingsDialog
              settings={saved}
              seed={0}
              onApply={(next) => {
                setSaved(next);
                try {
                  saveSettings(localStorage, next);
                } catch {
                  /* Settings stay active for this session. */
                }
                setDialog(false);
              }}
              onClose={() => setDialog(false)}
            />
          )}
        </>
      )}
    </div>
  );
}

/** The puzzle; null while the coach still looks for the answer to an older one. */
function useAnswer(def: PuzzleDef | null | undefined): PuzzleDef | null {
  const [found, setFound] = useState<PuzzleDef | null>(null);
  useEffect(() => {
    if (!def || !lacksAnswer(def)) return;
    const judge = createJudge();
    let left = false;
    const question = questionOf(def);
    const best = question ? judge.best(question.view, question.msPerPiece) : Promise.resolve(null);
    void best.then((answer) => {
      if (left) return;
      const next = question ? withAnswer(def, question, answer) : def;
      if (next !== def) writeAnswer(next);
      setFound(next);
    });
    return () => {
      left = true;
      judge.dispose();
    };
  }, [def]);
  if (!def || !lacksAnswer(def)) return def ?? null;
  return found?.id === def.id ? found : null;
}

/** One puzzle from start to verdict; the caller keys it by puzzle. */
export function PuzzleRun({
  def,
  settings: initial,
  onSettingsChange,
  onNext,
  onHome,
  title = def.title,
  actions,
  hud,
  rush = false,
  onFinish,
  onPaused,
}: {
  def: PuzzleDef;
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
  onNext: (() => void) | null;
  onHome: (settings?: Settings) => void;
  title?: string;
  /** Extra header buttons, left of Settings. */
  actions?: ReactNode;
  /** A status line above the board. */
  hud?: ReactNode;
  /** Timed play: no hint, undo, retry or result panel. */
  rush?: boolean;
  /** Called once, on the first finish, in place of saving puzzle history. */
  onFinish?: (session: PuzzleSession, hinted: boolean) => void;
  onPaused?: (paused: boolean) => void;
}) {
  const [session] = useState(
    // The page redraws after a piece locks, so the session notes the time.
    () => new PuzzleSession(def, newSeed(), initial, () => performance.now()),
  );
  const [controller] = useState(() => puzzleController(session, rush));
  const {
    state, settings, settingsOpen, refresh, restart, undo, togglePause, openSettings, closeSettings,
    applySettings,
  } = useTrainer(controller);
  const [hintShown, setHintShown] = useState(false);
  const board = useRef<HTMLDivElement>(null);
  const runId = useRef<string | null>(null);
  const status = session.status;
  const playing = status === "playing";
  const hinted = useRef(false);
  const finished = useRef(false);
  const [sitting] = useState(newSitting);
  const [comeBack, setComeBack] = useState<string | null>(null);
  // A new puzzle starts at the top, where its goal is.
  useEffect(() => {
    // Not returned: newer browsers give back a promise, which is no cleanup.
    window.scrollTo(0, 0);
  }, []);
  const paused = settingsOpen || state.status === "paused";
  useEffect(() => onPaused?.(paused), [paused, onPaused]);

  // Save once per finish; the id is kept until play resumes, so a repeated
  // effect (strict mode) replaces the same record instead of adding one.
  useEffect(() => {
    if (onFinish) {
      if (!playing && !finished.current) {
        finished.current = true;
        onFinish(session, hinted.current);
      }
      return;
    }
    // Puzzles from your own games are practice, not rated history.
    if (def.source === "session") {
      const now = Date.now();
      const review = sitting(def, status, hinted.current, now);
      if (writeResult(def, status, review) && review) setComeBack(comeBackText(review, now));
    }
    if (playing || def.source === "session") {
      runId.current = null;
      return;
    }
    runId.current ??= newSessionId();
    writeProgress(recordSession(readProgress(), session.record(runId.current, Date.now())));
  }, [playing, status, session, def, onFinish, sitting]);
  useEffect(() => {
    if (playing && !settingsOpen) board.current?.focus({ preventScroll: true });
  }, [playing, settingsOpen, state.pieces]);
  const act = (fn: () => void) => {
    fn();
    board.current?.focus({ preventScroll: true });
  };
  const guide = useMemo(
    () =>
      (def.guide ?? []).flatMap((piece) =>
        cells(piece).map(([x, y]) => ({ x, y, color: COLORS[piece.type] })),
      ),
    [def.guide],
  );
  return (
    <>
      <ModuleHeader title={title} onHome={() => onHome(settings)} onSettings={openSettings}>
        {actions}
      </ModuleHeader>
      {hud}
      <main className="drill-layout">
        <PuzzlePanel
          def={rush ? { ...def, hint: undefined } : def}
          rush={rush}
          progress={session.progress}
          pieces={state.pieces}
          seconds={Math.floor(state.elapsedMs / 1000)}
          hintShown={hintShown}
          onHint={() =>
            act(() => {
              hinted.current = true;
              setHintShown(!hintShown);
            })
          }
          settings={settings}
        />
        <section
          className={`drill-play drill-with-queue${rush && paused ? " hide-paused" : ""}`}
          aria-label={def.title}
        >
          <div className="arena">
            <div className="hold-slot">
              <div className="section-label">HOLD</div>
              <PiecePreview type={state.hold} muted={!state.canHold || def.allowHold === false} />
            </div>
            <div
              className="board-frame"
              ref={board}
              tabIndex={0}
              aria-label="Puzzle keyboard controls"
              onPointerDown={() => board.current?.focus()}
            >
              <BoardCanvas
                board={state.board}
                active={state.active}
                paused={playing && state.status !== "playing"}
                guide={hintShown && state.pieces === 0 ? guide : undefined}
              />
              {playing && state.status === "paused" && (
                <div className="board-overlay">
                  <h2>Paused</h2>
                  <button className="button primary" onClick={() => act(togglePause)}>
                    Resume
                  </button>
                </div>
              )}
            </div>
            <div className="next-slot">
              <div className="section-label">NEXT</div>
              {state.queue.slice(0, 5).map((type, i) => (
                <div key={i} className="next-piece">
                  <PiecePreview type={type} />
                </div>
              ))}
            </div>
          </div>
          {playing ? (
            <div className="board-actions">
              {!rush && (
                <>
                  <button className="button" disabled={!state.canUndo} onClick={() => act(undo)}>
                    Undo
                  </button>
                  <button className="button" onClick={() => act(restart)}>
                    Retry
                  </button>
                </>
              )}
              <button className="button" onClick={() => act(togglePause)}>
                {state.status === "paused" ? "Resume" : "Pause"}
              </button>
              {def.source === "session" && (
                <button
                  className="button"
                  onClick={() =>
                    act(() => {
                      session.giveUp();
                      refresh();
                    })
                  }
                >
                  Show answer
                </button>
              )}
            </div>
          ) : rush ? null : (
            <PuzzleResult
              session={session}
              def={def}
              canUndo={state.canUndo}
              onRetry={() => act(restart)}
              onUndo={() => act(undo)}
              onNext={onNext}
              comeBack={comeBack}
            />
          )}
        </section>
      </main>
      {settingsOpen && (
        <SettingsDialog
          settings={settings}
          seed={state.seed}
          onApply={(next) => {
            applySettings(next);
            onSettingsChange(next);
          }}
          onClose={closeSettings}
        />
      )}
    </>
  );
}
