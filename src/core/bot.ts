import { attackFor } from "./attack";
import { collides, emptyBoard, lock, spawn, TYPES, VISIBLE } from "./board";
import type { Board, Tetromino } from "./board";
import type { Rank } from "./curriculum";
import { DEFAULT_WEIGHTS } from "./evaluate";
import type { Weights } from "./evaluate";
import { stackHeight, toFast } from "./fastBoard";
import {
  dealGarbage,
  FLAT_RAMP,
  garbageMultiplierAt,
  LEAGUE_GARBAGE_DELAY_MS,
  newGarbageRng,
  settleAttack,
} from "./incoming";
import type { GameOptions, GarbageRamp, GarbageRng, Incoming } from "./incoming";
import { nextRandom } from "./rng";
import { searchLines } from "./search";
import type { FirstMove, SearchState } from "./search";

export type BotConfig = {
  seed: number;
  /** Pieces it places per second of game time. */
  pps: number;
  /** The rank it plays like. */
  rank: Rank;
  /** Left out for the usual play. */
  style?: BotStyle;
};
/**
 * "dig" lives off garbage: low, always clearing it, with small attacks. "tspin"
 * lives off T-spins, and plays its opener cleaner than the rest.
 */
export type BotStyle = "dig" | "tspin";

/** Search size, and the scale of the Gumbel noise added to each line's score. */
export type BotLevel = { depth: number; width: number; moves: number; noise: number };

const level = (noise: number, depth = 4, width = 6, moves = 10): BotLevel => ({
  depth,
  width,
  moves,
  noise,
});

/**
 * Set from 24 measured games per setting: attack per piece and the share of T
 * pieces wasted come close to the averages of real players of that rank in 300
 * TETRA LEAGUE matches, B to X+. D and C are set by judgement.
 */
export const BOT_LEVELS: Record<Rank, BotLevel> = {
  D: level(2),
  C: level(1.7),
  B: level(1.3),
  A: level(1.1),
  S: level(0.8),
  SS: level(0.5),
  U: level(0.2),
  X: level(0),
  "X+": level(0, 6, 12, 16),
};

/** The trained weights with some of them moved. */
function moved(by: Partial<Weights["base"]>): Weights {
  const base = { ...DEFAULT_WEIGHTS.base };
  for (const name of Object.keys(by) as (keyof typeof by)[]) base[name] += by[name]!;
  return { ...DEFAULT_WEIGHTS, base };
}
/**
 * What a style changes: the weights, and `noise` times the noise of the rank.
 *
 * To dig, garbage rows count for more and its own stack for less, and the bot
 * neither builds for quads and T-spin doubles nor minds ending a chain. Those
 * weights lose less to noise, so it gets more, or it would beat the usual bot of
 * low ranks in 9 of 10 games. Over 340 games of B to X rank it clears 28 to 49%
 * more garbage per piece than the usual bot and wins 5 to 8 of 10. In 300 real
 * matches the 15% of each rank who dig most clear 25 to 60% more than the middle.
 *
 * For T-spins, a slot and the double in it count for more, a quad for less and a
 * wasted T is worse. `opener` is the noise of its first four bags, which such
 * players know by heart; without it their early attacks are missing below SS.
 * Over 972 games of B to X rank it makes 6 to 10 T-spin clears per 100 pieces,
 * 11 to 18 lines of attack in the first 28, and wins 49 to 56 of 100 against the
 * usual bot; at X+ 48 (54 games). The 15% of real players who make the most have
 * 5 to 9, and 10 to 19. A third more on these weights gave 1 more T-spin, but
 * only 38 of 100 wins at SS and 42 at X.
 */
