import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_EVENTS, MAX_FRAMES, MAX_ROUNDS, MAX_SIDES, MAX_SIZE, readReplay } from "../src/core/replayFile";
import type { ReplayFile } from "../src/core/replayFile";
import { playable } from "../src/core/replayRules";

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
/** An attack on the left player by the right one. */
const ATTACK = { type: "garbage", gameid: 2, iid: 1, ackiid: 0, amt: 4, size: 1 };
const LIST = Array(1000).fill({});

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

  it("writes the date itself, so that no other text comes along with it", () => {
    const on = (ts: unknown) => file(changed(MATCH, (raw) => (raw.ts = ts))).playedAt;
    // A browser takes this for a date.
    expect(on("2026-12-20 (somebody)")).toMatch(/^2026-12-\d\dT\d\d:\d\d:00\.000Z$/);
    expect([on("yesterday"), on(5), on(undefined)]).toEqual(["", "", ""]);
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
    // One who left may have sent garbage before.
    expect(players[1].games[1].opponents).toEqual([1]);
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
      // Times the engine would never finish with.
      ...[{ arr: 1e-30 }, { arr: -1 }, { arr: 1e30 }, { arr: "0" }, { sdf: 0 }, { das: LIST }, { irs: LIST }, { cancel: 1 }].map(
        (handling) => (g: Record<string, unknown>) => (g.options = { ...(g.options as object), handling })),
      ...[-0.1, 1, 1e30, "0", undefined].map((subframe) => (g: Record<string, unknown>) =>
        (g.events = [{ frame: 0, type: "keydown", data: { key: "moveRight", subframe } }])),
      ...[
        ...[-1, 0.5, 1e30, "4", LIST].map((amt) => ({ amt })), ...[0, 2, "1"].map((size) => ({ size })),
        // The engine would turn a list into text for every piece. Player 7 is not in this round.
        ...[LIST, "1", 0.5, null].flatMap((id) => [{ gameid: id }, { iid: id }, { ackiid: id }]), { gameid: 7 },
      ].flatMap((odd) => ["interaction", "interaction_confirm"].map((type) => (g: Record<string, unknown>) =>
        (g.events = [{ frame: 0, type: "ige", data: { type, data: { ...ATTACK, ...odd } } }]))),
      ...[{ length: 1e12 }, "12", [null], [7], [2, 2], Array(MAX_SIDES + 1).fill(2)].map((targets) => (g: Record<string, unknown>) =>
        (g.events = [{ frame: 0, type: "ige", data: { type: "target", data: { targets } } }])),
      (g) => (g.options = { ...(g.options as object), seed: "1" }),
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

  it("leaves out both sides of a round when the attacks of one cannot be told", () => {
    // Without the id of the other player, attacks that cross on the way look as if they arrive in full.
    const text = changed(MATCH, (raw) => {
      raw.replay.rounds.push(structuredClone(raw.replay.rounds[0]));
      delete raw.replay.rounds[0][0].replay.options;
    });
    expect(file(text).players.map((p) => p.games.map((g) => g.round))).toEqual([[1], [1]]);
  });

  it("copies only what it knows of an event, and of how the keys are set", () => {
    const more = { more: LIST };
    const ige = (type: string, data: object) => ({ type: "ige", data: { type, data: { ...data, ...more }, ...more } });
    const events = [
      { type: "start", data: more }, { type: "keydown", data: { key: "hold", subframe: 0.5, hoisted: true, ...more } },
      { type: "keyup", data: { key: LIST, subframe: 0 } }, ige("interaction", ATTACK), ige("interaction_confirm", ATTACK),
      ige("target", { targets: [2] }), ige("allow_targeting", {}), ige("interaction", { ...ATTACK, type: "other" }),
    ].map((event, frame) => ({ frame, ...event, ...more }));
    const handling = { arr: 1.5, irs: "off", ...more };
    const text = changed(MATCH, ({ replay: { rounds: [[{ replay }]] } }) => Object.assign(replay, { events, options: { ...replay.options, handling } }));
    const [game] = file(text).players[0].games;
    expect(game.events).toEqual([
      { type: "other" }, { type: "keydown", data: { key: "hold", subframe: 0.5, hoisted: true } },
      { type: "keyup", data: { key: "other", subframe: 0, hoisted: false } },
      { type: "ige", data: { type: "interaction", data: ATTACK } }, { type: "ige", data: { type: "interaction_confirm", data: ATTACK } },
      { type: "ige", data: { type: "target", data: { targets: [2] } } }, { type: "other" }, { type: "other" },
    ].map((event, frame) => ({ frame, ...event })));
    const usual = { das: 6, dcd: 0, sdf: 41, safelock: false, cancel: false, may20g: true, ihs: "tap" };
    expect(game.handling).toEqual({ ...usual, arr: 1.5, irs: "off" });
  });

  it("refuses a file that would take too long or too much memory", () => {
    const repeat = (n: number, rounds: (raw: { active: boolean; replay: object }[][]) => unknown[]) =>
      changed(MATCH, (raw) => {
        const [round] = raw.replay.rounds;
        const side = { ...round[0], replay: { ...round[0].replay, events: [{ frame: n, type: "end" }] } };
        raw.replay.rounds = rounds([[side, { ...side, id: "p2" }]]);
      });
    const long = /longer than any real/;
    const times = <T,>(n: number, value: T) => Array.from({ length: n }, () => value);
    expect(error(repeat(9, ([round]) => times(MAX_ROUNDS, round)))).toBeNull();
    expect(error(repeat(9, ([round]) => times(MAX_ROUNDS + 1, round)))).toMatch(long);
    expect(error(repeat(9, ([[side]]) => [times(MAX_SIDES, side)]))).toBeNull();
    expect(error(repeat(9, ([[side]]) => [times(MAX_SIDES + 1, side)]))).toMatch(long);
    // Every round is short enough, but not all of them together.
    expect(error(repeat(MAX_FRAMES / 2, ([round]) => times(2, round)))).toBeNull();
    expect(error(repeat(MAX_FRAMES / 2, ([round]) => times(3, round)))).toMatch(long);
    expect(error(" ".repeat(MAX_SIZE + 1))).toMatch(long);
    const events = (n: number) => changed(MATCH, (raw) => (raw.replay.rounds[0][0].replay.events = times(n, { frame: 0, type: "x" })));
    expect(error(events(MAX_EVENTS))).toBeNull();
    expect(error(events(MAX_EVENTS + 1))).toMatch(long);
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
  const options = (text: string, more: Record<string, unknown>, playedAt = "") => {
    const { mode, players } = file(text);
    const [game] = players[0].games;
    return playable({ ...game, options: { ...game.options, ...more } }, { mode, playedAt });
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
      { kickset: "SRS" }, { display_hold: false }, { infinite_hold: true }, { nextcount: 3 }, { allow180: false },
      { garbagecap: 4 }, { garbagecapmax: 1 }, { garbagecapincrease: 1 }, { garbageabsolutecap: 4 },
      { g: 20 }, { locktime: 5 }, { lockresets: 0 }, { gravitymay20g: false }, { allow_harddrop: false },
      { garbagespeed: 60 }, { garbagemultiplier: 2 },
      // Whatever else a file names, known or not, unless it is known to change nothing.
      { display_next: false }, { invisible: true }, { stock: 3 }, { are: 18 }, { nolockout: false },
      { garbageattackcap: 12 }, { garbageentry: "delayed" }, { room_handling: true }, { something_new: 1 },
    ];
    for (const rule of other) {
      expect(options(MATCH, rule), JSON.stringify(rule)).toMatch(/other rules/);
      expect(options(SOLO, rule), JSON.stringify(rule)).toMatch(/other rules/);
    }
    // These only matter where attack does.
    const attack = [
      { b2bcharging: false }, { spinbonuses: "T-spins" }, { combotable: "none" }, { allclear_garbage: 10 },
      { garbageholesize: 2 }, { openerphase: 0 }, { b2bcharge_base: 0 }, { allclear_b2b: 0 },
      { allclears: false }, { passthrough: "full" }, { clutch: false }, { gincrease: 1 },
      { garbageincrease: 0.1 }, { garbagemargin: 0 }, { messiness_change: 0 }, { hasgarbage: false }, { objective_type: "lines" },
      { garbagespecialbonus: false }, { roundmode: "rng" }, { garbageblocking: "none" },
    ];
    for (const rule of attack) expect(options(MATCH, rule), JSON.stringify(rule)).toMatch(/other rules/);
    expect(options(SOLO, { b2bcharging: false })).toBeNull();
    expect(options(SOLO, { gincrease: 0.0035 })).toMatch(/other rules/);
  });

  it("turns down a match that does not say what the league always says", () => {
    // TETR.IO leaves a rule out when it has its usual value, which is another one here.
    const said = [
      "b2bcharging", "b2bcharge_base", "allclear_garbage", "allclear_b2b", "openerphase", "garbagespecialbonus",
      "gincrease", "gmargin", "garbageincrease", "garbagemargin", "spinbonuses", "allow180", "hasgarbage", "nolockout",
    ];
    for (const rule of said) expect(options(MATCH, { [rule]: undefined }), rule).toMatch(/other rules/);
  });

  it("turns down a match from before garbage worked as it does now", () => {
    expect(options(MATCH, {}, "2025-05-06T18:59:59.000Z")).toMatch(/older rules/);
    expect(options(MATCH, {}, "2025-05-06T19:00:00.000Z")).toBeNull();
    // Nobody attacks in a solo run.
    expect(options(SOLO, {}, "2025-01-01T00:00:00.000Z")).toBeNull();
  });

  it("takes a solo run only when it ends at a number of lines", () => {
    expect(options(SOLO, { objective_count: 100 })).toBeNull();
    for (const rule of [{ objective_type: undefined }, { objective_type: "time" }, { objective_count: undefined }, { objective_count: 0 }, { objective_count: 1.5 }])
      expect(options(SOLO, rule), JSON.stringify(rule)).toMatch(/number of lines/);
  });
});
