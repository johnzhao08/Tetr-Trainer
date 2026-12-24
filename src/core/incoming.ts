import { HEIGHT, WIDTH } from "./board";
import type { Board, Cell, Tetromino } from "./board";
import type { BotConfig } from "./bot";
import type { CheeseSpec } from "./cheese";
import type { OpponentConfig } from "./opponent";
import { nextRandom } from "./rng";

export type Incoming = {
  lines: number;
  readyAt: number;
  /** Hole column, fixed when the entry first reaches the board. */
  hole?: number;
};
export type GarbageRng = { rng: number; hole: number };

/** A position a game can start from, such as one taken from a real match. */
export type StartPosition = {
  /** Top row first, joined by "/": piece letters, X garbage, "." empty. */
  rows: string;
  /** The first letter is the piece in play, the rest come next. */
  queue: string;
  hold: Tetromino | null;
  b2b: number;
  combo: number;
  /** Queued garbage as [lines, ms until it can land]. */
  incoming?: [number, number][];
  /** Garbage that comes during the game, as [lines, pieces placed by then]. */
  later?: [number, number][];
};

export type GameOptions = {
  /** Every restart begins here; the seeded bags follow its queue. */
  start?: StartPosition;
  /** Cells per frame at 60 fps. 0 turns gravity and auto-lock off. */
  gravity: number;
  /** Added to gravity per second once past gravityMarginMs. */
  gravityIncrease: number;
  gravityMarginMs: number;
  /** Grounded time before a piece locks by itself (gravity > 0 only). */
  lockDelayMs: number;
  /** Successful moves or rotations that restart the lock timer. */
  lockResets: number;
  /** Most garbage lines inserted by one lock. */
  garbageCap: number;
  /** Chance that the next garbage entry uses a new hole column. */
  garbageMessiness: number;
  /**
   * Pieces at the start of a game during which a defender who is behind (more
   * lines pending than the attack sent) cancels 2 pending lines per attack
   * line. 0 turns it off; the league preset is 14.
   */
  openerPhase: number;
  /** Multiplier on outgoing attack (and opponent attack) once past the margin. */
  garbageMultiplier: number;
  /** Added to the garbage multiplier per second past `garbageMarginMs`. */
  garbageIncrease: number;
  garbageMarginMs: number;
  opponent?: OpponentConfig;
  /**
   * A board-playing sparring bot. A game has one rival: when both are given
   * the bot wins and `opponent` is ignored (at construction, `setOptions` and
   * restart alike).
   */
  bot?: BotConfig;
  /**
   * Fastest allowed pace in pieces per second. Locks are at least 1000/cap ms
   * apart; an early hard drop waits and locks when the interval has passed.
   */
  ppsCap?: number;
  /** Cheese kept on the board and refilled after each lock. */
  cheese?: CheeseSpec;
};

/** True when gravity (a base rate or a ramp) moves and locks pieces by itself. */
export const gravityEnabled = (o: Partial<Pick<GameOptions, "gravity" | "gravityIncrease">>) =>
  (o.gravity ?? 0) > 0 || (o.gravityIncrease ?? 0) > 0;

export const defaultOptions = (): GameOptions => ({
  gravity: 0,
  gravityIncrease: 0,
  gravityMarginMs: 120000,
  lockDelayMs: 500,
  lockResets: 15,
  garbageCap: 8,
  garbageMessiness: 0.3,
  openerPhase: 0,
  garbageMultiplier: 1,
  garbageIncrease: 0,
  garbageMarginMs: 180000,
});

// halp1/triangle league preset: g 0.02, gincrease 0.0035, gmargin 7200 frames,
// locktime 30 frames, garbagespeed 20 frames, garbagecap 8, openerphase 14,
// garbagemultiplier 1, garbageincrease 0.008, garbagemargin 10800 frames.
export const LEAGUE_PRESSURE: Partial<GameOptions> = {
  gravity: 0.02,
  gravityIncrease: 0.0035,
  gravityMarginMs: 120000,
  lockDelayMs: 500,
  lockResets: 15,
  garbageCap: 8,
  openerPhase: 14,
  garbageMultiplier: 1,
  garbageIncrease: 0.008,
  garbageMarginMs: 180000,
};
export const LEAGUE_GARBAGE_DELAY_MS = 333;
/** Jstris Slow Room speed cap, in pieces per second. */
export const SLOW_ROOM_PPS = 1.5;

export const newGarbageRng = (seed: number): GarbageRng => ({
  rng: (seed ^ 0x9e3779b9) >>> 0,
  hole: -1,
});

export const pendingLines = (queue: readonly Incoming[]) =>
  queue.reduce((sum, entry) => sum + entry.lines, 0);

/** Whether a packet can land. Times are sums, so they may be off by a hair. */
export const isReady = ({ readyAt }: Incoming, now: number) => readyAt <= now + 1e-6;

