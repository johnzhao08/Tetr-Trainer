import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionRecord } from "../core/progress";
import {
  freeplaySession,
  lastActivityAt,
  markPeeked,
  markUndone,
  readSavePref,
  saveFreeplayRecord,
  wasPeeked,
  wasUndone,
  writeSavePref,
} from "./freeplaySave";
import { reviewLog } from "../core/coachHistory";
import { followGame } from "../core/coachLog";
import type { CoachLog } from "../core/coachLog";
import { calibrateBot } from "../core/calibrate";
import { Game } from "../core/game";
import { defaultOptions, LEAGUE_PRESSURE, SLOW_ROOM_PPS } from "../core/incoming";
import { chosenRank } from "../core/player";
import { keyLabel } from "../core/settings";
import { BestMoveText } from "./BestMoveText";
import { BoardCanvas } from "./BoardCanvas";
import { IncomingMeter, VersusInfo } from "./DrillHud";
import { Icon } from "./Icon";
import { FreeplayStats, PRESSURE_LABELS } from "./FreeplayStats";
import type { Pressure } from "./FreeplayStats";
import { CoachSummary } from "./CoachSummary";
import { ModuleHeader } from "./ModuleHeader";
import { More } from "./More";
import { PiecePreview } from "./PiecePreview";
import { readPlayer, readProgress, writeReview } from "./progressStorage";
import { SettingsDialog } from "./SettingsDialog";
import { useBestMove } from "./useBestMove";
import { useBotPlanner } from "./useBotPlanner";
import { useCoach } from "./useCoach";
import { useTrainer } from "./useTrainer";

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

function applyPressure(game: Game, pressure: Pressure) {
  game.setOptions({
    ...defaultOptions(),
    ...(pressure !== "off" && LEAGUE_PRESSURE),
    opponent:
      pressure === "opponent" ? { seed: newSeed(), apm: 30, surge: true, receives: true } : undefined,
    bot: pressure === "spar" ? calibrateBot(readProgress(), newSeed()) : undefined,
    // Set explicitly so leaving the slow room clears the cap.
    ppsCap: pressure === "slow" ? SLOW_ROOM_PPS : undefined,
  });
}

