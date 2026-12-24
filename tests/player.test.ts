import { describe, expect, it } from "vitest";
import { emptyData, exportBackup, importBackup, restoreBoth } from "../src/core/backup";
import { emptyPuzzleStore } from "../src/core/harvest";
import { chosenRank, loadPlayer, PLAYER_KEY, savePlayer } from "../src/core/player";
import type { Player } from "../src/core/player";
import { emptyProgress, recordSession } from "../src/core/progress";
import { emptyTraining } from "../src/core/training";

const memory = (failKey = "") => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (k === failKey) throw new Error("quota"); m.set(k, v); },
    removeItem: (k: string) => void m.delete(k),
  };
};
const stored = (raw: string) => loadPlayer({ getItem: () => raw });
const none: Player = { version: 1, rank: null };
const picked: Player = { version: 1, rank: "SS" };
const data = { progress: emptyProgress(), training: emptyTraining(), puzzles: emptyPuzzleStore() };

describe("player store", () => {
  it("saves and loads the picked rank", () => {
    const s = memory();
    expect(PLAYER_KEY).toBe("tetr-trainer.player.v1");
    expect(savePlayer(s, picked)).toBe(true);
    expect(loadPlayer(s)).toEqual(picked);
  });
  it("starts with no rank when missing, corrupt, wrong or unknown", () => {
    expect(loadPlayer(memory())).toEqual(none);
    for (const raw of ["{", "null", "7", '{"version":2,"rank":"S"}', '{"version":1,"rank":"Z"}'])
      expect(stored(raw), raw).toEqual(none);
    expect(loadPlayer({ getItem: () => { throw new Error("blocked"); } })).toEqual(none);
    expect(savePlayer(memory(PLAYER_KEY), picked)).toBe(false);
  });
  it("uses the picked rank, else the rank the runs look like", () => {
    const progress = recordSession(emptyProgress(), {
      id: "a", drillId: "flat-stack", endedAt: 1, durationMs: 1, completed: true,
      metrics: { pps: 1.6, app: 0.49 },
    });
    expect(chosenRank(picked, progress)).toBe("SS");
    expect(chosenRank(none, progress)).toBe("S");
    expect(chosenRank(none, emptyProgress())).toBe("B");
  });
});

describe("player in backups", () => {
  const backup = () => exportBackup(data.progress, data.training, data.puzzles, picked);
  it("round-trips the rank", () => {
    const back = importBackup(backup())!;
    expect(back.player).toEqual(picked);
    const s = memory();
    expect(restoreBoth(s, { ...data, player: back.player! })).toBe(true);
    expect(loadPlayer(s)).toEqual(picked);
  });
  it("still imports a backup without a player, and keeps the current one", () => {
    const old = JSON.parse(backup());
    delete old.player;
    const back = importBackup(JSON.stringify(old))!;
    expect(back.player).toBeNull();
    const s = memory();
    savePlayer(s, picked);
    expect(restoreBoth(s, data)).toBe(true);
    expect(loadPlayer(s)).toEqual(picked);
    expect(importBackup(JSON.stringify({ ...old, player: { version: 9 } }))!.player).toBeNull();
  });
  it("forgets the picked rank on a reset, along with everything else", () => {
    const s = memory();
    savePlayer(s, picked);
    expect(restoreBoth(s, emptyData())).toBe(true);
    expect(loadPlayer(s)).toEqual(none);
    expect(emptyData()).toEqual({ ...data, player: none, coach: { version: 1, entries: [] }, moments: [] });
  });
  it("rolls everything back when the player write fails", () => {
    const s = memory(PLAYER_KEY);
    expect(restoreBoth(s, { ...data, player: picked })).toBe(false);
    expect([...s.m]).toEqual([]);
  });
});
