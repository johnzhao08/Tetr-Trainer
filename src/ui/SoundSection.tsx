import { SOUND_LIMITS } from "../core/settings";
import type { Sounds } from "../core/settings";

type Props = { sounds: Sounds; onChange: (sounds: Sounds) => void };

/** The volume and mute rows of the settings dialog. */
export function SoundSection({ sounds, onChange }: Props) {
  return (
    <section aria-labelledby="sound-title">
      <h3 id="sound-title">Sound</h3>
      <div className="setting-row">
        <label htmlFor="sound-volume">
          <strong>Volume</strong>
        </label>
        <div className="number-control">
          <input
            id="sound-volume"
            type="range"
            min={SOUND_LIMITS.volume[0]}
            max={SOUND_LIMITS.volume[1]}
            value={sounds.volume}
            disabled={sounds.muted}
            onChange={(e) => onChange({ ...sounds, volume: Number(e.currentTarget.value) })}
          />
          <output htmlFor="sound-volume">{sounds.volume}</output>
        </div>
      </div>
      <label className="checkbox-row" htmlFor="sound-muted">
        <input
          id="sound-muted"
          type="checkbox"
          checked={sounds.muted}
          onChange={(e) => onChange({ ...sounds, muted: e.currentTarget.checked })}
        />
        <strong>Mute game sounds</strong>
      </label>
    </section>
  );
}
