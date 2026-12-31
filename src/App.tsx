import { useEffect, useState } from "react";
import { SettingsDialog } from "./ui/SettingsDialog";
import { createFreeplay } from "./ui/useTrainer";
import { DataSection } from "./ui/DataSection";
import { FreeplayScreen } from "./ui/FreeplayScreen";
import { CoachLog, FREEPLAY_KEPT } from "./core/coachLog";
import type { Pressure } from "./ui/FreeplayStats";
import { HandlingWizard } from "./ui/HandlingWizard";
import { HomeScreen } from "./ui/HomeScreen";
import type { HomeTab } from "./ui/HomeTabs";
import { ModuleScreen } from "./ui/ModuleScreen";
import { DecisionScreen } from "./ui/DecisionScreen";
import { DrillScreen } from "./ui/DrillScreen";
import { VisionScreen } from "./ui/VisionScreen";
import { LessonScreen } from "./ui/LessonScreen";
import { PuzzleScreen } from "./ui/PuzzleScreen";
import type { OpenReplay } from "./ui/openReplay";
import { ReplayScreen } from "./ui/ReplayScreen";
import { SpinVisionScreen } from "./ui/SpinVisionScreen";
import type { Game } from "./core/game";
import type { PuzzleDef } from "./core/puzzle";
import { parseItem } from "./core/openerReview";
import { saveSettings } from "./core/settings";
import type { Settings } from "./core/settings";
import { initialSettings } from "./ui/useTrainer";
import type { Player } from "./core/player";
import type { Start } from "./core/skills";
import { readPlayer, writePlayer } from "./ui/progressStorage";
import { sounds } from "./ui/sounds";

type View =
  | { kind: "home" }
  | { kind: "freeplay" }
  | { kind: "replay" }
  | { kind: "handling" }
  | { kind: "decision" }
  | { kind: "module"; id: string; item?: string; from?: string }
  | { kind: "drill"; id: string; skill?: string }
  | { kind: "vision" }
  | { kind: "spin"; tier?: string }
  | { kind: "puzzle"; id: string; set?: PuzzleDef[] }
  | { kind: "lesson"; id: string };