/** The meter starts to fill a packet this long before it is ready. */
const METER_LEAD_MS = 1000;
/** How full the meter shows a packet at game time `now`; 1 can land. */
export const readiness = (entry: Incoming, now: number) =>
  isReady(entry, now) ? 1 : Math.max(0, 1 - (entry.readyAt - now) / METER_LEAD_MS);

/** "8 garbage lines incoming: 3 ready, 5 in 0.4 s". */
export function incomingText(queue: readonly Incoming[], now: number): string {
  const lines = pendingLines(queue);
  if (!lines) return "No garbage incoming";
  const later = queue.filter((entry) => !isReady(entry, now));
  const ready = lines - pendingLines(later);
  // Rounded up, so a packet that is not ready never says 0.0 s.
  const wait = (ms: number) => (Math.ceil(ms / 100) / 10).toFixed(1);
  const parts = later.map((e) => `${e.lines} in ${wait(e.readyAt - now)} s`);
  if (ready) parts.unshift(`${ready} ready`);
  return `${lines} garbage line${lines === 1 ? "" : "s"} incoming: ${parts.join(", ")}`;
}

/** How the garbage multiplier grows during a match. */
export type GarbageRamp = Pick<
  GameOptions,
  "garbageMultiplier" | "garbageIncrease" | "garbageMarginMs"
>;
export const FLAT_RAMP: GarbageRamp = {
  garbageMultiplier: 1,
  garbageIncrease: 0,
  garbageMarginMs: 0,
};
/** Garbage multiplier at game time `ms`: flat until the margin, then ramping. */
export const garbageMultiplierAt = (o: GarbageRamp, ms: number) =>
  o.garbageMultiplier +
  (o.garbageIncrease * Math.max(0, ms - o.garbageMarginMs)) / 1000;

/**
 * Lines cancelled per attack line: in the opener phase a defender who is
 * behind (more lines pending than the attack sent) cancels 2.
 */
export const cancelRate = (
  o: Pick<GameOptions, "openerPhase">,
  pieces: number,
  pending: number,
  outgoing: number,
) => (pieces <= o.openerPhase && pending > outgoing ? 2 : 1);

/** Spend `attack` lines on the queue, oldest first; returns lines cancelled. */
export function cancelIncoming(queue: Incoming[], attack: number): number {
  let left = attack;
  while (left > 0 && queue.length) {
    const used = Math.min(left, queue[0].lines);
    left -= used;
    queue[0].lines -= used;
    if (queue[0].lines === 0) queue.shift();
  }
  return attack - left;
}

/**
 * A lock's outgoing attack (already scaled and floored) against the defender's
 * queue. In the opener phase a defender who is behind (more lines pending than
 * sent) cancels 2 pending lines per attack line. Returns the lines cancelled
 * and the attack left to send. Shared by the player and the sparring bot.
 */
export function settleAttack(
  queue: Incoming[],
  outgoing: number,
  cleared: number,
  pieces: number,
  openerPhase: number,
): { cancelled: number; sent: number } {
  const rate = cancelRate({ openerPhase }, pieces, pendingLines(queue), outgoing);
  const cancelled = cleared > 0 ? cancelIncoming(queue, outgoing * rate) : 0;
  return { cancelled, sent: outgoing - Math.ceil(cancelled / rate) };
}

/**
 * Insert ready entries at the bottom, at most `cap` lines. Mutates the queue
 * and rng; returns the new board, or `toppedOut` when a filled cell was pushed
 * above the top row.
 */
export function dealGarbage(
  board: Board,
  queue: Incoming[],
  garbage: GarbageRng,
  now: number,
  cap: number,
  messiness: number,
): { board: Board; toppedOut: boolean } {
  const rows: Cell[][] = [];
  // Ready entries insert in arrival order; unready ones are skipped, not
  // blocking.
  for (let i = 0; i < queue.length && rows.length < cap; ) {
    const entry = queue[i];
    if (!isReady(entry, now)) {
      i++;
      continue;
    }
    if (entry.hole === undefined) {
      if (garbage.hole < 0 || nextRandom(garbage) < messiness) {
        const old = garbage.hole;
        garbage.hole =
          old < 0
            ? Math.floor(nextRandom(garbage) * WIDTH)
            : (old + 1 + Math.floor(nextRandom(garbage) * (WIDTH - 1))) % WIDTH;
      }
      entry.hole = garbage.hole;
    }
    const take = Math.min(entry.lines, cap - rows.length);
    for (let j = 0; j < take; j++)
      rows.push(
        Array.from({ length: WIDTH }, (_, x) =>
          x === entry.hole ? null : "X",
        ),
      );
    entry.lines -= take;
    if (entry.lines === 0) queue.splice(i, 1);
  }
  if (!rows.length) return { board, toppedOut: false };
  const toppedOut = board
    .slice(HEIGHT - rows.length)
    .some((row) => row.some((cell) => cell !== null));
  return { board: [...rows, ...board].slice(0, HEIGHT), toppedOut };
}
