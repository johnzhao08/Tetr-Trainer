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
  /** Game ids of the others in the round. */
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

/** An hour at 60 frames per second: far longer than any real round. */
export const MAX_FRAMES = 216_000;

const NOT_A_REPLAY =
  "This is not a TETR.IO replay. Use a .ttrm file from a match or a .ttr file from a solo run.";
const NO_ROUNDS = "This replay has no rounds that can be read.";
const TOO_OLD = "This replay is in the old format from before July 2024, which cannot be read.";

const isRaw = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const raw = (value: unknown): Raw => (isRaw(value) ? value : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, otherwise: string) =>
  typeof value === "string" && value ? value : otherwise;

/** Events in order of whole frames, or null when any of them is damaged. */
function readEvents(value: unknown): ReplayEvent[] | null {
  const events = list(value);
  let last = 0;
  for (const event of events) {
    const { frame, type } = raw(event);
    if (typeof type !== "string" || !Number.isInteger(frame)) return null;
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

function readRounds(rounds: unknown[], players: Players) {
  for (const [round, value] of rounds.entries()) {
    const sides = list(value).map(raw).filter(({ active }) => active === true);
    const gameId = (side: Raw) => raw(raw(side.replay).options).gameid;
    for (const side of sides) {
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
  let root: Raw;
  try {
    root = raw(JSON.parse(source));
  } catch {
    return { error: NOT_A_REPLAY };
  }
  if ("endcontext" in root || Array.isArray(root.data)) return { error: TOO_OLD };
  const inner = raw(root.replay);
  const players = new Players(root.users);
  if (Array.isArray(inner.rounds)) readRounds(inner.rounds, players);
  else if (Array.isArray(inner.events)) {
    const game = readGame(inner, { round: 0, won: null, opponents: [] });
    const { id, username } = raw(list(root.users)[0]);
    if (game) players.named(text(id, "solo"), username).games.push(game);
  } else return { error: NOT_A_REPLAY };
  const played = players.played();
  if (!played.length) return { error: NO_ROUNDS };
  const mode = text(root.gamemode, "custom");
  const playedAt = Number.isFinite(Date.parse(text(root.ts, ""))) ? (root.ts as string) : "";
  return { mode, playedAt, players: played };
}

/** Rules every game needs, with what TETR.IO uses when a file leaves one out. */
const BASE_RULES = {
  bagtype: "7-bag", kickset: "SRS+", boardwidth: 10, boardheight: 20,
  usebombs: false, display_hold: true, infinite_hold: false,
};
/** Rules that decide what an attack is worth, so they only matter against others. */
const ATTACK_RULES = {
  b2bcharging: true, spinbonuses: "all-mini+", combotable: "multiplier",
  allclear_garbage: 5, garbageholesize: 1, garbagetargetbonus: "none",
};
/** Left out of a file, these are not what the league uses. */
const OFF_BY_DEFAULT = ["b2bcharging", "allclear_garbage"];

/** Why the coach cannot judge a game, or null when it can. */
export function playable({ options, opponents }: ReplayGame, mode: string): string | null {
  if (options.zenith === true || options.bagtype === "zenith" || mode.startsWith("zenith"))
    return "Quick Play cannot be replayed yet. Use a TETRA LEAGUE match or a 40 lines run.";
  if (options.levels === true || options.masterlevels === true || mode === "blitz")
    return "Blitz cannot be replayed yet, because its gravity follows levels. Use a TETRA LEAGUE match or a 40 lines run.";
  const rules = { ...BASE_RULES, ...(opponents.length && ATTACK_RULES) };
  const differs = Object.entries(rules).some(
    ([rule, value]) => (options[rule] ?? (OFF_BY_DEFAULT.includes(rule) ? undefined : value)) !== value,
  );
  return differs
    ? "This was played with other rules than TETRA LEAGUE has now, and the coach only knows those."
    : null;
}
