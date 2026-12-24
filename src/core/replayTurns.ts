// Plays a TETR.IO replay again, frame by frame, and lists every turn the way
// the coach needs it: what the player could see, and where the piece went.
//
// The engine is Triangle.js (@haelp/teto, MIT). How a replay's options become
// its settings follows its own replay test, and the 40 line start rule follows
// Afterline (MIT). Both licences are in public/third-party-licenses.txt.
import { Engine } from "@haelp/teto/engine";
import type { EngineInitializeParams, LockRes, Mino } from "@haelp/teto/engine";
import type { Spin } from "./attack";
import { cells, emptyBoard, TYPES } from "./board";
import type { Board, Cell, Piece, Rotation, Tetromino } from "./board";
import type { Placement } from "./game";
import type { Incoming } from "./incoming";
import type { PlayerView } from "./playerView";
import { playable } from "./replayFile";
import type { ReplayEvent, ReplayFile, ReplayGame } from "./replayFile";

export type ReplayTurn = { view: PlayerView; placement: Placement };
export type PlayedGame = { turns: ReplayTurn[] };

const FRAME_MS = 1000 / 60;
const PREVIEWS = 5;
// Far more than any real round has: the most in 300 league matches is 771 pieces and 165 attacks.
const MAX_PIECES = 5000;
const MAX_ATTACKS = 1000;

/** A game option, or what TETR.IO uses when the file leaves it out. */
const option = ({ options }: ReplayGame) => <T extends string | number | boolean>(name: string, otherwise: T): T =>
  typeof options[name] === typeof otherwise ? (options[name] as T) : otherwise;

function engineConfig(game: ReplayGame, playedAt: string): EngineInitializeParams {
  const get = option(game);
  const { seed, handling } = game.options;
  const hand = option({ ...game, options: { ...(handling as object), seed } });
  const width = get("boardwidth", 10);
  const charging = get("b2bcharging", false);
  const config = {
    board: { width, height: get("boardheight", 20), buffer: 20 },
    kickTable: get("kickset", "SRS+"),
    options: {
      comboTable: get("combotable", "multiplier"),
      garbageBlocking: get("garbageblocking", "combo blocking"),
      clutch: get("clutch", true),
      garbageTargetBonus: get("garbagetargetbonus", "none"),
      spinBonuses: get("spinbonuses", "all-mini+"),
      stock: 0,
    },
    // Enough to look past the previews to the end of the bag.
    queue: { minLength: 21, seed, type: get("bagtype", "7-bag") },
    garbage: {
      bombs: get("usebombs", false),
      cap: {
        absolute: get("garbageabsolutecap", 0),
        increase: get("garbagecapincrease", 0),
        max: get("garbagecapmax", 40),
        value: get("garbagecap", 8),
        marginTime: get("garbagecapmargin", 0),
      },
      boardWidth: width,
      garbage: { speed: get("garbagespeed", 20), holeSize: get("garbageholesize", 1) },
      messiness: {
        change: get("messiness_change", 1),
        nosame: get("messiness_nosame", false),
        timeout: get("messiness_timeout", 0),
        within: get("messiness_inner", 0),
        center: get("messiness_center", false),
      },
      multiplier: {
        value: get("garbagemultiplier", 1),
        increase: get("garbageincrease", 0.008),
        marginTime: get("garbagemargin", 10800),
      },
      specialBonus: get("garbagespecialbonus", false),
      openerPhase: get("openerphase", 0),
      seed,
      rounding: get("roundmode", "down"),
    },
    gravity: { value: get("g", 0.02), increase: get("gincrease", 0), marginTime: get("gmargin", 0) },
    handling: {
      arr: hand("arr", 0),
      das: hand("das", 6),
      dcd: hand("dcd", 0),
      sdf: hand("sdf", 41),
      safelock: hand("safelock", false),
      cancel: hand("cancel", false),
      may20g: hand("may20g", true),
      irs: hand("irs", "tap"),
      ihs: hand("ihs", "tap"),
    },
    b2b: {
      chaining: !charging,
      charging: charging && { at: get("b2bcharge_at", 4), base: get("b2bcharge_base", 3) },
    },
    pc: get("allclears", true) && { b2b: get("allclear_b2b", 0), garbage: get("allclear_garbage", 0) },
    misc: {
      allowed: {
        hardDrop: get("allow_harddrop", true),
        spin180: get("allow180", true),
        hold: get("display_hold", true),
        // Whoever used these played another game than the one that counts.
        retry: false,
        undo: false,
      },
      infiniteHold: get("infinite_hold", false),
      movement: {
        infinite: get("infinite_movement", false),
        lockResets: get("lockresets", 15),
        lockTime: get("locktime", 30),
        may20G: get("gravitymay20g", true),
      },
      stride: get("stride", false),
      // Rules that changed over time go by the day it was played.
      date: new Date(playedAt || "2026-12-01"),
    },
    ...(game.opponents.length && {
      multiplayer: { opponents: game.opponents, passthrough: get("passthrough", "zero") },
    }),
  };
  // The file may name a rule the engine has no type for; `playable` ruled those out.
  return config as EngineInitializeParams;
}

