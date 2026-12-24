// Reads a player's own TETR.IO replay: a match (.ttrm) or a solo run (.ttr).
// Everything stays in the browser, and nothing in the file is trusted.

/** Attack `iid` of `gameid`; `ackiid` is the last attack of this player that the sender knew of. */
type Attack = { type: "garbage"; gameid: number; iid: number; ackiid: number; amt: number; size: 1 };
export type ReplayEvent = { frame: number } & (
  | { type: "keydown" | "keyup"; data: { key: string; subframe: number; hoisted: boolean } }
  | { type: "ige"; data: { type: "interaction" | "interaction_confirm"; data: Attack } }
  | { type: "ige"; data: { type: "target"; data: { targets: number[] } } }
  | { type: "other"; data?: undefined }
);
/** One player's side of one round, or a whole solo run. */
export type ReplayGame = {
  /** Place of the round in the match, from 0. */
  round: number;
  /** Null for a solo run. */
  won: boolean | null;
  options: Record<string, unknown> & { seed: number };
  /** Game ids of the others in the round, also of those who left. */
  opponents: number[];
  handling: typeof HANDLING;
  events: ReplayEvent[];
  /** The filled cells when it was over, bottom row first, if the file says. */
  endsOn: boolean[][] | null;
  /** What TETR.IO counted, to check the replay against. */
  stats: Record<string, unknown> | null;
};
export type ReplayPlayer = { name: string; games: ReplayGame[] };
export type ReplayFile = {
  mode: string;
  /** When it was played; some rules changed over time. */
  playedAt: string;
  /** A run on your own, so not a match. */
  solo: boolean;
  /** Only players with a round that could be read. */
  players: ReplayPlayer[];
};

type Raw = Record<string, unknown>;

// Far beyond any real replay, so that no file can keep the browser busy for ever.
/** Characters of text; the longest of 300 league matches has under 4 million. */
export const MAX_SIZE = 20 * 1024 * 1024;
export const MAX_ROUNDS = 200;
/** Players in one round. */
export const MAX_SIDES = 100;
/** Three hours at 60 frames per second, for all rounds of a player together. */
export const MAX_FRAMES = 648_000;
/** Keys, attacks and the like, for all rounds of a player together; the longest league match has 25,000. */
export const MAX_EVENTS = 100_000;
/** Lines in one attack. */
const MAX_LINES = 1000;
/** The engine plays as many steps per frame as the repeat rate asks for. */
const MIN_ARR = 0.01;

const NOT_A_REPLAY =
  "This is not a TETR.IO replay. Use a .ttrm file from a match or a .ttr file from a solo run.";
const NO_ROUNDS = "This replay has no rounds that can be read.";
const TOO_LONG = "This replay is far longer than any real one, so it is not opened.";
const TOO_OLD = "This replay is in the old format from before July 2024, which cannot be read.";

const isRaw = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const raw = (value: unknown): Raw => (isRaw(value) ? value : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, otherwise: string) =>
  typeof value === "string" && value ? value : otherwise;

const within = (value: unknown, low: number, high: number): value is number =>
  typeof value === "number" && value >= low && value <= high;
const whole = (value: unknown, high = Number.MAX_SAFE_INTEGER): value is number =>
  Number.isInteger(value) && within(value, 0, high);

/** How keys repeat and pieces drop, where a file leaves it out. */
const HANDLING = {
  arr: 0, das: 6, dcd: 0, sdf: 41, safelock: false, cancel: false, may20g: true, irs: "tap", ihs: "tap",
};

function readHandling(value: unknown): typeof HANDLING | null {
  const said = raw(value);
  const all = Object.entries(HANDLING).map(([name, usual]) => [name, said[name] ?? usual, typeof usual] as const);
  if (!all.every(([, set, type]) => typeof set === type && (type !== "number" || within(set, 0, 100)))) return null;
  const handling = Object.fromEntries(all) as typeof HANDLING;
  return (handling.arr && handling.arr < MIN_ARR) || handling.sdf < 1 ? null : handling;
}

const KEYS = ["moveLeft", "moveRight", "softDrop", "hardDrop", "rotateCW", "rotateCCW", "rotate180", "hold"];

/** What happened, copied with only what the engine reads, or null when it makes no sense. */
function readEvent(frame: number, type: unknown, data: Raw, opponents: number[]): ReplayEvent | null {
  if (type === "keydown" || type === "keyup") {
    const { key, subframe, hoisted } = data;
    if (!within(subframe, 0, 1) || subframe === 1) return null;
    return { frame, type, data: { key: KEYS.find((known) => known === key) ?? "other", subframe, hoisted: hoisted === true } };
  }
  const isOpponent = (id: unknown): id is number => opponents.includes(id as number);
  const { type: step, data: inner } = data;
  if (type === "ige" && step === "target") {
    const { targets } = raw(inner);
    if (!Array.isArray(targets) || targets.length > MAX_SIDES) return null;
    if (new Set(targets).size < targets.length || !targets.every(isOpponent)) return null;
    return { frame, type, data: { type: step, data: { targets } } };
  }
  const { type: kind, gameid, iid, ackiid, amt, size } = raw(inner);
  if (type === "ige" && (step === "interaction" || step === "interaction_confirm") && kind === "garbage") {
    if (!isOpponent(gameid) || !whole(iid) || !whole(ackiid) || !whole(amt, MAX_LINES) || size !== 1) return null;
    return { frame, type, data: { type: step, data: { type: kind, gameid, iid, ackiid, amt, size } } };
  }
  return typeof type === "string" ? { frame, type: "other" } : null;
}

