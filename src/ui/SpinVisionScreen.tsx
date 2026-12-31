import { useCallback, useEffect, useRef, useState } from "react";
import type { MatchPuzzle } from "../core/matchPuzzles";
import { best, recordSession } from "../core/progress";
import type { SessionRecord } from "../core/progress";
import type { PuzzleSession } from "../core/puzzle";
import { saveSettings } from "../core/settings";
import type { Settings } from "../core/settings";
import {
  loadSeen, markSeen, nextPuzzle, RUSH_ID, RushRun, saveSeen, spinRecord, TIERS, tierOf, tierStatus,
} from "../core/spinVision";
import type { Tier } from "../core/spinVision";
import { ModuleHeader } from "./ModuleHeader";
import { readProgress, storage, writeProgress } from "./progressStorage";
import { PuzzleRun } from "./PuzzleScreen";
import { newSessionId } from "./sessionId";
import { SettingsDialog } from "./SettingsDialog";
import { SpinMenu, statusText } from "./SpinMenu";
import { SpinRushResults } from "./SpinRushResults";

type View =
  | { kind: "menu" }
  // `replay` is a missed rush puzzle tried again, so it is not saved.
  | { kind: "calm"; puzzle: MatchPuzzle; turn: number; replay: boolean }
  | { kind: "rush"; run: RushRun; note: string }
  | { kind: "over"; score: number; priorBest: number | null; saved: boolean; missed: MatchPuzzle[] };

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

function remember(puzzle: MatchPuzzle | null) {
  const s = storage();
  if (s && puzzle) saveSeen(s, markSeen(loadSeen(s), puzzle.id));
}

function save(record: SessionRecord): boolean {
  return writeProgress(recordSession(readProgress(), record));
}

function calmPuzzle(tier: Tier) {
  const s = storage();
  return nextPuzzle(tier, s ? loadSeen(s) : [], newSeed());
}

export function SpinVisionScreen({
  tier: openTier,
  settings: initial,
  onHome,
  onGuide,
}: {
  /** Opens straight on a puzzle of this tier. */
  tier?: string;
  settings: Settings;
  onHome: (settings?: Settings) => void;
  /** Leaves for a page of the Learn tab, by its id. */
  onGuide: (id: string, settings: Settings) => void;
}) {
  const [settings, setSettings] = useState(initial);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [first] = useState(() => {
    const found = TIERS.find((t) => t.id === openTier);
    return found ? calmPuzzle(found) : null;
  });
  const [view, setView] = useState<View>(
    first ? { kind: "calm", puzzle: first, replay: false, turn: 0 } : { kind: "menu" },
  );
  useEffect(() => remember(first), [first]);
  const [now, setNow] = useState(0);
  const [unsaved, setUnsaved] = useState(false);
  const turn = useRef(0);
  const ended = useRef<RushRun | null>(null);
  const run = view.kind === "rush" ? view.run : null;

  const show = (puzzle: MatchPuzzle, replay = false) => {
    remember(puzzle);
    setUnsaved(false);
    setView({ kind: "calm", puzzle, replay, turn: ++turn.current });
  };
  const play = (tier: Tier) => show(calmPuzzle(tier));
  const rush = () => {
    const fresh = new RushRun(newSeed(), performance.now());
    remember(fresh.current);
    setNow(performance.now());
    setView({ kind: "rush", run: fresh, note: "" });
  };

  const end = useCallback((done: RushRun) => {
    if (ended.current === done) return;
    ended.current = done;
    const priorBest = best(readProgress(), RUSH_ID, "score");
    const saved = save(done.record(newSessionId(), Date.now(), performance.now()));
    setView({ kind: "over", score: done.solved, priorBest, saved, missed: done.missed });
  }, []);

  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => {
      const t = performance.now();
      if (run.over(t)) end(run);
      else setNow(t);
    }, 100);
    return () => clearInterval(id);
  }, [run, end]);

  const rushFinish = useCallback(
    (session: PuzzleSession) => {
      if (!run) return;
      const solved = session.status === "solved";
      run.finish(solved, session.endedAt);
      if (!run.current) return end(run);
      remember(run.current);
      setView({ kind: "rush", run, note: solved ? "Solved" : "Missed" });
    },
    [run, end],
  );
  const rushPaused = useCallback(
    (paused: boolean) => {
      if (paused) run?.pause(performance.now());
      else run?.resume(performance.now());
    },
    [run],
  );

  const replay = view.kind === "calm" && view.replay;
  const calmTier = view.kind === "calm" ? tierOf(view.puzzle).id : null;
  const calmFinish = useCallback(
    (session: PuzzleSession, hinted: boolean) => {
      if (calmTier && !replay)
        setUnsaved(!save(spinRecord(calmTier, session, hinted, newSessionId(), Date.now())));
      // Redraws the tier status shown above the board.
      setNow(performance.now());
    },
    [calmTier, replay],
  );

  const toMenu = () => setView({ kind: "menu" });
  const shared = {
    title: "Spin vision",
    settings,
    onSettingsChange: setSettings,
    onHome,
  };

  if (view.kind === "calm") {
    const tier = TIERS.find((t) => t.id === calmTier)!;
    return (
      <div className="app-shell">
        <PuzzleRun
          {...shared}
          key={view.turn}
          def={view.puzzle}
          onNext={() => play(tier)}
          onFinish={calmFinish}
          actions={<button className="button" onClick={toMenu}>All kinds</button>}
          hud={
            <p className="spin-hud">
              {tier.title} ·{" "}
              {view.replay ? "Practice, not counted" : statusText(tierStatus(readProgress(), tier.id))}
              {unsaved && " · Browser storage is full or unavailable; not saved"}
            </p>
          }
        />
      </div>
    );
  }
  if (view.kind === "rush" && view.run.current) {
    const left = Math.ceil(view.run.remainingMs(now) / 1000);
    return (
      <div className="app-shell">
        <PuzzleRun
          {...shared}
          rush
          key={view.run.tried}
          def={view.run.current}
          onNext={null}
          onFinish={rushFinish}
          onPaused={rushPaused}
          actions={<button className="button" onClick={toMenu}>Quit rush</button>}
          hud={
            <p className="spin-hud">
              <strong>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</strong>
              {" "}· Solved {view.run.solved} · Misses left {view.run.missesLeft}
              <span role="status">{view.note && ` · Last one: ${view.note}`}</span>
            </p>
          }
        />
      </div>
    );
  }
  return (
    <div className="app-shell">
      <ModuleHeader
        title="Spin vision"
        onHome={() => onHome(settings)}
        onSettings={() => setSettingsOpen(true)}
      />
      {view.kind === "over" ? (
        <SpinRushResults
          {...view}
          onTry={(puzzle) => show(puzzle, true)}
          onAgain={rush}
          onMenu={toMenu}
        />
      ) : (
        <SpinMenu
          progress={readProgress()}
          onTier={(id) => play(TIERS.find((t) => t.id === id)!)}
          onRush={rush}
          onGuide={(id) => onGuide(id, settings)}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          settings={settings}
          seed={0}
          onApply={(next) => {
            setSettings(next);
            try {
              saveSettings(localStorage, next);
            } catch {
              // Settings stay active for this session.
            }
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
