import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_FRAMES, playable, readReplay } from "../src/core/replayFile";
import type { ReplayFile } from "../src/core/replayFile";

const load = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");
/** One round of a real S rank match, December 2026, without names or ids. */
const MATCH = load("league-round.ttrm.json");
/** A real 40 line run by a top player, December 2026, without name or id. */
const SOLO = load("forty-lines.ttr.json");

const file = (text: string): ReplayFile => {
  const read = readReplay(text);
  if ("error" in read) throw new Error(read.error);
  return read;
};
const error = (text: string) => {
  const read = readReplay(text);
  return "error" in read ? read.error : null;
};
/** The match with one thing changed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const changed = (text: string, change: (raw: any) => void) => {
  const raw = JSON.parse(text);
  change(raw);
  return JSON.stringify(raw);
};

describe("reading a replay file", () => {
  it("lists the players of a match with their rounds", () => {
    const { mode, playedAt, players } = file(MATCH);
    expect(mode).toBe("league");
    expect(playedAt).toBe("2026-12-01T00:00:00.000Z");
    expect(players.map((p) => p.name)).toEqual(["left", "right"]);
    for (const { games } of players) {
      expect(games).toHaveLength(1);
      expect(games[0]).toMatchObject({ round: 0, stats: { lines: expect.any(Number) } });
      expect(games[0].events.length).toBeGreaterThan(100);
    }
    const [left, right] = players.map((p) => p.games[0]);
    expect([left.won, right.won].sort()).toEqual([false, true]);
    expect([left.opponents, right.opponents]).toEqual([[2], [1]]);
  });

  it("reads a solo run as one player with one game", () => {
    const { mode, players } = file(SOLO);
    expect(mode).toBe("40l");
    expect(players).toHaveLength(1);
    expect(players[0]).toMatchObject({ name: "runner", games: [{ round: 0, won: null, opponents: [] }] });
  });

  it("leaves out rounds a player sat out, and players without a round", () => {
    const text = changed(MATCH, (raw) => {
      raw.replay.rounds.push(structuredClone(raw.replay.rounds[0]));
      raw.replay.rounds[1][0].active = false;
      raw.users.push({ id: "p3", username: "watcher" });
    });
    const { players } = file(text);
    expect(players.map((p) => p.games.map((g) => g.round))).toEqual([[0], [0, 1]]);
    expect(players[1].games[1].opponents).toEqual([]);
  });

  it("says what is wrong with a file it cannot use", () => {
    expect(error("not json")).toMatch(/not a TETR\.IO replay/);
    for (const text of ["null", "[]", "3", '"x"', "{}", '{"replay":{}}', '{"replay":{"rounds":[]}}'])
      expect(error(text), text).toMatch(/not a TETR\.IO replay|no rounds/);
    // The format before July 2024.
    expect(error('{"data":[{"board":[],"replays":[]}],"endcontext":[]}')).toMatch(/old/);
  });

  it("drops a round whose contents are damaged and keeps the others", () => {
    const damage: ((game: Record<string, unknown>) => void)[] = [
      (g) => delete g.events,
      (g) => (g.events = []),
      (g) => (g.events = [{ frame: 0 }]),
      (g) => (g.events = [{ frame: -1, type: "start" }]),
      (g) => (g.events = [{ frame: 0.5, type: "start" }]),
      (g) => (g.events = [{ frame: MAX_FRAMES + 1, type: "end" }]),
      (g) => (g.events = [{ frame: 9, type: "start" }, { frame: 3, type: "end" }]),
      (g) => (g.events = [null]),
      (g) => (g.options = { seed: "1" }),
      (g) => delete g.options,
    ];
    for (const [i, harm] of damage.entries()) {
      const text = changed(MATCH, (raw) => {
        raw.replay.rounds.push(structuredClone(raw.replay.rounds[0]));
        harm(raw.replay.rounds[0][0].replay);
      });
      const { players } = file(text);
      expect(players[0].games.map((g) => g.round), `damage ${i}`).toEqual([1]);
      expect(players[1].games.map((g) => g.round), `damage ${i}`).toEqual([0, 1]);
      expect(error(changed(SOLO, (raw) => harm(raw.replay))), `damage ${i}`).toMatch(/no rounds|not a TETR/);
    }
  });

  it("survives any missing or odd value at the top", () => {
    for (const odd of [undefined, null, 5, "x", [], {}, [null], [{}]]) {
      for (const key of ["users", "ts", "gamemode", "replay"])
        expect(() => readReplay(changed(MATCH, (raw) => (raw[key] = odd)))).not.toThrow();
      expect(() => readReplay(changed(MATCH, (raw) => (raw.replay.rounds = odd)))).not.toThrow();
      expect(() => readReplay(changed(MATCH, (raw) => (raw.replay.rounds[0] = odd)))).not.toThrow();
    }
    // Without the list of users the rounds still name their players.
    expect(file(changed(MATCH, (raw) => delete raw.users)).players).toHaveLength(2);
  });
});

describe("which games the coach can judge", () => {
  const options = (text: string, more: Record<string, unknown>) => {
    const { mode, players } = file(text);
    const [game] = players[0].games;
    return playable({ ...game, options: { ...game.options, ...more } }, mode);
  };

  it("takes TETRA LEAGUE and 40 lines", () => {
    expect(options(MATCH, {})).toBeNull();
    expect(options(SOLO, {})).toBeNull();
  });

  it("turns down modes that cannot be replayed", () => {
    expect(options(SOLO, { levels: true })).toMatch(/Blitz/);
    expect(options(SOLO, { zenith: true })).toMatch(/Quick Play/);
    expect(options(MATCH, { bagtype: "zenith" })).toMatch(/Quick Play/);
  });

  it("turns down other rules, which the coach does not know", () => {
    const other = [
      { bagtype: "14-bag" }, { boardwidth: 6 }, { boardheight: 24 }, { usebombs: true },
      { kickset: "SRS" }, { display_hold: false }, { infinite_hold: true },
    ];
    for (const rule of other) {
      expect(options(MATCH, rule), JSON.stringify(rule)).toMatch(/other rules/);
      expect(options(SOLO, rule), JSON.stringify(rule)).toMatch(/other rules/);
    }
    // These only matter where attack does.
    const attack = [
      { b2bcharging: false }, { spinbonuses: "T-spins" }, { combotable: "none" }, { allclear_garbage: 10 },
      { garbageholesize: 2 },
    ];
    for (const rule of attack)
      expect(options(MATCH, rule), JSON.stringify(rule)).toMatch(/other rules/);
    expect(options(SOLO, { b2bcharging: false })).toBeNull();
  });
});