export const STYLES: Record<BotStyle, { weights: Weights; noise: number; opener?: number }> = {
  dig: {
    weights: moved({ garbageRows: 4, overHole: -0.5, b2bBreak: 1.3, tSlot: -2, quad: -2, ownRows: -1.2, height: -0.8 }),
    noise: 1.5,
  },
  tspin: {
    weights: moved({ tSlot: 1.5, tDouble: 1.1, quad: -1.1, wastedT: -1.5 }),
    noise: 1.2,
    opener: 0.4,
  },
};
const OPENER_PIECES = 28;

export function botLabel({ rank, pps, style }: Pick<BotConfig, "rank" | "pps" | "style">) {
  const speed = `${pps.toFixed(1)} pieces per second.`;
  if (style) return `Bot: a ${style === "dig" ? "downstacker" : "T-spin player"} at the level of ${rank} rank, ${speed}`;
  return `Bot: plays like ${/^[ASX]/.test(rank) ? "an" : "a"} ${rank} rank player at ${speed}`;
}

/** An open decision. Plain data, so it can be sent to a worker. */
export type BotAsk = {
  /** Never reused, so a late answer cannot reach another plan. */
  ticket: number;
  state: { search: SearchState; level: Rank; style?: BotStyle; noiseSeed: number };
};

/** The next placement, decided as soon as the previous one was made. */
export type BotPlan = BotAsk & { move: FirstMove | null };

export type BotState = {
  rng: number;
  /** Hole columns for the garbage it receives. */
  garbage: GarbageRng;
  rank: Rank;
  pps: number;
  style?: BotStyle;
  board: Board;
  /** Upcoming 7-bag pieces; the first is the current piece. */
  bag: Tetromino[];
  hold: Tetromino | null;
  b2b: number;
  combo: number;
  /** Its own clock in milliseconds, advanced with the game clock. */
  clock: number;
  /** Clock time of its next placement. */
  nextAt: number;
  /** Player garbage in flight, oldest first. */
  queue: Incoming[];
  pieces: number;
  attack: number;
  /** Rows of its stack (same field names as OpponentState for the HUD). */
  height: number;
  /** A B2B break at 4 or more releases a Surge, as for the player. */
  surge: boolean;
  alive: boolean;
  /** Null once it has topped out. */
  plan: BotPlan | null;
};

/** Lines sent to the player at `at` on the game clock. */
export type BotAttack = { lines: number; at: number };

/** The match rules the bot shares with the player. */
export type BotRules = Pick<
  GameOptions,
  "garbageCap" | "garbageMessiness" | "openerPhase" | keyof GarbageRamp
>;
const DEFAULT_RULES: BotRules = {
  ...FLAT_RAMP,
  garbageCap: 8,
  garbageMessiness: 0.3,
  openerPhase: 0,
};
const EPS = 1e-9;
/** The rules as the search takes them. */
const searchRules = (rules: BotRules) => {
  const { openerPhase, garbageCap } = rules;
  const { garbageMultiplier, garbageIncrease, garbageMarginMs } = rules;
  const ramp = { garbageMultiplier, garbageIncrease, garbageMarginMs };
  return { openerPhase, garbageCap, ramp };
};
/** The current piece and the previews a player sees. */
const SEEN = 6;

