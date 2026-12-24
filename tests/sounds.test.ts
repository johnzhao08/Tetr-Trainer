import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../src/core/settings";
import type { Cue } from "../src/core/soundCues";
import { SoundSection } from "../src/ui/SoundSection";
import { Sounds, tonesFor } from "../src/ui/sounds";

type Voice = { start: number; stop: number; peak: number };
function fakeContext(state = "running") {
  const voices: Voice[] = [];
  const levels: number[] = [];
  const connect = (n: unknown) => n;
  const source = () => {
    const voice: Voice = { start: 0, stop: 0, peak: 0 };
    voices.push(voice);
    const pitch = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
    return {
      frequency: pitch,
      playbackRate: pitch,
      connect,
      start: (t: number) => (voice.start = t),
      stop: (t: number) => (voice.stop = t),
    };
  };
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    state,
    resume: vi.fn(async () => {}),
    createOscillator: source,
    createBufferSource: source,
    createBuffer: (_: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createGain: () => ({
      connect,
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: (v: number) => {
          const voice = voices[voices.length - 1];
          voice.peak = Math.max(voice.peak, v);
        },
        setTargetAtTime: (v: number) => levels.push(v),
      },
    }),
  };
  return { ctx, voices, levels };
}
const on = { muted: false, volume: 50 };
const lock: Cue[] = [{ kind: "lock" }];
const loud: Cue[] = [
  { kind: "lock" }, { kind: "quad" }, { kind: "allClear" }, { kind: "combo", count: 9 },
  { kind: "b2bKept" }, { kind: "garbage" }, { kind: "topOut" },
];

describe("sounds", () => {
  it("creates one context, and only on a key press", () => {
    const { ctx, voices } = fakeContext();
    const make = vi.fn(() => ctx as never);
    const sounds = new Sounds(make);
    sounds.play(lock, on);
    expect(make).not.toHaveBeenCalled();
    sounds.unlock(on);
    sounds.unlock(on);
    sounds.play(lock, on);
    expect(make).toHaveBeenCalledTimes(1);
    expect(voices.length).toBeGreaterThan(0);
  });

  it("does nothing when muted, at volume 0 or without audio", () => {
    const { ctx, voices } = fakeContext();
    const make = vi.fn(() => ctx as never);
    const sounds = new Sounds(make);
    for (const quiet of [{ muted: true, volume: 50 }, { muted: false, volume: 0 }]) {
      sounds.unlock(quiet);
      sounds.play(lock, quiet);
      sounds.sample(quiet);
    }
    expect(make).not.toHaveBeenCalled();
    expect(voices).toEqual([]);
    const fail = vi.fn(() => {
      throw new Error("no audio");
    });
    const broken = new Sounds(fail);
    broken.unlock(on);
    broken.unlock(on);
    broken.play(lock, on);
    expect(fail).toHaveBeenCalledTimes(1);
  });

  it("drops cues while the browser blocks audio and asks again on the next key", () => {
    const { ctx, voices } = fakeContext("suspended");
    const sounds = new Sounds(() => ctx as never);
    sounds.unlock(on);
    sounds.play(lock, on);
    const first = voices.length;
    sounds.play(lock, on);
    expect(voices.length).toBe(first);
    sounds.unlock(on);
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });

  it("never lets overlapping sounds add up past full scale", () => {
    const { ctx, voices } = fakeContext();
    const sounds = new Sounds(() => ctx as never);
    sounds.unlock(on);
    for (let i = 0; i < 30; i++) {
      sounds.play(loud, on);
      ctx.currentTime += 0.02;
    }
    for (const { start } of voices) {
      const sum = voices
        .filter((v) => v.start <= start && v.stop > start)
        .reduce((total, v) => total + v.peak, 0);
      expect(sum).toBeLessThanOrEqual(1);
    }
    ctx.currentTime += 5;
    const before = voices.length;
    sounds.play(lock, on);
    expect(voices.length).toBeGreaterThan(before);
  });

  it("plays one short sample while the slider moves, at the newest volume", () => {
    const { ctx, voices, levels } = fakeContext();
    const sounds = new Sounds(() => ctx as never);
    sounds.sample({ muted: false, volume: 20 });
    const once = voices.length;
    expect(once).toBeGreaterThan(0);
    sounds.sample({ muted: false, volume: 100 });
    expect(voices.length).toBe(once);
    expect(levels.at(-1)).toBe(1);
    ctx.currentTime += 0.2;
    sounds.sample({ muted: false, volume: 60 });
    expect(voices.length).toBe(2 * once);
  });

  it("raises the pitch with the combo", () => {
    const pitch = (count: number) => tonesFor({ kind: "combo", count })[0].from;
    expect(pitch(2)).toBeGreaterThan(pitch(1));
    expect(pitch(8)).toBeGreaterThan(pitch(2));
    expect(pitch(99)).toBeLessThan(4000);
  });
});

describe("sound settings", () => {
  const html = (sounds: typeof on) =>
    renderToString(createElement(SoundSection, { sounds, onChange: () => {} }));

  it("offers a volume from 0 to 100 and a mute", () => {
    expect(html(on)).toMatch(/type="range" min="0" max="100"[^>]*value="50"/);
    expect(html(on)).toContain('id="sound-muted"');
    expect(html({ muted: true, volume: 50 })).toMatch(/type="range"[^>]*disabled/);
    expect(defaultSettings().sounds.volume).toBeLessThanOrEqual(50);
  });
});
