import { SOUND_LIMITS } from "../core/settings";
import type { Sounds } from "../core/settings";

/** The volume and mute rows of the settings dialog. */
export function SoundSection({
  sounds,
  onChange,
}: {
  sounds: Sounds;
  onChange: (sounds: Sounds) => void;
}) {
  const [min, max] = SOUND_LIMITS.volume;
  return (
    <section aria-labelledby="sound-title">
      <h3 id="sound-title">Sound</h3>
      <div className="setting-row">
        <label htmlFor="sound-volume">
          <strong>Volume</strong>
          <span>Moves, locks, clears and garbage.</span>
        </label>
        <div className="number-control">
          <input
            id="sound-volume"
            type="range"
            min={min}
            max={max}
            step={1}
            value={sounds.volume}
            disabled={sounds.muted}
            onChange={(event) =>
              onChange({ ...sounds, volume: Number(event.currentTarget.value) })
            }
          />
          <output htmlFor="sound-volume">{sounds.volume}</output>
        </div>
      </div>
      <label className="checkbox-row" htmlFor="sound-muted">
        <input
          id="sound-muted"
          type="checkbox"
          checked={sounds.muted}
          onChange={(event) => onChange({ ...sounds, muted: event.currentTarget.checked })}
        />
        <span>
          <strong>Mute game sounds</strong>
          <span>The metronome has its own switch.</span>
        </span>
      </label>
    </section>
  );
}
