import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Stage } from "../core/curriculum";
import type { DrillDef } from "../core/drill";
import { HARD_MOMENTS } from "../core/hardMoments";
import type { HardMoment } from "../core/hardMoments";
import { findDrill } from "../core/drillLookup";
import { sourceText } from "../core/matchStarts";
import { calibrateDrill } from "../core/calibrate";
import type { Rank } from "../core/curriculum";
import { chosenRank } from "../core/player";
import type { Player } from "../core/player";
import { forPlayer } from "../core/rankGoals";
import { levelFor, playsAtPace } from "../core/skills";
import type { Start } from "../core/skills";
import { createRun, finishRun } from "../core/drillRun";
import { saveCoachMoment, saveMistakes } from "../core/coachMoment";
import { drillReview } from "../core/coachHistory";
import { coachable } from "../core/coachSummary";
import type { MomentResult } from "../core/harvest";
import type { Outcome } from "../core/drillRun";
import { newSessionId } from "./sessionId";
import { keyLabel, saveSettings } from "../core/settings";
import type { Settings } from "../core/settings";
import { BestMoveText } from "./BestMoveText";
import { BoardCanvas } from "./BoardCanvas";
import { DrillGoal, DrillHud, IncomingMeter } from "./DrillHud";
import { Icon } from "./Icon";
import { DrillIntro } from "./DrillIntro";
import { DrillResults } from "./DrillResults";
import { momentSource } from "./HardMoments";
import { ModuleHeader } from "./ModuleHeader";
import { PiecePreview } from "./PiecePreview";
import { readMoments, readProgress, storage, whenLeft, writeReview } from "./progressStorage";
import { SettingsDialog } from "./SettingsDialog";
import { useBestMove } from "./useBestMove";
import { useBotPlanner } from "./useBotPlanner";
import { useCoach } from "./useCoach";
import { useTrainer } from "./useTrainer";

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** The drill and its stage. That of your hard moments has none, and brings `same` or those saved here. */
function lookUp(id: string, same?: HardMoment): { drill: DrillDef; stage: Stage | null } | null {
  if (id !== HARD_MOMENTS.id) return findDrill(id);
  return { drill: { ...HARD_MOMENTS, moments: same ? [same] : readMoments() }, stage: null };
}