/** Events in order of whole frames, or null when any of them is damaged. */
function readEvents(value: unknown, opponents: number[]): ReplayEvent[] | null {
  const events: ReplayEvent[] = [];
  for (const { frame, type, data } of list(value).map(raw)) {
    const event = whole(frame, MAX_FRAMES) && readEvent(frame, type, raw(data), opponents);
    if (!event || event.frame < (events.at(-1)?.frame ?? 0)) return null;
    events.push(event);
  }
  return events.length ? events : null;
}

/** The filled cells of the board in the last event, bottom row first, for files that have it. */
function readBoard(events: unknown): boolean[][] | null {
  const { board } = raw(raw(raw(list(events).at(-1)).data).game);
  return Array.isArray(board) ? board.slice(-40).reverse().map((row) => list(row).slice(0, 10).map(Boolean)) : null;
}

type Side = Pick<ReplayGame, "round" | "won" | "opponents">;

function readGame(value: unknown, side: Side): ReplayGame | null {
  const { events: rawEvents, options, results } = raw(value);
  const events = readEvents(rawEvents, side.opponents);
  const handling = readHandling(raw(options).handling);
  if (!events || !handling || !isRaw(options) || !Number.isFinite(options.seed)) return null;
  const { stats } = raw(results);
  return {
    ...side, options: options as ReplayGame["options"], handling, events, endsOn: readBoard(rawEvents),
    stats: isRaw(stats) ? stats : null,
  };
}

/** Everyone who played a round, in the order the file first names them. */
class Players {
  private readonly byId = new Map<string, ReplayPlayer>();
  constructor(users: unknown) {
    for (const user of list(users)) {
      const { id, username } = raw(user);
      if (typeof id === "string") this.named(id, username);
    }
  }
  named(id: string, name: unknown): ReplayPlayer {
    const player = this.byId.get(id) ?? { name: text(name, "Player"), games: [] };
    this.byId.set(id, player);
    return player;
  }
  played = () => [...this.byId.values()].filter(({ games }) => games.length > 0);
}

function isTooLong({ games }: ReplayPlayer) {
  const sum = (of: (game: ReplayGame) => number) => games.reduce((n, game) => n + of(game), 0);
  return sum(({ events }) => events.at(-1)!.frame) > MAX_FRAMES || sum(({ events }) => events.length) > MAX_EVENTS;
}

function readRounds(rounds: unknown[], players: Players) {
  for (const [round, value] of rounds.entries()) {
    const sides = list(value).map(raw);
    const gameId = (side: Raw) => raw(raw(side.replay).options).gameid;
    for (const side of sides.filter(({ active }) => active === true)) {
      const { id, username, alive, replay } = side;
      const opponents = sides
        .filter((other) => other !== side)
        .map(gameId)
        .filter((n) => whole(n));
      const won = typeof alive === "boolean" ? alive : null;
      const game = readGame(replay, { round, won, opponents });
      if (game && typeof id === "string") players.named(id, username).games.push(game);
    }
  }
}

/** What a file holds, or a sentence that says why it cannot be used. */
export function readReplay(source: string): ReplayFile | { error: string } {
  if (source.length > MAX_SIZE) return { error: TOO_LONG };
  let root: Raw;
  try {
    root = raw(JSON.parse(source));
  } catch {
    return { error: NOT_A_REPLAY };
  }
  if ("endcontext" in root || Array.isArray(root.data)) return { error: TOO_OLD };
  const inner = raw(root.replay);
  const players = new Players(root.users);
  const { rounds } = inner;
  const solo = !Array.isArray(rounds);
  if (!solo) {
    if (rounds.length > MAX_ROUNDS || rounds.some((sides) => list(sides).length > MAX_SIDES))
      return { error: TOO_LONG };
    readRounds(rounds, players);
  } else if (Array.isArray(inner.events)) {
    const game = readGame(inner, { round: 0, won: null, opponents: [] });
    const { id, username } = raw(list(root.users)[0]);
    if (game) players.named(text(id, "solo"), username).games.push(game);
  } else return { error: NOT_A_REPLAY };
  const played = players.played();
  if (!played.length) return { error: NO_ROUNDS };
  if (played.some(isTooLong)) return { error: TOO_LONG };
  const mode = text(root.gamemode, "custom");
  const date = new Date(text(root.ts, ""));
  const playedAt = Number.isNaN(date.getTime()) ? "" : date.toISOString();
  return { mode, playedAt, solo, players: played };
}
