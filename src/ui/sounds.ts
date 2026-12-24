import type { Sounds as SoundSettings } from "../core/settings";
import type { Cue } from "../core/soundCues";

/** One enveloped note. `from` and `to` are Hz, or playback rates for noise. */
export type Tone = {
  wave: "sine" | "triangle" | "square" | "noise";
  from: number;
  to?: number;
  /** Seconds after the cue. */
  at?: number;
  length: number;
  peak: number;
};

const semitones = (hz: number, n: number) => hz * 2 ** (n / 12);
/** Notes one after the other, as semitones above `hz`. */
const run = (hz: number, steps: number[], gap: number, { at = 0, ...rest }: Omit<Tone, "from">): Tone[] =>
  steps.map((n, i) => ({ ...rest, from: semitones(hz, n), at: at + i * gap }));
/** When the thump of the lock is over, so that there is room for more. */
const AFTER_LOCK = 0.1;

const TONES: Record<Exclude<Cue["kind"], "clear" | "combo">, Tone[]> = {
  move: [{ wave: "triangle", from: 330, length: 0.03, peak: 0.1 }],
  rotate: [{ wave: "triangle", from: 440, to: 520, length: 0.045, peak: 0.12 }],
  spin: [{ wave: "triangle", from: 520, to: 1040, length: 0.12, peak: 0.2 }],
  hold: [{ wave: "sine", from: 620, to: 410, length: 0.08, peak: 0.16 }],
  lock: [
    { wave: "sine", from: 150, to: 60, length: 0.09, peak: 0.24 },
    { wave: "noise", from: 1, length: 0.04, peak: 0.1 },
  ],
  quad: run(392, [0, 7, 12, 16], 0.05, { wave: "triangle", length: 0.2, peak: 0.15 }),
  spinClear: run(494, [0, 5, 12], 0.045, { wave: "triangle", length: 0.18, peak: 0.18 }),
  allClear: run(523, [0, 4, 7, 12, 16, 19], 0.07, { wave: "sine", at: 2 * AFTER_LOCK, length: 0.3, peak: 0.12 }),
  b2bKept: [{ wave: "sine", from: 1175, at: AFTER_LOCK, length: 0.14, peak: 0.08 }],
  b2bBroken: [{ wave: "square", from: 294, to: 147, at: AFTER_LOCK, length: 0.2, peak: 0.07 }],
  garbage: [{ wave: "noise", from: 0.35, to: 0.2, length: 0.18, peak: 0.24 }],
  topOut: run(330, [0, -4, -9, -16], 0.13, { wave: "triangle", length: 0.28, peak: 0.18 }),
};

export function tonesFor(cue: Cue): Tone[] {
  if (cue.kind === "clear")
    return run(440, [0, 4, 7].slice(0, cue.lines), 0.04, { wave: "triangle", length: 0.14, peak: 0.17 });
  if (cue.kind === "combo") {
    // It stops rising before it turns shrill.
    const from = semitones(587, Math.min(cue.count, 18));
    return [{ wave: "sine", from, at: AFTER_LOCK, length: 0.12, peak: 0.12 }];
  }
  return TONES[cue.kind];
}

/** Peaks sounding together stay below this, so their sum cannot clip. */
const HEADROOM = 0.9;
const SILENCE = 0.0001;
const SAMPLE_GAP_S = 0.1;

/** Soft noise, made once: filling it while playing would cost frame time. */
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate / 4), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let low = 0;
  for (let i = 0; i < data.length; i++) {
    low += 0.25 * (Math.random() * 2 - 1 - low);
    data[i] = Math.max(-1, Math.min(1, low * 2.5));
  }
  return buffer;
}

/** Plays cues from oscillators and noise. No audio files. */
export class Sounds {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private failed = false;
  // A new context is briefly suspended; its first cues may still wait for it.
  private fresh = false;
  private level = 0;
  private sampledAt = -Infinity;
  private live: { start: number; end: number; peak: number; node: AudioScheduledSourceNode }[] = [];

  constructor(private readonly makeContext = () => new AudioContext()) {}