export function DrillScreen({
  id,
  skill,
  player,
  settings,
  onDrill,
  onStart,
  onGuide,
  onHome,
}: {
  id: string;
  /** The skill it was opened for. */
  skill?: string;
  player: Player;
  settings: Settings;
  /** Opens another drill, carrying the settings this screen ended with. */
  onDrill?: (id: string, settings: Settings) => void;
  onStart?: (start: Start, settings: Settings) => void;
  /** Opens the page that explains the drill. */
  onGuide?: (id: string, settings: Settings) => void;
  onHome: (settings?: Settings) => void;
}) {
  const [found, setFound] = useState(() => lookUp(id));
  // 0 is the intro; each Start or Retry bumps it and remounts the run.
  const [attempt, setAttempt] = useState(0);
  const [current, setCurrent] = useState(settings);
  const [dialog, setDialog] = useState(false);
  const raw = found?.drill;
  // The rank, and whether the level needs the pacer. Fixed during a run; the
  // next one looks again, since the last run may have moved them.
  const look = () => {
    const progress = readProgress();
    const rank = chosenRank(player, progress);
    return { rank, atPace: playsAtPace(rank, progress, id) };
  };
  const [{ rank, atPace }, setNow] = useState(look);
  // Calibrate once per rank so the intro and the runs share one bot.
  const drill = useMemo(
    () => raw && calibrateDrill(forPlayer(raw, rank, atPace), readProgress()),
    [raw, rank, atPace],
  );
  if (!found || !drill) return null;
  const { stage } = found;
  return (
    <div className="app-shell">
      {attempt === 0 ? (
        <>
          <ModuleHeader
            title={drill.title}
            onHome={() => onHome(current)}
            onSettings={() => setDialog(true)}
          />
          <DrillIntro
            bestKey={keyLabel(current.bindings.bestMove)}
            skill={skill}
            def={drill}
            stage={stage}
            progress={readProgress()}
            rank={rank}
            active={!dialog}
            onStart={() => setAttempt(1)}
            onGuide={onGuide && ((guide) => onGuide(guide, current))}
          />
          {dialog && (
            <SettingsDialog
              settings={current}
              seed={0}
              onApply={(next) => {
                setCurrent(next);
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
      ) : (
        <DrillRun
          key={attempt}
          skill={skill}
          def={drill}
          stage={stage}
          rank={rank}
          settings={current}
          onSettingsChange={setCurrent}
          onRetry={(same) => {
            setNow(look());
            setFound(lookUp(id, same));
            setAttempt((n) => n + 1);
          }}
          onNext={onDrill}
          onStart={(to, next) => {
            if (to.kind !== "drill" || to.id !== id || to.skill !== skill) return onStart?.(to, next);
            // The next level of this drill: back to the intro, which explains it.
            setCurrent(next);
            setNow(look());
            setAttempt(0);
          }}
          onGuide={onGuide}
          onHome={onHome}
        />
      )}
    </div>
  );
}

/** Saves what the coach has found so far; a run has an id once it is over. */
function keepMistakes({ coach, session }: ReturnType<typeof createRun>, id: string | null): number[] {
  const s = storage();
  return s && id ? saveMistakes(s, coach, id, session.def.title) : [];
}

function DrillRun({
  skill,
  def,
  stage,
  rank,
  settings: initial,
  onSettingsChange,
  onRetry,
  onNext,
  onStart,
  onGuide,
  onHome,
}: {
  skill?: string;
  def: DrillDef;
  stage: Stage | null;
  rank: Rank;
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
  /** With a hard moment, that one again. */
  onRetry: (same?: HardMoment) => void;
  onNext?: (id: string, settings: Settings) => void;
  onStart?: (start: Start, settings: Settings) => void;
  onGuide?: (id: string, settings: Settings) => void;
  onHome: (settings?: Settings) => void;
}) {
  const [gates] = useState(() => {
    const found = levelFor(rank, readProgress(), def.id, skill);
    const level = found?.skill.levels[found.index];
    return level && "gates" in level ? level.gates : undefined;
  });
  const [run] = useState(() =>
    createRun(def, newSeed(), initial),
  );
  const { session } = run;
  const coach = useCoach(run.coach, coachable(def), session.status === "playing");
  const hint = useBestMove(session.game, coach.askBest, run.markPeeked);
  const {
    state, settings, settingsOpen, refresh, undo, restart, togglePause,
    openSettings, closeSettings, applySettings,
  } = useTrainer(run.controller, {
    pps: def.targetPps ?? def.options?.ppsCap,
    onBestMove: hint.press,
    // A fresh run like Retry, since the last one may have changed the rank.
    onRestart: () => onRetry(session.moment),
  });
  useBotPlanner(session.game);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const runId = useRef<string | null>(null);
  const retried = useRef(false);
  const status = session.status;
  const playing = status === "playing";

  // Save once per finish. The id is kept until play resumes, so a repeated
  // effect (strict mode) replaces the same record instead of adding another.
  useEffect(() => {
    if (playing) {
      runId.current = null;
      return;
    }
    runId.current ??= newSessionId();
    setOutcome(finishRun(storage(), run, runId.current, Date.now()));
  }, [playing, run]);

  // Save what the coach found once all is read. After "Retry from here" the
  // coach has given away the answers, so only the first try counts.
  const read = !playing && coach.report.done === coach.report.total;
  useEffect(() => {
    if (!read || retried.current || !runId.current) return;
    const review = drillReview(run, runId.current, Date.now());
    if (review) writeReview(runId.current, review);
  }, [read, run]);

  const [kept, setKept] = useState<readonly number[]>([]);
  useEffect(() => {
    if (read) setKept(keepMistakes(run, runId.current));
  }, [read, run]);
  // Whoever leaves before all is read keeps what was found so far.
  const keepEarly = useCallback(() => {
    if (run.coach.next()) keepMistakes(run, runId.current);
  }, [run]);
  useEffect(() => whenLeft(keepEarly), [keepEarly]);
  const goHome = () => {
    keepEarly(); // The home screen reads your puzzles before this one is gone.
    onHome(settings);
  };

  // Buttons ignore game keys, so hand focus back to the board.
  useEffect(() => {
    if (playing && !settingsOpen) board.current?.focus();
  }, [playing, settingsOpen]);
  const act = (fn: () => void) => {
    fn();
    board.current?.focus();
  };
  const retryFrom = (index: number) => {
    keepEarly();
    setKept([]);
    run.retryFrom(index);
    retried.current = true;
    setOutcome(null);
    refresh();
  };
  const practise = (index: number): MomentResult => {
    const s = storage();
    if (!s || !runId.current) return "failed";
    try {
      return saveCoachMoment(s, run.coach.entries[index], `c-${runId.current}-${index}`, def.title);
    } catch {
      return "failed";
    }
  };
  const b = settings.bindings;
  const source = session.start ?? session.opening;
  const garbageOn = !!(def.options?.opponent || def.options?.bot || state.incoming.length);
  return (
    <>
      <ModuleHeader title={def.title} onHome={goHome} onSettings={openSettings} />
      {playing ? (
        <main className="drill-layout drill-run">
          <DrillGoal session={session} state={state} stage={stage} gates={gates} />
          <section className="drill-play drill-with-queue" aria-label={def.title}>
            <div className="arena">
              <div className="hold-slot">
                <div className="section-label">
                  HOLD {!def.noHold && <kbd>{keyLabel(b.hold)}</kbd>}
                </div>
                <PiecePreview type={state.hold} muted={!state.canHold || !!def.noHold} />
              </div>
              <div className={garbageOn ? "board-wrap with-meter" : "board-wrap"}>
                {garbageOn && <IncomingMeter state={state} now={session.game.elapsedMs} />}
                <div
                  className="board-frame"
                  ref={board}
                  tabIndex={0}
                  aria-label="Drill keyboard controls"
                  onPointerDown={() => board.current?.focus()}
                >
                  <BoardCanvas board={state.board} active={state.active} paused={state.status !== "playing"} hint={hint.best?.move.piece} />
                  {state.status === "paused" && (
                    <div className="board-overlay">
                      <h2>Paused</h2>
                      <button className="button primary" onClick={() => act(togglePause)}>
                        <Icon name="play" />
                        Resume
                      </button>
                    </div>
                  )}
                </div>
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
            {coach.askBest && <BestMoveText best={hint.best} />}
            {source && <p className="step-note">{sourceText(source)}</p>}
            {session.moment && <p className="step-note">{momentSource(session.moment)}</p>}
            <div className="board-actions">
              <button className="button quiet" disabled={!state.canUndo} onClick={() => act(undo)}>
                <Icon name="undo" />
                Undo
                <kbd>{keyLabel(b.undo)}</kbd>
              </button>
              <button className="button quiet" onClick={() => act(restart)}>
                <Icon name="restart" />
                Restart
                <kbd>{keyLabel(b.restart)}</kbd>
              </button>
              <button className="button quiet" onClick={() => act(togglePause)}>
                <Icon name={state.status === "paused" ? "play" : "pause"} />
                {state.status === "paused" ? "Resume" : "Pause"}
                <kbd>{keyLabel(b.pause)}</kbd>
              </button>
            </div>
            <p className="key-help">
              {coach.askBest
                ? <>Stuck? Press <kbd>{keyLabel(b.bestMove)}</kbd> for the best move. A run with that or undo does not count.</>
                : "A run with undo does not count."}
            </p>
          </section>
          <DrillHud session={session} state={state} />
        </main>
      ) : outcome ? (
        <DrillResults
          skill={skill}
          session={session}
          stage={stage}
          rank={rank}
          outcome={outcome}
          before={run.before}
          coach={coach.report}
          kept={kept}
          restartKey={keyLabel(b.restart)}
          onRetry={() => onRetry()}
          onRepeat={() => onRetry(session.moment)}
          onRetryFrom={retryFrom}
          onPractise={practise}
          onNext={onNext && ((id) => onNext(id, settings))}
          onStart={onStart && ((start) => onStart(start, settings))}
          onGuide={onGuide && ((id) => onGuide(id, settings))}
        />
      ) : null}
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
