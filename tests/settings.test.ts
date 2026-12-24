import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  defaultSettings,
  loadSettings,
  normalizeSettings,
  rebind,
  saveSettings,
  STORAGE_KEY,
} from "../src/core/settings";
import type { StorageLike } from "../src/core/settings";

function storage(initial: string | null = null): StorageLike {
  let saved = initial;
  return {
    getItem: () => saved,
    setItem: (_key, value) => {
      saved = value;
    },
  };
}

describe("handling settings", () => {
  it("returns isolated defaults and recovers missing, corrupt, and unsupported saved values", () => {
    const defaults = defaultSettings();
    defaults.bindings.left = "KeyQ";
    expect(defaultSettings().bindings.left).toBe("ArrowLeft");
    for (const input of [
      null,
      "",
      "{broken",
      "null",
      "[]",
      "true",
      "42",
      '"settings"',
    ])
      expect(loadSettings(storage(input))).toEqual(defaultSettings());
  });

  it("clamps and rounds finite numbers while replacing invalid values and types", () => {
    const normalized = normalizeSettings({
      das: Infinity,
      arr: 1000,
      dcd: -20,
      softDropSpeed: 0,
      instantSoftDrop: "false",
    });
    expect(normalized).toMatchObject({
      das: 110,
      arr: 100,
      dcd: 0,
      softDropSpeed: 1,
      instantSoftDrop: true,
    });
    expect(
      normalizeSettings({
        das: 23.7,
        arr: NaN,
        dcd: "50",
        softDropSpeed: 201,
        instantSoftDrop: false,
      }),
    ).toMatchObject({
      das: 24,
      arr: 0,
      dcd: 0,
      softDropSpeed: 200,
      instantSoftDrop: false,
    });
  });

  it("preserves a complete valid keymap but rejects partial, duplicate, and unsupported keymaps atomically", () => {
    const settings = rebind(defaultSettings(), "left", "KeyQ");
    expect(normalizeSettings(settings)).toEqual(settings);
    for (const bindings of [
      { left: "KeyQ" },
      { ...settings.bindings, left: settings.bindings.right },
      { ...settings.bindings, left: "F5" },
      { ...settings.bindings, left: null },
    ])
      expect(normalizeSettings({ ...settings, bindings }).bindings).toEqual(
        defaultSettings().bindings,
      );
  });

  it("swaps conflicting bindings without mutation and ignores unsupported keys", () => {
    const before = defaultSettings();
    const swapped = rebind(before, "left", before.bindings.right);
    expect(swapped.bindings.left).toBe("ArrowRight");
    expect(swapped.bindings.right).toBe("ArrowLeft");
    expect(
      new Set(ACTIONS.map((action) => swapped.bindings[action])).size,
    ).toBe(ACTIONS.length);
    expect(before).toEqual(defaultSettings());
    expect(rebind(before, "left", "F5")).toBe(before);
    expect(rebind(before, "flip", "KeyQ").bindings.flip).toBe("KeyQ");
  });

  it("round-trips normalized settings and reports unavailable persistence without throwing", () => {
    const memory = storage();
    const settings = rebind(
      { ...defaultSettings(), das: 125, arr: 20, instantSoftDrop: false },
      "hold",
      "ShiftLeft",
    );
    expect(saveSettings(memory, settings)).toBe(true);
    expect(loadSettings(memory)).toEqual(settings);
    expect(JSON.parse(memory.getItem(STORAGE_KEY)!)).toEqual(settings);
    expect(saveSettings(memory, { ...settings, das: -1 })).toBe(true);
    expect(loadSettings(memory).das).toBe(0);
    const denied = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("quota");
      },
    };
    expect(loadSettings(denied)).toEqual(defaultSettings());
    expect(saveSettings(denied, settings)).toBe(false);
  });
});