  /** Call from a key press or a click: browsers block audio started elsewhere. */
  unlock(settings: SoundSettings) {
    if (settings.muted || settings.volume <= 0) return;
    this.safely(() => {
      if (!this.ctx) this.open(this.makeContext());
      const ctx = this.ctx!;
      if (ctx.state !== "running") ctx.resume().catch(() => this.giveUp(ctx));
    });
  }

  play(cues: readonly Cue[], settings: SoundSettings) {
    if (cues.length) this.safely(() => this.sound(cues, settings));
  }

  /** Drops the notes still to come, such as the rest of a tune, when the game starts over. */
  stop() {
    this.safely(() => {
      const now = this.ctx?.currentTime ?? 0;
      for (const { start, node } of this.live) if (start > now) node.stop(now);
      this.live = this.live.filter(({ start }) => start <= now);
    });
  }

  /** A game must go on without audio, so a failure only makes it silent. */
  private safely(act: () => void) {
    if (this.failed) return;
    try {
      act();
    } catch {
      this.failed = true;
      this.ctx = null;
    }
  }

  /** Drops what was waiting to sound; the next key tries again. */
  private giveUp(ctx: AudioContext) {
    if (this.ctx === ctx) this.ctx = null;
    ctx.close().catch(() => {});
  }

  private sound(cues: readonly Cue[], settings: SoundSettings) {
    if (!this.ctx) return;
    this.setVolume(settings);
    const ready = this.ctx.state === "running" || this.fresh;
    this.fresh = false;
    // Cues kept for later would all sound at once when audio starts.
    if (!ready || this.level === 0) return;
    const now = this.ctx.currentTime;
    this.live = this.live.filter((v) => v.end > now);
    for (const cue of cues) for (const tone of tonesFor(cue)) this.start(this.ctx, tone, now);
  }

  /** A short sound at the chosen volume; one still ringing follows the slider. */
  sample(settings: SoundSettings) {
    this.unlock(settings);
    this.safely(() => {
      if (!this.ctx) return;
      this.setVolume(settings);
      if (this.ctx.currentTime < this.sampledAt + SAMPLE_GAP_S) return;
      this.sampledAt = this.ctx.currentTime;
      this.sound([{ kind: "clear", lines: 2 }], settings);
    });
  }

  private open(ctx: AudioContext) {
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    this.noise = noiseBuffer(ctx);
    this.ctx = ctx;
    this.fresh = true;
    // Another context starts silent, with its own clock.
    this.level = 0;
    this.live = [];
    this.sampledAt = -Infinity;
  }

  private setVolume({ muted, volume }: SoundSettings) {
    // Loudness is heard on a curve, so half the slider is less than half the gain.
    const level = muted ? 0 : (volume / 100) ** 1.5;
    if (level === this.level) return;
    this.level = level;
    this.master.gain.setTargetAtTime(level, this.ctx!.currentTime, 0.005);
  }

  private start(ctx: AudioContext, tone: Tone, now: number) {
    const start = now + (tone.at ?? 0);
    const end = start + tone.length;
    const taken = this.live
      .filter((v) => v.start < end && v.end > start)
      .reduce((sum, v) => sum + v.peak, 0);
    const peak = Math.min(tone.peak, HEADROOM - taken);
    if (peak < 0.01) return;
    const { node, pitch } = this.source(ctx, tone.wave);
    this.live.push({ start, end, peak, node });
    pitch.setValueAtTime(tone.from, start);
    if (tone.to) pitch.exponentialRampToValueAtTime(tone.to, end);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(SILENCE, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(SILENCE, end);
    node.connect(gain).connect(this.master);
    node.start(start);
    node.stop(end);
  }

  private source(ctx: AudioContext, wave: Tone["wave"]) {
    if (wave === "noise") {
      const node = ctx.createBufferSource();
      node.buffer = this.noise;
      node.loop = true;
      return { node, pitch: node.playbackRate };
    }
    const node = ctx.createOscillator();
    node.type = wave;
    return { node, pitch: node.frequency };
  }
}

/** Shared by every screen, so the page opens one audio context. */
export const sounds = new Sounds();