function refill(bag: Tetromino[], holder: { rng: number }) {
  while (bag.length < 8) {
    const next: Tetromino[] = [...TYPES];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(nextRandom(holder) * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    bag.push(...next);
  }
}

/** The move for an open plan; the same in a worker and on the main thread. */
export function planMove({ state }: BotAsk): FirstMove | null {
  const { noise: own, ...size } = BOT_LEVELS[state.level];
  const { weights, noise: later, opener = later } = state.style ? STYLES[state.style] : { weights: DEFAULT_WEIGHTS, noise: 1 };
  const noise = own * (state.search.pieces < OPENER_PIECES ? opener : later);
  const rng = { rng: state.noiseSeed };
  let best: FirstMove | null = null;
  let bestScore = -Infinity;
  for (const { score, moves } of searchLines(state.search, { ...size, weights }).lines) {
    // Gumbel noise; the draw must stay above 0.
    const noisy = noise
      ? score - noise * Math.log(-Math.log(nextRandom(rng) || Number.MIN_VALUE))
      : score;
    if (noisy > bestScore) {
      bestScore = noisy;
      const { piece, held, spin } = moves[0];
      best = { piece, held, spin };
    }
  }
  return best;
}

/**
 * A bot with its own board that decides with the trained search engine, seeing
 * only what a player in its seat would. It plans each piece right after the
 * last one, so garbage sent later is not seen until the piece after. The plan
 * can be answered off the main thread; if it is not by the time the piece is
 * due, it is worked out on the spot with the same result. All game state,
 * randomness included, lives in `state` so a Game can snapshot and restore it.
 */
export class Bot {
  state: BotState;
  constructor(
    readonly config: BotConfig,
    /** Garbage rules and opener phase; the Game keeps these current. */
    public rules: BotRules = DEFAULT_RULES,
    /** Last ticket given out. The Game keeps it across undo and restart. */
    private tickets = { last: 0 },
  ) {
    this.state = {
      rng: config.seed >>> 0,
      garbage: newGarbageRng(config.seed),
      rank: config.rank,
      pps: config.pps,
      ...(config.style && { style: config.style }),
      board: emptyBoard(),
      bag: [],
      hold: null,
      b2b: -1,
      combo: -1,
      clock: 0,
      nextAt: 0,
      queue: [],
      pieces: 0,
      attack: 0,
      height: 0,
      surge: true,
      alive: true,
      plan: null,
    };
    this.state.nextAt = this.dueAt(1);
    this.replan();
  }
  /** When its nth piece is due. Not a running sum, so no rounding adds up. */
  private dueAt(n: number) {
    return (n * 1000) / Math.max(0.1, this.config.pps);
  }
  /** Open a plan for the next piece from the state as it is now. */
  replan() {
    const s = this.state;
    refill(s.bag, s);
    // The bag ends on a bag boundary, so this is what is left of the bag that
    // continues after the previews.
    const rest = (s.bag.length - SEEN) % TYPES.length;
    const left = s.bag.slice(SEEN, SEEN + rest);
    s.plan = {
      ticket: ++this.tickets.last,
      state: {
        search: {
          board: toFast(s.board),
          current: s.bag[0],
          hold: s.hold,
          canHold: true,
          queue: s.bag.slice(1, SEEN),
          unseen: rest ? TYPES.filter((t) => left.includes(t)) : [...TYPES],
          b2b: s.b2b,
          combo: s.combo,
          incoming: s.queue.map((entry) => ({ ...entry })),
          lockAt: s.nextAt,
          msPerPiece: this.dueAt(1),
          pieces: s.pieces,
          ...searchRules(this.rules),
        },
        level: this.config.rank,
        ...(this.config.style && { style: this.config.style }),
        noiseSeed: BOT_LEVELS[this.config.rank].noise
          ? (nextRandom(s) * 2 ** 32) >>> 0
          : 0,
      },
      move: null,
    };
  }
  /**
   * Open the plan again if it was made under other garbage rules. What the bot
   * saw and its noise stay as they were.
   */
  refresh() {
    const { plan } = this.state;
    if (!plan) return;
    const rules = searchRules(this.rules);
    const { openerPhase, garbageCap, ramp } = plan.state.search;
    if (JSON.stringify({ openerPhase, garbageCap, ramp }) === JSON.stringify(rules)) return;
    const search = { ...plan.state.search, ...rules };
    const ticket = ++this.tickets.last;
    this.state.plan = { ticket, state: { ...plan.state, search }, move: null };
  }
  /** The open plan, or null when it has its move or the bot is out. */
  planAsk(): BotAsk | null {
    const { plan, alive } = this.state;
    return alive && plan && !plan.move
      ? { ticket: plan.ticket, state: plan.state }
      : null;
  }
  /** Fill in the move for the plan with this ticket; otherwise ignored. */
  offer(ticket: number, move: FirstMove | null) {
    const { plan } = this.state;
    if (plan?.ticket === ticket) plan.move = move;
  }
  /**
   * Queue lines the player sent at game time `at` (default: its own clock);
   * they land after the usual delay from then, not from its last frame.
   */
  receive(lines: number, at = this.state.clock) {
    const s = this.state;
    if (!s.alive || lines <= 0) return;
    s.queue.push({ lines, readyAt: at + LEAGUE_GARBAGE_DELAY_MS });
  }
  /** A top-out when the current piece cannot spawn, before it may hold. */
  private spawnBlocked() {
    const s = this.state;
    refill(s.bag, s);
    return collides(s.board, spawn(s.bag[0]));
  }
  private place(out: BotAttack[]) {
    const s = this.state;
    if (this.spawnBlocked()) {
      s.alive = false;
      s.plan = null;
      return;
    }
    const move = s.plan && (s.plan.move ?? planMove(s.plan));
    if (!move) {
      s.alive = false;
      return;
    }
    const current = s.bag.shift()!;
    if (move.held) {
      // Swapping with an empty hold takes the next piece out of the bag.
      if (s.hold === null) s.bag.shift();
      s.hold = current;
    }
    const placed = lock(s.board, move.piece);
    s.pieces++;
    s.board = placed.board;
    const lines = placed.cleared;
    const attack = attackFor({
      lines,
      spin: move.spin,
      b2b: s.b2b,
      combo: s.combo,
      garbageCleared: placed.garbage > 0,
      allClear:
        lines > 0 && s.board.every((row) => row.every((cell) => cell === null)),
    });
    s.b2b = attack.b2b;
    s.combo = attack.combo;
    s.attack += attack.total;
    // Scaled and floored first, then it cancels its own pending garbage the
    // way the player does (opener phase included).
    const gross = Math.floor(attack.total * garbageMultiplierAt(this.rules, s.clock));
    const { sent } = settleAttack(
      s.queue,
      gross,
      lines,
      s.pieces,
      this.rules.openerPhase,
    );
    if (sent > 0) out.push({ lines: sent, at: s.clock });
    if (lines === 0) {
      const dealt = dealGarbage(
        s.board,
        s.queue,
        s.garbage,
        s.clock,
        this.rules.garbageCap,
        this.rules.garbageMessiness,
      );
      s.board = dealt.board;
      if (dealt.toppedOut) s.alive = false;
    }
    s.height = stackHeight(toFast(s.board));
    // The next piece spawns now, so a blocked spawn is a KO at this time.
    if (s.alive && this.spawnBlocked()) s.alive = false;
    if (s.alive) this.replan();
    else s.plan = null;
  }
  /** Attacks it sends during the next `ms` milliseconds, in order. */
  advance(ms: number): BotAttack[] {
    const s = this.state;
    const out: BotAttack[] = [];
    while (ms > 0 && s.alive) {
      const step = Math.min(ms, Math.max(0, s.nextAt - s.clock));
      ms -= step;
      s.clock += step;
      if (s.clock >= s.nextAt - EPS) {
        // The exact time the plan was made for, without the rounding of steps.
        s.clock = s.nextAt;
        // First, so the new plan knows when its piece is due.
        s.nextAt = this.dueAt(s.pieces + 2);
        this.place(out);
      }
    }
    return out;
  }
}

/** The visible rows of a board as top-down text for `MiniBoard`. */
export const boardRows = (board: Board): string[] =>
  board
    .slice(0, VISIBLE)
    .reverse()
    .map((row) => row.map((cell) => cell ?? ".").join(""));

/** Lines of player garbage still in flight toward the bot. */
export const botPending = (state: BotState) =>
  state.queue.reduce((sum, p) => sum + p.lines, 0);
