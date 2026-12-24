import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Cue } from "../src/core/soundCues";
import { SoundSection } from "../src/ui/SoundSection";
import { Sounds, tonesFor } from "../src/ui/sounds";

function fakeContext(state = "running") {
  const voices: { start: number; stop: number; peak: number }[] = [];
  const levels: number[] = [];
  const connect = (n: unknown) => n;
  const source = () => {
    const voice = { start: 0, stop: 0, peak: 0 };
    voices.push(voice);
    const pitch = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
    const start = (t: number) => (voice.start = t);
    const stop = (t: number) => (voice.stop = t);
    return { frequency: pitch, playbackRate: pitch, connect, start, stop };
  };
  const gain = {
    value: 1,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: (v: number) => {
      const voice = voices[voices.length - 1];
      voice.peak = Math.max(voice.peak, v);
    },
    setTargetAtTime: (v: number) => levels.push(v),
  };
  const ctx = {
    currentTime: 0, sampleRate: 8000, destination: {}, state,
    resume: vi.fn(async () => {}),
    createOscillator: source,
    createBufferSource: source,
    createBuffer: (_: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createGain: () => ({ connect, gain }),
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
    const make = vi.fn(() => fakeContext().ctx as never);
    const sounds = new Sounds(make);
    for (const quiet of [{ muted: true, volume: 50 }, { muted: false, volume: 0 }]) {
      sounds.unlock(quiet);
      sounds.play(lock, quiet);
      sounds.sample(quiet);
    }
    expect(make).not.toHaveBeenCalled();
    const broken = new Sounds(() => {
      throw new Error("no audio");
    });
    broken.unlock(on);
    broken.play(lock, on);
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

  it("goes silent, and never throws into the game, when audio breaks while playing", () => {
    const { ctx } = fakeContext();
    const start = vi.fn(() => {
      throw new Error("audio is gone");
    });
    const sounds = new Sounds(() => ({ ...ctx, createOscillator: start }) as never);
    sounds.unlock(on);
    sounds.play(lock, on);
    sounds.play(lock, on);
    sounds.sample(on);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("starts over with the next key when the browser refuses to start audio", async () => {
    const [refused, next] = [fakeContext("suspended"), fakeContext()];
    refused.ctx.resume.mockRejectedValueOnce(new Error("not now"));
    refused.ctx.currentTime = 100;
    const close = vi.fn(async () => {});
    const make = vi.fn(() => ({ ...(make.mock.calls.length > 1 ? next : refused).ctx, close }) as never);
    const sounds = new Sounds(make);
    sounds.sample(on);
    sounds.play(loud, on); // Would sound late, together with the next one.
    await new Promise((done) => setTimeout(done));
    expect(close).toHaveBeenCalledTimes(1);
    // Nothing of the old one is left: not its volume, its voices or its clock.
    sounds.sample(on);
    expect(make).toHaveBeenCalledTimes(2);
    expect(next.levels).toEqual(refused.levels);
    const alone = fakeContext();
    new Sounds(() => alone.ctx as never).sample(on);
    expect(next.voices).toEqual(alone.voices);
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

  it.each<Cue[][]>([
    [[{ kind: "spinClear" }, { kind: "combo", count: 2 }, { kind: "b2bKept" }]],
    [[{ kind: "quad" }, { kind: "combo", count: 2 }, { kind: "b2bKept" }]],
    [[{ kind: "clear", lines: 3 }, { kind: "combo", count: 2 }, { kind: "b2bBroken" }]],
    [[{ kind: "quad" }, { kind: "allClear" }, { kind: "combo", count: 2 }]],
  ])("lets every part of a clear be heard (%#)", (cues) => {
    const { ctx, voices } = fakeContext();
    const sounds = new Sounds(() => ctx as never);
    sounds.unlock(on);
    sounds.play([{ kind: "spin" }], on);
    ctx.currentTime = 0.06;
    voices.length = 0;
    sounds.play([...lock, ...cues], on);
    expect(voices.map((v) => v.peak)).toEqual([...lock, ...cues].flatMap(tonesFor).map((tone) => tone.peak));
  });

  it("plays no more of a tune once the game starts over", () => {
    const { ctx, voices } = fakeContext();
    const sounds = new Sounds(() => ctx as never);
    sounds.stop(); // Nothing to stop yet.
    sounds.unlock(on);
    sounds.play([{ kind: "topOut" }], on);
    ctx.currentTime = 0.15;
    sounds.stop();
    const heard = voices.filter((v) => v.stop > v.start);
    expect(voices).toHaveLength(4);
    expect(heard).toHaveLength(2);
    // The rest no longer takes room from what comes next.
    voices.length = 0;
    sounds.play(lock, on);
    expect(voices.map((v) => v.peak)).toEqual(lock.flatMap(tonesFor).map((tone) => tone.peak));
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
  });
});

it("offers a volume from 0 to 100 and a mute in the settings", () => {
  const html = renderToString(createElement(SoundSection, { sounds: on, onChange: () => {} }));
  expect(html).toMatch(/type="range" min="0" max="100"[^>]*value="50"/);
  expect(html).toContain('id="sound-muted"');
});