export default function App() {
  const [view, setView] = useState<View>({ kind: "home" });
  const [freeplay, setFreeplay] = useState<Game | null>(null);
  // Kept here so it survives leaving and re-entering freeplay.
  const [coachLog] = useState(() => new CoachLog(FREEPLAY_KEPT));
  // Also kept here, with what the coach has read so far.
  const [replay, setReplay] = useState<OpenReplay | null>(null);
  const [pressure, setPressure] = useState<Pressure>("off");
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Kept here so returning home lands on the section you left.
  const [homeTab, setHomeTab] = useState<HomeTab>("train");
  const [player, setPlayer] = useState(readPlayer);
  // Goes up when a backup or a reset replaced what home shows.
  const [dataVersion, setDataVersion] = useState(0);
  // Starting audio can take a tenth of a second, which the first key of a run
  // must not wait for. Any click before it, such as the one on Start, will do.
  useEffect(() => {
    const ready = () => sounds.unlock(settings.sounds);
    document.addEventListener("click", ready);
    return () => document.removeEventListener("click", ready);
  }, [settings.sounds]);
  // Screens hand back the settings they ended with; adopt them before leaving.
  const adopt = (next?: Settings) => {
    if (!next) return;
    setSettings(next);
    freeplay?.configure(next);
  };
  const goHome = (next?: Settings) => {
    adopt(next);
    setView({ kind: "home" });
  };
  const pickPlayer = (next: Player) => {
    setPlayer(next);
    // If storage is unavailable the pick still holds for this session.
    writePlayer(next);
  };
  const start = (to: Start, next?: Settings) => {
    adopt(next);
    setView(to);
  };
  /** `from`: the drill that led there, for the way back. */
  const open = (id: string, next?: Settings, from?: string) => {
    adopt(next);
    setView({ kind: "module", id, from });
  };
  const applySettings = (next: Settings) => {
    setSettings(next);
    freeplay?.configure(next);
    try {
      saveSettings(localStorage, next);
    } catch {
      // Settings remain active for this app session.
    }
  };
  if (view.kind === "handling")
    return (
      <HandlingWizard
        settings={settings}
        onApply={(next) => {
          applySettings(next);
          setView({ kind: "home" });
        }}
        onHome={goHome}
      />
    );
  if (view.kind === "freeplay" && freeplay)
    return (
      <FreeplayScreen
        session={freeplay}
        coachLog={coachLog}
        pressure={pressure}
        onPressure={setPressure}
        onHome={() => {
          freeplay.pause();
          goHome(freeplay.settings);
        }}
      />
    );
  if (view.kind === "decision")
    return <DecisionScreen settings={settings} onHome={goHome} />;
  if (view.kind === "drill")
    return (
      <DrillScreen
        key={`${view.id} ${view.skill}`}
        id={view.id}
        skill={view.skill}
        player={player}
        settings={settings}
        onDrill={(id, next) => {
          adopt(next);
          setView({ kind: "drill", id });
        }}
        onStart={start}
        onGuide={(id, next) => open(id, next, view.id)}
        onHome={goHome}
      />
    );
  if (view.kind === "vision")
    return <VisionScreen settings={settings} onHome={goHome} />;
  if (view.kind === "spin")
    return (
      <SpinVisionScreen
        tier={view.tier}
        settings={settings}
        onHome={goHome}
        onGuide={open}
      />
    );
  if (view.kind === "puzzle")
    return (
      <PuzzleScreen
        key={view.id}
        id={view.id}
        set={view.set}
        settings={settings}
        onHome={goHome}
      />
    );
  if (view.kind === "lesson")
    return (
      <LessonScreen
        key={view.id}
        id={view.id}
        settings={settings}
        onDrill={(id, next) => {
          adopt(next);
          setView({ kind: "drill", id });
        }}
        onSpin={(tier, next) => start({ kind: "spin", tier }, next)}
        onHome={goHome}
      />
    );
  if (view.kind === "module")
    return (
      <ModuleScreen
        key={view.id}
        id={view.id}
        item={view.item}
        from={view.from}
        settings={settings}
        onHome={goHome}
        onStart={start}
      />
    );
  const settingsDialog = settingsOpen && (
    <SettingsDialog
      settings={settings}
      seed={freeplay?.state.seed ?? 0}
      onApply={(next) => {
        applySettings(next);
        setSettingsOpen(false);
      }}
      onHandling={() => {
        setSettingsOpen(false);
        setView({ kind: "handling" });
      }}
      onClose={() => setSettingsOpen(false)}
    >
      {view.kind === "home" && (
        <DataSection
          onChange={() => {
            setDataVersion((n) => n + 1);
            // A backup may have brought a saved rank with it.
            setPlayer(readPlayer());
            // What it saved is gone, so it must not look as if it still counts.
            setReplay(null);
          }}
        />
      )}
    </SettingsDialog>
  );
  if (view.kind === "replay")
    return (
      <>
        <ReplayScreen
          replay={replay}
          rank={player.rank}
          onReplay={setReplay}
          onStart={start}
          onHome={() => goHome()}
          onSettings={() => setSettingsOpen(true)}
        />
        {settingsDialog}
      </>
    );
  return (
    <div className="app-shell">
      <HomeScreen
        key={dataVersion}
        tab={homeTab}
        onTab={setHomeTab}
        player={player}
        onPlayer={pickPlayer}
        onStart={start}
        freeplayActive={freeplay !== null}
        onFreeplay={() => {
          if (!freeplay) setFreeplay(createFreeplay());
          setView({ kind: "freeplay" });
        }}
        onReplay={() => setView({ kind: "replay" })}
        onOpen={open}
        instantSoftDrop={settings.instantSoftDrop}
        onReviewOpener={(item) => {
          const parsed = parseItem(item, settings.instantSoftDrop);
          if (parsed) setView({ kind: "module", id: parsed.opener, item });
        }}
        onHandling={() => setView({ kind: "handling" })}
        onDecision={() => setView({ kind: "decision" })}
        onDrill={(id) => setView({ kind: "drill", id })}
        onVision={() => setView({ kind: "vision" })}
        onSpinVision={() => setView({ kind: "spin" })}
        onPuzzle={(id) => setView({ kind: "puzzle", id })}
        onPuzzleSet={(set) => setView({ kind: "puzzle", id: set[0].id, set })}
        onLesson={(id) => setView({ kind: "lesson", id })}
        onSettings={() => setSettingsOpen(true)}
      />
      {settingsDialog}
    </div>
  );
}
