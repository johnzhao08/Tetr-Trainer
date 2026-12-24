export const ACTIONS = [
  "left",
  "right",
  "cw",
  "ccw",
  "flip",
  "softDrop",
  "hardDrop",
  "hold",
  "restart",
  "undo",
  "pause",
  "bestMove",
] as const;
export type Action = (typeof ACTIONS)[number];
export type Settings = {
  das: number;
  arr: number;
  dcd: number;
  softDropSpeed: number;
  instantSoftDrop: boolean;
  bindings: Record<Action, string>;
  metronome: Metronome;
  sounds: Sounds;
};
/** Game sounds; the metronome has its own volume. */
export type Sounds = {
  muted: boolean;
  /** 0 to 100. */
  volume: number;
};
export type Metronome = {
  enabled: boolean;
  /** Clicks per second, one per piece. */
  pps: number;
  /** 0 to 1. */
  volume: number;
  /** Louder click on every 7th piece, the length of one bag. */
  accent: boolean;
};
export const LABELS: Record<Action, string> = {
  left: "Move left",
  right: "Move right",
  cw: "Rotate clockwise",
  ccw: "Rotate counterclockwise",
  flip: "Rotate 180°",
  softDrop: "Soft drop",
  hardDrop: "Hard drop",
  hold: "Hold",
  restart: "Restart",
  undo: "Undo",
  pause: "Pause / resume",
  bestMove: "Show the best move",
};
export const DEFAULTS: Settings = {
  das: 110,
  arr: 0,
  dcd: 0,
  softDropSpeed: 40,
  instantSoftDrop: true,
  bindings: {
    left: "ArrowLeft",
    right: "ArrowRight",
    cw: "ArrowUp",
    ccw: "KeyZ",
    flip: "KeyA",
    softDrop: "ArrowDown",
    hardDrop: "Space",
    hold: "KeyC",
    restart: "KeyR",
    undo: "Backspace",
    pause: "Escape",
    bestMove: "KeyB",
  },
  metronome: { enabled: false, pps: 1.5, volume: 0.5, accent: true },
  sounds: { muted: false, volume: 40 },
};
export const LIMITS = {
  das: [0, 500],
  arr: [0, 100],
  dcd: [0, 200],
  softDropSpeed: [1, 200],
} as const;
export const METRONOME_LIMITS = { pps: [0.5, 5], volume: [0, 1] } as const;
export const SOUND_LIMITS = { volume: [0, 100] } as const;
export function defaultSettings(): Settings {
  return {
    ...DEFAULTS,
    bindings: { ...DEFAULTS.bindings },
    metronome: { ...DEFAULTS.metronome },
    sounds: { ...DEFAULTS.sounds },
  };
}
function normalizeMetronome(value: unknown): Metronome {
  const result = { ...DEFAULTS.metronome };
  if (!value || typeof value !== "object") return result;
  const source = value as Record<string, unknown>;
  if (typeof source.enabled === "boolean") result.enabled = source.enabled;
  if (typeof source.accent === "boolean") result.accent = source.accent;
  for (const [key, step] of [
    ["pps", 10],
    ["volume", 100],
  ] as const) {
    const n = source[key];
    if (typeof n === "number" && Number.isFinite(n)) {
      const [lo, hi] = METRONOME_LIMITS[key];
      result[key] = Math.min(hi, Math.max(lo, Math.round(n * step) / step));
    }
  }
  return result;
}
function normalizeSounds(value: unknown): Sounds {
  const result = { ...DEFAULTS.sounds };
  if (!value || typeof value !== "object") return result;
  const { muted, volume } = value as Record<string, unknown>;
  if (typeof muted === "boolean") result.muted = muted;
  if (typeof volume === "number" && Number.isFinite(volume)) {
    const [lo, hi] = SOUND_LIMITS.volume;
    result.volume = Math.min(hi, Math.max(lo, Math.round(volume)));
  }
  return result;
}
export function isBindable(code: string): boolean {
  return /^(Key[A-Z]|Digit[0-9]|Arrow(Left|Right|Up|Down)|Space|Escape|Enter|Backspace|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Tab|Bracket(Left|Right)|Semicolon|Quote|Comma|Period|Slash|Backslash|Minus|Equal|Backquote|Numpad([0-9]|Add|Subtract|Multiply|Divide|Decimal|Enter))$/.test(
    code,
  );
}
/** Actions added after keymaps were first saved, with the keys tried first. */
const ADDED_ACTIONS = [
  ["undo", ["Backspace", "KeyU"]],
  ["bestMove", ["KeyB", "KeyH"]],
] as const;
export function normalizeSettings(value: unknown): Settings {
  const result = defaultSettings();
  if (!value || typeof value !== "object") return result;
  const source = value as Record<string, unknown>;
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const n = source[key];
    if (typeof n === "number" && Number.isFinite(n))
      result[key] = Math.min(
        LIMITS[key][1],
        Math.max(LIMITS[key][0], Math.round(n)),
      );
  }
  if (typeof source.instantSoftDrop === "boolean")
    result.instantSoftDrop = source.instantSoftDrop;
  result.metronome = normalizeMetronome(source.metronome);
  result.sounds = normalizeSounds(source.sounds);
  if (source.bindings && typeof source.bindings === "object") {
    const bindings = { ...(source.bindings as Record<string, unknown>) };
    // Upgrade saved controls without overwriting an existing assignment.
    for (const [action, preferred] of ADDED_ACTIONS) {
      if (Object.hasOwn(bindings, action)) continue;
      const letters = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (l) => `Key${l}`);
      bindings[action] = [...preferred, ...letters].find(
        (code) => !Object.values(bindings).includes(code),
      );
    }
    // Saved keymaps are atomic: corrupt/duplicate bindings must never strand an action.
    const codes = ACTIONS.map((action) => bindings[action]);
    if (
      codes.every((code) => typeof code === "string" && isBindable(code)) &&
      new Set(codes).size === ACTIONS.length
    )
      result.bindings = Object.fromEntries(
        ACTIONS.map((action, i) => [action, codes[i]]),
      ) as Record<Action, string>;
  }
  return result;
}
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export const STORAGE_KEY = "tetr-trainer.settings.v1";
export function loadSettings(storage: StorageLike): Settings {
  try {
    return normalizeSettings(
      JSON.parse(storage.getItem(STORAGE_KEY) ?? "null"),
    );
  } catch {
    return defaultSettings();
  }
}
export function saveSettings(
  storage: StorageLike,
  settings: Settings,
): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeSettings(settings)));
    return true;
  } catch {
    return false;
  }
}
export function keyLabel(code: string): string {
  const labels: Record<string, string> = {
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
    Space: "Space",
    Escape: "Esc",
    Backspace: "⌫",
    ShiftLeft: "L Shift",
    ShiftRight: "R Shift",
    ControlLeft: "L Ctrl",
    ControlRight: "R Ctrl",
    AltLeft: "L Alt",
    AltRight: "R Alt",
  };
  return labels[code] ?? code.replace(/^Key|^Digit/, "");
}
// Reassignment swaps the two actions so neither loses its binding.
export function rebind(
  settings: Settings,
  action: Action,
  code: string,
): Settings {
  if (!isBindable(code)) return settings;
  const bindings = { ...settings.bindings };
  const conflict = ACTIONS.find((a) => a !== action && bindings[a] === code);
  if (conflict) bindings[conflict] = bindings[action];
  bindings[action] = code;
  return { ...settings, bindings };
}