const typeOf = (mino: string) => mino.toUpperCase() as Tetromino;

/** A 40 line run never starts with S, Z or O: those go to the back of the first bag. */
function skipHardStart(engine: Engine) {
  const bag = [engine.falling.symbol, ...engine.queue.slice(0, 6)];
  const first = bag.findIndex((mino) => !["s", "z", "o"].includes(mino));
  if (first < 1) return;
  const order = [...bag.slice(first), ...bag.slice(0, first)];
  engine.queue.splice(0, 6, ...order.slice(1));
  engine.initiatePiece(order[0]);
}

function boardOf(engine: Engine): Board {
  const board = emptyBoard();
  for (const [y, row] of engine.board.state.entries())
    for (const [x, tile] of row.entries())
      if (tile && board[y]) board[y][x] = (tile.mino === "gb" ? "X" : typeOf(tile.mino)) as Cell;
  return board;
}

/** The falling piece as this app names it, from the cells it fills. */
function pieceOf({ falling }: Engine): Piece {
  const filled = falling.absoluteBlocks.map(([x, y]) => [x, Math.floor(y)]);
  const low = (points: readonly (readonly number[])[], axis: 0 | 1) =>
    Math.min(...points.map((point) => point[axis]));
  const piece: Piece = { type: typeOf(falling.symbol), x: 0, y: 0, rotation: falling.rotation as Rotation };
  const own = cells(piece);
  return { ...piece, x: low(filled, 0) - low(own, 0), y: low(filled, 1) - low(own, 1) };
}

const SPINS: Record<LockRes["spin"], Spin> = { none: null, mini: "mini", normal: "full" };
const total = (parts: readonly number[]) => parts.reduce((a, b) => a + b, 0);

/** Events by frame, with an empty frame at the end so the last one plays out. */
function byFrame(events: readonly ReplayEvent[]): ReplayEvent[][] {
  const frames: ReplayEvent[][] = Array.from({ length: events.at(-1)!.frame + 2 }, () => []);
  for (const event of events) frames[event.frame].push(event);
  return frames;
}

const packetId = (sender: unknown, number: unknown) => `${sender}:${number}`;

/** The frame each attack was confirmed at; only then does its delay begin. */
function confirmations(events: readonly ReplayEvent[]) {
  const at = new Map<string, number>();
  for (const { frame, type, data } of events) {
    if (type !== "ige") continue;
    const { type: step, data: packet } = data as { type?: string; data?: Record<string, unknown> };
    if (step === "interaction_confirm" && packet?.type === "garbage")
      at.set(packetId(packet.gameid, packet.iid), frame);
  }
  return at;
}

type Played = {
  turns: ReplayTurn[];
  /** The player held once more before the game was over. */
  heldLast: boolean;
  /** The board at the end. */
  board: Board;
};

