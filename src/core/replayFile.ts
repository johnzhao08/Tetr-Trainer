// Reads a player's own TETR.IO replay: a match (.ttrm) or a solo run (.ttr).
// Everything stays in the browser, and nothing in the file is trusted.

export type ReplayEvent = { frame: number; type: string; data?: unknown };
/** One player's side of one round, or a whole solo run. */
export type ReplayGame = {
  /** Place of the round in the match, from 0. */
  round: number;
  /** Null for a solo run. */
  won: boolean | null;
  options: Record<string, unknown> & { seed: number };
  /** Game ids of the others in the round, also of those who left. */
  opponents: number[];
  events: ReplayEvent[];
  /** What TETR.IO counted, to check the replay against. */
  stats: Record<string, unknown> | null;
};
export type ReplayPlayer = { name: string; games: ReplayGame[] };
export type ReplayFile = {
  mode: string;
  /** When it was played; some rules changed over time. */
  playedAt: string;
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

/** Whether the engine can take in what happened: a key within its frame, whole lines, or a list of players. */
function isSound(type: string, data: unknown): boolean {
  if (type === "keydown" || type === "keyup") {
    const { subframe } = raw(data);
    return within(subframe, 0, 1) && subframe < 1;
  }
  if (type !== "ige") return true;
  const { amt = 0, targets = [] } = raw(raw(data).data);
  if (!Number.isInteger(amt) || !within(amt, 0, MAX_LINES)) return false;
  return Array.isArray(targets) && targets.length <= MAX_SIDES && targets.every(Number.isInteger);
}

/** How long a key is held before it repeats, and how fast; what is left out has a default. */
function isPlayable(handling: unknown): boolean {
  const { arr = 0, das = 0, dcd = 0, sdf = 1 } = raw(handling);
  return (arr === 0 || within(arr, MIN_ARR, 100)) && within(das, 0, 100) && within(dcd, 0, 100) && within(sdf, 1, 100);
}

/** Events in order of whole frames, or null when any of them is damaged. */
function readEvents(value: unknown): ReplayEvent[] | null {
  const events = list(value);
  let last = 0;
  for (const event of events) {
    const { frame, type, data } = raw(event);
    if (typeof type !== "string" || !Number.isInteger(frame) || !isSound(type, data)) return null;
    if ((frame as number) < last || (frame as number) > MAX_FRAMES) return null;
    last = frame as number;
  }
  return events.length ? (events as ReplayEvent[]) : null;
}

type Side = Pick<ReplayGame, "round" | "won" | "opponents">;

function readGame(value: unknown, side: Side): ReplayGame | null {
  const { events: rawEvents, options, results } = raw(value);
  const events = readEvents(rawEvents);
  if (!events || !isRaw(options) || !Number.isFinite(options.seed)) return null;
  if (!isPlayable(options.handling)) return null;
  const { stats } = raw(results);
  return { ...side, options: options as ReplayGame["options"], events, stats: isRaw(stats) ? stats : null };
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
        .filter((n): n is number => typeof n === "number");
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
  if (Array.isArray(rounds)) {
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
  const playedAt = Number.isFinite(Date.parse(text(root.ts, ""))) ? (root.ts as string) : "";
  return { mode, playedAt, players: played };
}

// TETR.IO leaves a rule out of the file when it has its usual value.
/** Rules that have their usual value in TETRA LEAGUE and in 40 lines. */
const USUAL_RULES = {
  bagtype: "7-bag", kickset: "SRS+", boardwidth: 10, boardheight: 20,
  usebombs: false, display_hold: true, infinite_hold: false, nextcount: 5, allow_harddrop: true,
  g: 0.02, gravitymay20g: true, locktime: 30, lockresets: 15, infinite_movement: false, clutch: true,
  garbagecap: 8, garbagecapmax: 40, garbagecapincrease: 0, garbageabsolutecap: 0, garbagespeed: 20,
  garbagemultiplier: 1,
};
/** The same for what only a match needs: what an attack is worth and does. */
const USUAL_IN_MATCH = {
  passthrough: "zero", combotable: "multiplier", garbageblocking: "combo blocking", garbagetargetbonus: "none",
  roundmode: "down", garbageholesize: 1, allclears: true, b2bcharge_at: 4,
  messiness_change: 1, messiness_nosame: false, messiness_timeout: 0, messiness_inner: 0, messiness_center: false,
};
/** What the league changed, so its files always say it. */
const LEAGUE_RULES = {
  spinbonuses: "all-mini+", b2bcharging: true, b2bcharge_base: 3, allclear_garbage: 5, allclear_b2b: 1,
  garbagespecialbonus: true, garbageincrease: 0.008, garbagemargin: 10800, openerphase: 14,
  gincrease: 0.0035, gmargin: 7200,
};

/** Why the coach cannot judge a game, or null when it can. */
export function playable({ options, opponents, won }: ReplayGame, mode: string): string | null {
  if (options.zenith === true || options.bagtype === "zenith" || mode.startsWith("zenith"))
    return "Quick Play cannot be replayed yet. Use a TETRA LEAGUE match or a 40 lines run.";
  if (options.levels === true || options.masterlevels === true || mode === "blitz")
    return "Blitz cannot be replayed yet, because its gravity follows levels. Use a TETRA LEAGUE match or a 40 lines run.";
  const inMatch = opponents.length > 0 || won !== null;
  if (!inMatch && !(options.objective_type === "lines" && within(options.objective_count, 1, 1000)))
    return "The coach only takes solo runs that end at a number of lines, such as 40 lines.";
  const usual = { ...USUAL_RULES, ...(inMatch ? USUAL_IN_MATCH : { gincrease: 0 }) };
  const said = { allow180: true, ...(inMatch && LEAGUE_RULES) };
  const differs =
    Object.entries(usual).some(([rule, value]) => (options[rule] ?? value) !== value) ||
    Object.entries(said).some(([rule, value]) => options[rule] !== value);
  return differs
    ? "This was played with other rules than TETRA LEAGUE has now, and the coach only knows those."
    : null;
}
