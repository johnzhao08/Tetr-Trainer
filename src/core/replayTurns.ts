// Plays a TETR.IO replay again, frame by frame, and lists every turn the way
// the coach needs it: what the player could see, and where the piece went.
//
// The engine is Triangle.js (@haelp/teto, MIT). How a replay's options become
// its settings follows its own replay test, and the 40 line start rule follows
// Afterline (MIT). Both licences are in public/third-party-licenses.txt.
import { Engine } from "@haelp/teto/engine";
import type { EngineInitializeParams, LockRes, Mino } from "@haelp/teto/engine";
import type { Spin } from "./attack";
import { cells, emptyBoard } from "./board";
import type { Board, Cell, Piece, Rotation, Tetromino } from "./board";
import type { Placement } from "./game";
import type { Incoming } from "./incoming";
import { unseenAfter } from "./playerView";
import type { PlayerView } from "./playerView";
import { playable } from "./replayFile";
import type { ReplayEvent, ReplayFile, ReplayGame } from "./replayFile";

export type ReplayTurn = { view: PlayerView; placement: Placement };
export type PlayedGame = { turns: ReplayTurn[] };

const FRAME_MS = 1000 / 60;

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
    queue: { minLength: 10, seed, type: get("bagtype", "7-bag") },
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
        retry: get("can_retry", false),
        undo: get("can_undo", false),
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

/** Every turn, and whether the player held once more before the game was over. */
function play(game: ReplayGame, playedAt: string): { turns: ReplayTurn[]; heldLast: boolean } {
  const get = option(game);
  const engine = new Engine(engineConfig(game, playedAt));
  if (get("no_szo", false)) skipHardStart(engine);
  const speed = get("garbagespeed", 20);
  const previews = get("nextcount", 5);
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
  const placed: { type: Tetromino; held: boolean }[] = [];
  let lines = 0;

  // Copies, since the engine keeps changing its own.
  const waiting = () => engine.garbageQueue.queue.map((packet) => ({ ...packet }));
  const turn = (current: Mino, queue: Mino[]) => ({
    board: boardOf(engine),
    current: typeOf(current),
    hold: engine.held ? typeOf(engine.held) : null,
    queue: queue.slice(0, previews).map(typeOf),
    b2b: engine.stats.b2b,
    combo: engine.stats.combo,
    waiting: waiting(),
    held: false,
  });
  let now = turn(engine.falling.symbol, engine.queue.slice());
  // Set between the lock of a piece and the report of it: a key that is still
  // down can hold the next piece in that time.
  let next: typeof now | null = null;
  let landing: Piece | null = null;
  const refresh = () => {
    now.waiting = waiting();
  };
  engine.events.on("garbage.receive", refresh);
  engine.events.on("garbage.confirm", refresh);
  engine.events.on("falling.new", ({ isHold }) => {
    if (isHold) (next ?? now).held = true;
  });
  engine.events.on("falling.lock.pre", () => {
    landing = pieceOf(engine);
    next = turn(engine.queue[0], engine.queue.slice(1));
  });
  engine.events.on("falling.lock", (lock) => {
    const { waiting: packets, held, ...seen } = now;
    const lockedAt = engine.frame * FRAME_MS;
    // One the round ended before is not ready until after that.
    const incoming = packets.map(({ amount, gameid, cid }): Incoming => ({
      lines: amount,
      readyAt: ((confirmedAt.get(packetId(gameid, cid)) ?? end) + speed) * FRAME_MS,
    }));
    const view: PlayerView = {
      ...seen,
      ...rules,
      unseen: unseenAfter(placed, seen.current, seen.hold, seen.queue),
      incoming,
      lockedAt,
      pieces: turns.length,
      ...(goal !== undefined && { ends: { lines: goal - lines } }),
    };
    const placement: Placement = {
      index: turns.length,
      type: landing!.type,
      landing: landing!,
      atMs: lockedAt,
      keys: lock.keysPresses.length,
      optimalKeys: 0,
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
    placed.push({ type: placement.type, held });
    lines += lock.lines;
    now = next!;
    next = null;
  });
  const frames = byFrame(game.events);
  while (engine.frame < frames.length && !engine.toppedOut)
    engine.tick(frames[engine.frame] as Parameters<Engine["tick"]>[0]);
  return { turns, heldLast: now.held };
}

/** Whether the turns add up to what TETR.IO counted when it was played. */
function matches({ stats, opponents }: ReplayGame, { turns, heldLast }: ReturnType<typeof play>) {
  const sum = (of: (placement: Placement) => number) => total(turns.map((t) => of(t.placement)));
  const garbage = (stats?.garbage ?? {}) as Record<string, unknown>;
  const pairs = [
    [stats?.piecesplaced, turns.length],
    [stats?.lines, sum((p) => p.cleared)],
    [stats?.holds, sum((p) => Number(p.held)) + Number(heldLast)],
    // Solo runs count no attack.
    ...(opponents.length
      ? [[garbage.attack, sum((p) => p.attack)], [garbage.cleared, sum((p) => p.garbageCleared)]]
      : []),
  ];
  return pairs.every(([counted, found]) => counted === found);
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