function play(game: ReplayGame, playedAt: string): Played {
  const get = option(game);
  const engine = new Engine(engineConfig(game, playedAt));
  if (get("no_szo", false)) skipHardStart(engine);
  const speed = get("garbagespeed", 20);
  const confirmedAt = confirmations(game.events);
  const end = game.events.at(-1)!.frame;
  const goal = game.options.objective_type === "lines" ? get("objective_count", 40) : undefined;
  const rules = {
    canHold: true,
    openerPhase: get("openerphase", 0),
    garbageCap: get("garbagecap", 8),
    ramp: {
      garbageMultiplier: get("garbagemultiplier", 1),
      garbageIncrease: get("garbageincrease", 0.008),
      garbageMarginMs: get("garbagemargin", 10800) * FRAME_MS,
    },
  };
  const turns: ReplayTurn[] = [];
  let lines = 0;
  let received = 0;
  // Keys since the last lock, but for those of this frame.
  let keys = 0;

  /** What the player sees when `current` comes, with `coming` after it. */
  const turn = (current: Mino, coming: Mino[], placed: number) => {
    const hold = engine.held ? typeOf(engine.held) : null;
    const dealt = placed + 1 + Number(hold !== null) + PREVIEWS;
    const rest = coming.slice(PREVIEWS, PREVIEWS + TYPES.length - (dealt % TYPES.length)).map(typeOf);
    return {
      board: boardOf(engine),
      current: typeOf(current),
      hold,
      queue: coming.slice(0, PREVIEWS).map(typeOf),
      unseen: TYPES.filter((type) => rest.includes(type)),
      b2b: engine.stats.b2b,
      combo: engine.stats.combo,
      // Copies, since the engine keeps changing its own.
      waiting: engine.garbageQueue.queue.map((packet) => ({ ...packet })),
      held: false,
    };
  };
  let now = turn(engine.falling.symbol, engine.queue.slice(), 0);
  // Set between the lock of a piece and the report of it: a key that is still
  // down can hold the next piece in that time.
  let next: typeof now | null = null;
  let landing: Piece | null = null;
  engine.events.on("garbage.receive", ({ amount }) => {
    if (++received > MAX_ATTACKS) throw new Error("Too much garbage");
    // None is left when an attack on its way out cancelled it.
    if (amount > 0) now.waiting.push({ ...engine.garbageQueue.queue.at(-1)! });
  });
  engine.events.on("falling.new", ({ isHold }) => {
    if (isHold) (next ?? now).held = true;
  });
  engine.events.on("falling.lock.pre", () => {
    landing = pieceOf(engine);
    next = turn(engine.queue[0], engine.queue.slice(1), turns.length + 1);
  });
  engine.events.on("falling.lock", (lock) => {
    if (turns.length === MAX_PIECES) throw new Error("Too many pieces");
    const { waiting, held, ...seen } = now;
    // A piece that locks by itself does so at the end of a frame, before the next one counts.
    const dropped = lock.keysPresses.at(-1) === "hardDrop";
    const lockedAt = (dropped ? engine.frame : engine.frame - 1) * FRAME_MS;
    // One the round ended before is not ready until after that.
    const incoming = waiting.map(({ amount, gameid, cid }): Incoming => ({
      lines: amount,
      readyAt: ((confirmedAt.get(packetId(gameid, cid)) ?? end) + speed) * FRAME_MS,
    }));
    const view: PlayerView = {
      ...seen,
      ...rules,
      incoming,
      lockedAt,
      pieces: turns.length,
      ...(goal !== undefined && { ends: { lines: goal - lines } }),
    };
    keys += lock.keysPresses.length;
    const placement: Placement = {
      index: turns.length,
      type: landing!.type,
      landing: landing!,
      atMs: lockedAt,
      keys,
      // The fewest it could take is not worked out here.
      optimalKeys: keys,
      cleared: lock.lines,
      garbageCleared: lock.garbageCleared,
      spin: SPINS[lock.spin],
      attack: total(lock.rawGarbage),
      b2b: lock.stats.b2b,
      combo: lock.stats.combo,
      held,
      ...(lock.lines > 0 && engine.board.perfectClear && { allClear: true as const }),
    };
    turns.push({ view, placement });
    lines += lock.lines;
    keys = 0;
    now = next!;
    next = null;
  });
  const frames = byFrame(game.events);
  while (engine.frame < frames.length && !engine.toppedOut) {
    const { keys: left } = engine.tick(frames[engine.frame] as Parameters<Engine["tick"]>[0]);
    keys += left.length; // On its own line: a lock during the tick sets `keys` back.
  }
  return { turns, heldLast: now.held, board: boardOf(engine) };
}

/** Whether a round ended on the board in its file, for files that have it, top row first. */
function endsOn(board: Board, events: readonly ReplayEvent[]): boolean {
  const stored = (events.at(-1)!.data as { game?: { board?: unknown } } | undefined)?.game?.board;
  if (!Array.isArray(stored)) return true;
  const rows = [...stored].reverse() as unknown[][];
  return board.every((row, y) => row.every((cell, x) => Boolean(rows[y]?.[x]) === (cell !== null)));
}

const CLEARS = [/singles$/, /doubles$/, /triples$/, /quads$/];

/** Whether the turns add up to what TETR.IO counted when it was played. */
function matches({ stats, won, opponents, events }: ReplayGame, { turns, heldLast, board }: Played) {
  const placements = turns.map((t) => t.placement);
  const sum = (of: (placement: Placement) => number) => total(placements.map(of));
  const garbage = (stats?.garbage ?? {}) as Record<string, unknown>;
  const clears = Object.entries((stats?.clears ?? {}) as Record<string, number>);
  const pairs = [
    [stats?.piecesplaced, turns.length],
    [stats?.lines, sum((p) => p.cleared)],
    [stats?.holds, sum((p) => Number(p.held)) + Number(heldLast)],
    // With and without a spin together, as a file has those apart.
    ...CLEARS.map((name, i) => [
      total(clears.filter(([kind]) => name.test(kind)).map(([, count]) => count)),
      sum((p) => Number(p.cleared === i + 1)),
    ]),
    // Solo runs count no attack.
    ...(won !== null || opponents.length
      ? [[garbage.attack, sum((p) => p.attack)], [garbage.cleared, sum((p) => p.garbageCleared)]]
      : []),
  ];
  return pairs.every(([counted, found]) => counted === found) && endsOn(board, events);
}

const NOT_EXACT = "This one could not be replayed exactly, so the coach leaves it out.";

/** Every turn of a game, or why there are none to judge. */
export function playGame(
  game: ReplayGame,
  { mode, playedAt }: Pick<ReplayFile, "mode" | "playedAt">,
): PlayedGame | { error: string } {
  const error = playable(game, mode);
  if (error) return { error };
  try {
    const played = play(game, playedAt);
    return matches(game, played) ? { turns: played.turns } : { error: NOT_EXACT };
  } catch {
    return { error: NOT_EXACT };
  }
}