it("adds default Backspace undo to saved controls without losing custom bindings", () => {
  const previous = rebind(defaultSettings(), "hold", "KeyQ");
  const legacy: Record<string, string> = { ...previous.bindings };
  delete legacy.undo;
  const upgraded = normalizeSettings({ ...previous, bindings: legacy });
  expect(upgraded.bindings.hold).toBe("KeyQ");
  expect(upgraded.bindings.undo).toBe("Backspace");
  legacy.hold = "Backspace";
  const conflict = normalizeSettings({ ...previous, bindings: legacy });
  expect(conflict.bindings.hold).toBe("Backspace");
  expect(conflict.bindings.undo).toBe("KeyU");
  expect(new Set(Object.values(conflict.bindings)).size).toBe(ACTIONS.length);
  const saved = storage();
  const rebound = rebind(upgraded, "undo", "KeyV");
  saveSettings(saved, rebound);
  expect(loadSettings(saved).bindings.undo).toBe("KeyV");
});

describe("metronome settings", () => {
  it("defaults to off and keeps saved settings without it working", () => {
    expect(defaultSettings().metronome).toEqual({
      enabled: false,
      pps: 1.5,
      volume: 0.5,
      accent: true,
    });
    const legacy = JSON.stringify({
      das: 90,
      bindings: defaultSettings().bindings,
    });
    const loaded = loadSettings(storage(legacy));
    expect(loaded.das).toBe(90);
    expect(loaded.metronome).toEqual(defaultSettings().metronome);
  });

  it("clamps, rounds and rejects invalid metronome values", () => {
    expect(
      normalizeSettings({
        metronome: { enabled: true, pps: 99, volume: 7, accent: false },
      }).metronome,
    ).toEqual({ enabled: true, pps: 5, volume: 1, accent: false });
    expect(
      normalizeSettings({ metronome: { pps: 0.1, volume: -1 } }).metronome,
    ).toMatchObject({ pps: 0.5, volume: 0 });
    expect(
      normalizeSettings({ metronome: { pps: 2.26, volume: 0.333 } }).metronome,
    ).toMatchObject({ pps: 2.3, volume: 0.33 });
    for (const metronome of [
      null,
      "on",
      [],
      { enabled: "yes", pps: NaN, volume: "1" },
    ])
      expect(normalizeSettings({ metronome }).metronome).toEqual(
        defaultSettings().metronome,
      );
  });

  it("round-trips through storage and isolates defaults", () => {
    const store = storage();
    const settings = {
      ...defaultSettings(),
      metronome: { enabled: true, pps: 2, volume: 0.8, accent: false },
    };
    expect(saveSettings(store, settings)).toBe(true);
    expect(loadSettings(store).metronome).toEqual(settings.metronome);
    defaultSettings().metronome.pps = 4;
    expect(defaultSettings().metronome.pps).toBe(1.5);
  });
});

describe("sound settings", () => {
  it("defaults to a quiet volume for settings saved before there were sounds", () => {
    const { sounds, ...legacy } = defaultSettings();
    expect(sounds).toEqual({ muted: false, volume: 40 });
    const loaded = loadSettings(storage(JSON.stringify({ ...legacy, das: 90 })));
    expect(loaded).toEqual({ ...defaultSettings(), das: 90 });
  });

  it("clamps, rounds and rejects invalid values, and round-trips", () => {
    const sounds = (value: unknown) => normalizeSettings({ sounds: value }).sounds;
    expect(sounds({ muted: true, volume: 250 })).toEqual({ muted: true, volume: 100 });
    expect(sounds({ volume: -3 }).volume).toBe(0);
    expect(sounds({ volume: 33.4 }).volume).toBe(33);
    for (const bad of [null, "on", [], { muted: "yes", volume: NaN }])
      expect(sounds(bad)).toEqual(defaultSettings().sounds);
    const store = storage();
    saveSettings(store, { ...defaultSettings(), sounds: { muted: true, volume: 70 } });
    expect(loadSettings(store).sounds).toEqual({ muted: true, volume: 70 });
    defaultSettings().sounds.volume = 99;
    expect(defaultSettings().sounds.volume).toBe(40);
  });
});
