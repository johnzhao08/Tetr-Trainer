import {
  frameChanged,
  frameView,
  newPacer,
  paceStep,
  resetPacer,
  settlePause,
  startFrame,
} from "../core/frameView";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Controller } from "../core/controller";
import { Game } from "../core/game";
import {
  ACTIONS,
  defaultSettings,
  loadSettings,
  saveSettings,
} from "../core/settings";
import type { Settings } from "../core/settings";
import { cuesDuring } from "../core/soundCues";
import { Metronome } from "./metronome";
import { sounds } from "./sounds";
function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
export function initialSettings() {
  try {
    return loadSettings(localStorage);
  } catch {
    return defaultSettings();
  }
}
export function createFreeplay() {
  return new Game(newSeed(), initialSettings());
}
export function useTrainer(
  session?: Controller,
  /**
   * `pps` is a metronome pace that overrides the saved one, such as a drill's
   * pacer. `onRestart` replaces the game's own restart, key and button alike.
   */
  options: { pps?: number; onBestMove?: () => void; onRestart?: () => void } = {},
  /** Stops game keys, for a dialog the screen owns. */
  suspended = false,
) {
  const [game] = useState<Controller>(() => session ?? createFreeplay());
  const [state, setState] = useState(() => ({
    ...game.state,
    canUndo: game.canUndo,
    elapsedMs: game.elapsedMs,
    queue: [...game.state.queue],
  }));
  const [settings, setSettings] = useState(game.settings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const refresh = useCallback(
    () =>
      setState({
        ...game.state,
        canUndo: game.canUndo,
        elapsedMs: game.elapsedMs,
        queue: [...game.state.queue],
      }),
    [game],
  );
  // In a ref: resubscribing the keys mid-play would drop held input.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  // Game time owed to the simulation, shared by frames and input events.
  const pacer = useRef(newPacer(0));
  const restart = useCallback(() => {
    sounds.stop();
    if (latest.current.onRestart) return latest.current.onRestart();
    game.restart(newSeed());
    resetPacer(pacer.current, performance.now());
    refresh();
  }, [game, refresh]);
  const undo = useCallback(() => {
    sounds.stop();
    game.undo();
    refresh();
  }, [game, refresh]);
  const togglePause = useCallback(() => {
    if (game.state.status === "paused") game.resume();
    else game.pause();
    settlePause(pacer.current, performance.now());
    refresh();
  }, [game, refresh]);
  const openSettings = useCallback(() => {
    game.pause();
    settlePause(pacer.current, performance.now());
    refresh();
    setSettingsOpen(true);
  }, [game, refresh]);
  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    game.clearInput();
    refresh();
  }, [game, refresh]);
  const applySettings = useCallback(
    (next: Settings) => {
      game.configure(next);
      setSettings(game.settings);
      let saved = false;
      try {
        saved = saveSettings(localStorage, game.settings);
      } catch {
        /* Storage may be disabled. */
      }
      setNotice(
        saved
          ? "Settings saved."
          : "Settings applied for this session. Browser storage is unavailable.",
      );
      setSettingsOpen(false);
      refresh();
    },
    [game, refresh],
  );
  const toggleMetronome = useCallback(() => {
    const next = {
      ...game.settings,
      metronome: {
        ...game.settings.metronome,
        enabled: !game.settings.metronome.enabled,
      },
    };
    game.configure(next);
    setSettings(game.settings);
    try {
      saveSettings(localStorage, game.settings);
    } catch {
      /* Storage may be disabled; the toggle still applies this session. */
    }
  }, [game]);
  // The click runs only while the piece clock does: pause, game over, a
  // finished drill and a hidden tab (which pauses) all silence it.
  const { enabled, volume, accent } = settings.metronome;
  const pace = options.pps ?? settings.metronome.pps;
  const ticking =
    enabled &&
    state.status === "playing" &&
    (game.phase === undefined || game.phase === "playing");
  const metronome = useRef<Metronome | null>(null);
  useEffect(() => {
    if (!ticking) {
      metronome.current?.stop();
      return;
    }
    metronome.current ??= new Metronome();
    metronome.current.start({ pps: pace, volume, accent });
  }, [ticking, pace, volume, accent]);
  useEffect(
    () => () => {
      sounds.stop();
      metronome.current?.dispose();
      metronome.current = null;
    },
    [],
  );
  useEffect(() => {
    const pace = pacer.current;
    resetPacer(pace, performance.now());
    let frame = 0;
    const pressed = new Set<string>();
    // Only keys and ticks sound; undo, restart and a screen's own changes do not.
    const sounded = (act: () => void) =>
      sounds.play(cuesDuring(game, act), game.settings.sounds);
    const advance = (now: number) => {
      const before = frameView(game);
      // Timing is advanced at both input events and render callbacks; input cannot move backwards in time.
      sounded(() => game.tick(paceStep(pace, now)));
      if (frameChanged(before, frameView(game))) refresh();
    };
    const tick = (now: number) => {
      startFrame(pace);
      advance(now);
      frame = requestAnimationFrame(tick);
    };
    const keydown = (event: KeyboardEvent) => {
      if (settingsOpen || suspended || event.isComposing || event.metaKey) return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          "input,select,textarea,button,summary,[contenteditable=true]",
        )
      )
        return;
      const action = ACTIONS.find(
        (a) => game.settings.bindings[a] === event.code,
      );
      if (!action) return;
      event.preventDefault();
      if (event.repeat || pressed.has(event.code)) return;
      pressed.add(event.code);
      sounds.unlock(game.settings.sounds);
      advance(performance.now());
      if (action === "restart") restart();
      else if (action === "pause") togglePause();
      else if (action === "undo") undo();
      else if (action === "bestMove") latest.current.onBestMove?.();
      else {
        sounded(() => game.keyDown(action));
        refresh();
      }
    };
    const keyup = (event: KeyboardEvent) => {
      pressed.delete(event.code);
      const action = ACTIONS.find(
        (a) => game.settings.bindings[a] === event.code,
      );
      if (action) {
        advance(performance.now());
        // Letting go can turn the piece back to the other held direction.
        sounded(() => game.keyUp(action));
        refresh();
      }
    };
    const blur = () => {
      game.pause();
      pressed.clear();
      resetPacer(pace, performance.now());
      refresh();
    };
    const visibility = () => {
      if (document.hidden) blur();
      else {
        resetPacer(pace, performance.now());
      }
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", visibility);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      game.clearInput();
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [game, refresh, restart, settingsOpen, suspended, togglePause, undo]);
  return {
    state,
    settings,
    settingsOpen,
    notice,
    refresh,
    restart,
    undo,
    togglePause,
    openSettings,
    closeSettings,
    applySettings,
    toggleMetronome,
  };
}