// Freeplay is saved to progress only when the player opts in.
export function FreeplayScreen({
  session,
  coachLog,
  pressure,
  onPressure,
  onHome,
}: {
  session: Game;
  /** The coach's log of the retained game, kept by App so it outlives this screen. */
  coachLog: CoachLog;
  pressure: Pressure;
  onPressure: (pressure: Pressure) => void;
  onHome: () => void;
}) {
  // A restart leaves entries to drop before the coach reads on.
  useEffect(() => coachLog.truncate(session.state.pieces));
  const coach = useCoach(coachLog, true, session.state.status === "playing");
  const onShown = useCallback(() => markPeeked(session), [session]);
  const hint = useBestMove(session, coach.askBest, onShown);
  const {
    state,
    settings,
    settingsOpen,
    notice,
    restart,
    undo,
    togglePause,
    openSettings,
    closeSettings,
    applySettings,
    toggleMetronome,
  } = useTrainer(session, {
    pps: pressure === "slow" ? SLOW_ROOM_PPS : undefined,
    onBestMove: hint.press,
  });
  useBotPlanner(session);
  const arena = useRef<HTMLDivElement>(null);
  const [saveGames, setSaveGames] = useState(readSavePref);
  // The latest game as a record (null under 40 pieces), refreshed every
  // render so it can still be saved after a restart has wiped the game.
  const latest = useRef<SessionRecord | null>(null);
  const saveOn = useRef(saveGames);
  // The game the coach's log is about, for the same reason.
  const reviewed = useRef({ id: "", at: 0, peeked: false });
  const saveReview = useCallback(() => {
    const { id, at, peeked } = reviewed.current;
    writeReview(id, peeked ? null : reviewLog(coachLog, { id, at, source: { kind: "freeplay" } }));
  }, [coachLog]);
  const flush = useCallback(() => {
    if (saveOn.current) saveFreeplayRecord(latest.current);
    saveReview();
  }, [saveReview]);
  useEffect(() => {
    saveOn.current = saveGames;
    latest.current = freeplaySession(session);
    const id = `freeplay-${session.state.seed}`;
    reviewed.current = { id, at: lastActivityAt(session), peeked: wasPeeked(session) };
  });
  const readAll = state.status === "over" && coach.report.done === coach.report.total;
  useEffect(() => {
    if (readAll) saveReview();
  }, [readAll, saveReview]);
  // A new seed means a restart: the cleanup saves the game that just ended.
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [session, state.seed, flush]);
  const leave = () => {
    flush();
    onHome();
  };
  useEffect(
    () => followGame(coachLog, session, () => markUndone(session)),
    [coachLog, session],
  );
  const meter = pressure === "opponent" || pressure === "spar" || state.incoming.length > 0;
  const changePressure = (next: Pressure) => {
    applyPressure(session, next);
    onPressure(next);
    restart();
    arena.current?.focus();
  };
  useEffect(() => {
    if (!settingsOpen) arena.current?.focus();
  }, [settingsOpen]);
  const focus = () => arena.current?.focus();
  const act = (fn: () => void) => {
    fn();
    focus();
  };
  const [rank] = useState(() => chosenRank(readPlayer(), readProgress()));
  // "What did I miss?" stays answered until play goes on.
  const [asked, setAsked] = useState(false);
  if (asked && state.status === "playing") setAsked(false);
  const reviewing = state.status === "over" || (asked && state.status === "paused");
  const whatMissed = () => {
    if (state.status === "playing") togglePause();
    setAsked(true);
  };
  return (
    <div className="app-shell">
      <ModuleHeader title="Freeplay" onHome={leave} onSettings={openSettings} />
      <main>
        <div className="practice-layout">
          <section className="play-area" aria-label="Free play">
            <div
              className="arena"
              ref={arena}
              tabIndex={0}
              aria-label="Game keyboard controls"
              onPointerDown={focus}
            >
              <div className="hold-slot">
                <div className="section-label">
                  HOLD <kbd>{keyLabel(settings.bindings.hold)}</kbd>
                </div>
                <PiecePreview type={state.hold} muted={!state.canHold} />
              </div>
              <div className={meter ? "board-wrap with-meter" : "board-wrap"}>
                {meter && <IncomingMeter state={state} now={session.elapsedMs} />}
              <div className="board-frame">
                <BoardCanvas
                  board={state.board}
                  active={state.active}
                  paused={state.status !== "playing"}
                  hint={hint.best?.move.piece}
                />
                {state.allClearId !== null && (
                  <div
                    key={state.allClearId}
                    className="all-clear"
                    role="status"
                  >
                    all clear
                  </div>
                )}
                {state.status !== "playing" && (
                  <div className="board-overlay">
                    <h2>{state.status === "over" ? "Game over" : "Paused"}</h2>
                    <button
                      className="button primary"
                      onClick={() =>
                        act(state.status === "over" ? restart : togglePause)
                      }
                    >
                      {state.status === "over" ? "Restart" : "Resume"}
                      <Icon
                        name={state.status === "over" ? "restart" : "play"}
                      />
                    </button>
                  </div>
                )}
              </div>
              </div>
              <div className="next-slot">
                <div className="section-label">NEXT</div>
                {state.queue.slice(0, 5).map((type, i) => (
                  <div className="next-piece" key={i}>
                    <PiecePreview type={type} />
                  </div>
                ))}
              </div>
            </div>
            <div className="board-actions">
              <button
                className="button quiet"
                disabled={!state.canUndo}
                onClick={() => act(undo)}
              >
                <Icon name="undo" />
                Undo
                <kbd>{keyLabel(settings.bindings.undo)}</kbd>
              </button>
              <button className="button quiet" onClick={() => act(restart)}>
                <Icon name="restart" />
                Restart<kbd>{keyLabel(settings.bindings.restart)}</kbd>
              </button>
              <button
                className="button quiet"
                disabled={state.status === "over"}
                onClick={() => act(togglePause)}
              >
                <Icon name={state.status === "paused" ? "play" : "pause"} />
                {state.status === "paused" ? "Resume" : "Pause"}
                <kbd>{keyLabel(settings.bindings.pause)}</kbd>
              </button>
            </div>
            <BestMoveText best={hint.best} />
            <p className="key-help">
              Stuck? Press <kbd>{keyLabel(settings.bindings.bestMove)}</kbd> to show the best move.
            </p>
            {hint.best || wasPeeked(session) ? (
              <p className="step-note" role="note">
                You looked at the best move, so this run does not count toward your goals.
              </p>
            ) : (
              saveGames &&
              wasUndone(session) && (
                <p className="step-note" role="note">
                  You used undo, so this game does not count toward your trends.
                </p>
              )
            )}
          </section>
          <aside className="right-panel">
            <FreeplayStats state={state} onToggle={focus} />
            <VersusInfo state={state} />
            <button className="button" disabled={reviewing} onClick={whatMissed}>What did I miss?</button>
            <label className="pressure-select">
              Mode
              <select value={pressure} onChange={(e) => changePressure(e.target.value as Pressure)}>
                {(Object.keys(PRESSURE_LABELS) as Pressure[]).map((key) => (
                  <option key={key} value={key}>{PRESSURE_LABELS[key]}</option>
                ))}
              </select>
            </label>
            <More title="Options" onToggle={focus}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={settings.metronome.enabled}
                  onChange={() => act(toggleMetronome)}
                />
                <span>
                  Metronome ({(pressure === "slow" ? SLOW_ROOM_PPS : settings.metronome.pps).toFixed(1)} PPS)
                </span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={saveGames}
                  onChange={(e) => {
                    setSaveGames(e.currentTarget.checked);
                    writeSavePref(e.currentTarget.checked);
                    focus();
                  }}
                />
                <span>Save games for your trends</span>
              </label>
              <p className="step-note">
                Games of 40 pieces or more. The coach keeps count of your mistakes either way.
              </p>
            </More>
          </aside>
        </div>
        {reviewing && <CoachSummary coach={coach.report} rank={rank} />}
        <div className="notice" role="status">
          {notice}
        </div>
      </main>
      {settingsOpen && (
        <SettingsDialog
          settings={settings}
          seed={state.seed}
          onApply={applySettings}
          onClose={closeSettings}
        />
      )}
    </div>
  );
}
