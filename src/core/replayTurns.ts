// Plays a TETR.IO replay again, frame by frame, and lists every turn the way
// the coach needs it: what the player could see, and where the piece went.
//
// The engine is Triangle.js (@haelp/teto, MIT). How a replay's options become
// its settings follows its own replay test, and the 40 line start rule follows
// Afterline (MIT). Both licences are in public/third-party-licenses.txt.
import { Engine } from "@haelp/teto/engine";
import type { EngineInitializeParams, LockRes, Mino } from "@haelp/teto/engine";
import { attackFor } from "./attack";
import type { Spin } from "./attack";
import { cells, emptyBoard, TYPES } from "./board";
import type { Board, Cell, Piece, Rotation, Tetromino } from "./board";
import type { Placement } from "./game";
import type { Incoming } from "./incoming";
import type { PlayerView } from "./playerView";
import type { ReplayEvent, ReplayFile, ReplayGame } from "./replayFile";
import { extraKeys } from "./replayFinesse";
import { isMatch, playable, rulesFor } from "./replayRules";

export type ReplayTurn = {
  view: PlayerView;
  placement: Placement;
  /** Garbage lines on their way when the piece came; the view also has those that came during it. */
  facing: number;
};
export type PlayedGame = {
  turns: ReplayTurn[];
  /** The next pieces when the last one locked, further than anybody could see. */
  after: Tetromino[];
};

const FRAME_MS = 1000 / 60;
const PREVIEWS = 5;
// Far more than any real round has: the most in 300 league matches is 771 pieces and 165 attacks.
const MAX_PIECES = 5000;
const MAX_ATTACKS = 1000;
/** Attacks on their way at a lock, for all locks together; a real round has 46 on average. */
const MAX_WAITING = 20_000;

/** `playable` has made sure that the game has these rules, so the file is not asked again. */
function engineConfig(game: ReplayGame, playedAt: string): EngineInitializeParams {
  const rules = rulesFor(game);
  const { seed, stride } = game.options;
  const config = {
    board: { width: rules.boardwidth, height: rules.boardheight, buffer: 20 },
    kickTable: rules.kickset,
    options: {
      comboTable: rules.combotable, spinBonuses: rules.spinbonuses, clutch: rules.clutch, stock: 0,
      garbageBlocking: rules.garbageblocking, garbageTargetBonus: rules.garbagetargetbonus,
    },
    // Enough to look past the previews to the end of the bag.
    queue: { minLength: 21, seed, type: rules.bagtype },
    garbage: {
      bombs: rules.usebombs, seed, rounding: rules.roundmode,
      specialBonus: rules.garbagespecialbonus, openerPhase: rules.openerphase,
      cap: {
        value: rules.garbagecap, max: rules.garbagecapmax, absolute: rules.garbageabsolutecap,
        increase: rules.garbagecapincrease, marginTime: 0,
      },
      boardWidth: rules.boardwidth,
      garbage: { speed: rules.garbagespeed, holeSize: rules.garbageholesize },
      messiness: {
        change: rules.messiness_change, within: rules.messiness_inner, timeout: rules.messiness_timeout,
        nosame: rules.messiness_nosame, center: rules.messiness_center,
      },
      multiplier: { value: rules.garbagemultiplier, increase: rules.garbageincrease, marginTime: rules.garbagemargin },
    },
    gravity: { value: rules.g, increase: rules.gincrease, marginTime: rules.gmargin },
    handling: game.handling,
    b2b: { chaining: false, charging: { at: rules.b2bcharge_at, base: rules.b2bcharge_base } },
    pc: { b2b: rules.allclear_b2b, garbage: rules.allclear_garbage },
    misc: {
      // Whoever used retry or undo played another game than the one that counts.
      allowed: { hardDrop: true, spin180: true, hold: true, retry: false, undo: false },
      infiniteHold: false,
      movement: { infinite: false, may20G: true, lockResets: rules.lockresets, lockTime: rules.locktime },
      stride: stride === true,
      // Rules that changed over time go by the day it was played.
      date: new Date(playedAt || "2026-12-01"),
    },
    ...(game.opponents.length && { multiplayer: { opponents: game.opponents, passthrough: rules.passthrough } }),
  };
  return config as unknown as EngineInitializeParams;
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

const packetId = (sender: number, number: number) => `${sender}:${number}`;

/** The frame each attack was confirmed at; only then does its delay begin. */
function confirmations(events: readonly ReplayEvent[]) {
  const at = new Map<string, number>();
  for (const { frame, type, data } of events)
    if (type === "ige" && data.type === "interaction_confirm") at.set(packetId(data.data.gameid, data.data.iid), frame);
  return at;
}

type Played = PlayedGame & {
  /** The player held once more before the game was over. */
  heldLast: boolean;
  /** The board at the end. */
  board: Board;
  /** Lines sent, as TETR.IO counts them: with what a long round multiplies them by. */
  attack: number;
};

function play(game: ReplayGame, playedAt: string): Played {
  const engine = new Engine(engineConfig(game, playedAt));
  if (game.options.no_szo === true) skipHardStart(engine);
  const known = rulesFor(game);
  const confirmedAt = confirmations(game.events);
  const end = game.events.at(-1)!.frame;
  const goal = isMatch(game) ? undefined : (game.options.objective_count as number);
  const rules = {
    canHold: true,
    openerPhase: known.openerphase,
    garbageCap: known.garbagecap,
    ramp: {
      garbageMultiplier: known.garbagemultiplier,
      garbageIncrease: known.garbageincrease,
      garbageMarginMs: known.garbagemargin * FRAME_MS,
    },
  };
  const turns: ReplayTurn[] = [];
  let after: Tetromino[] = [];
  let lines = 0;
  let attack = 0;
  let received = 0;
  let copied = 0;
  let over = false;
  // Keys since the last lock, but for those of this frame.
  let keys: string[] = [];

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
      facing: total(engine.garbageQueue.queue.map(({ amount }) => amount)),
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
    // TETR.IO does not count a hold that ends the round, because the piece has no room.
    if (isHold && !engine.toppedOut) (next ?? now).held = true;
  });
  engine.events.on("falling.lock.pre", () => {
    landing = pieceOf(engine);
    after = engine.queue.slice().map(typeOf);
    next = turn(engine.queue[0], engine.queue.slice(1), turns.length + 1);
  });
  engine.events.on("falling.lock", (lock) => {
    if (over || turns.length === MAX_PIECES) throw new Error("Pieces after the end, or too many");
    if ((copied += now.waiting.length) > MAX_WAITING) throw new Error("Too much garbage");
    const { waiting, held, facing, ...seen } = now;
    // A piece that locks by itself does so at the end of a frame, before the next one counts.
    const dropped = lock.keysPresses.at(-1) === "hardDrop";
    const lockedAt = (dropped ? engine.frame : engine.frame - 1) * FRAME_MS;
    // One the round ended before is not ready until after that.
    const incoming = waiting.map(({ amount, gameid, cid }): Incoming => ({
      lines: amount,
      readyAt: ((confirmedAt.get(packetId(gameid, cid)) ?? end) + known.garbagespeed) * FRAME_MS,
    }));
    const view: PlayerView = {
      ...seen,
      ...rules,
      incoming,
      lockedAt,
      pieces: turns.length,
      ...(goal !== undefined && { ends: { lines: goal - lines } }),
    };
    keys.push(...lock.keysPresses);
    const spin = SPINS[lock.spin];
    const allClear = lock.lines > 0 && engine.board.perfectClear;
    const { b2b, combo } = view;
    const placement: Placement = {
      index: turns.length,
      type: landing!.type,
      landing: landing!,
      atMs: lockedAt,
      keys: keys.length,
      optimalKeys: keys.length - extraKeys(landing!, keys),
      cleared: lock.lines,
      garbageCleared: lock.garbageCleared,
      spin,
      attack: attackFor({ lines: lock.lines, spin, b2b, combo, garbageCleared: lock.garbageCleared > 0, allClear }).total,
      b2b: lock.stats.b2b,
      combo: lock.stats.combo,
      held,
      ...(allClear && { allClear }),
    };
    turns.push({ view, placement, facing });
    lines += lock.lines;
    attack += total(lock.rawGarbage);
    over = engine.toppedOut || (goal !== undefined && lines >= goal);
    keys = [];
    now = next!;
    next = null;
  });
  const frames = byFrame(game.events);
  while (engine.frame < frames.length && !engine.toppedOut) {
    const { keys: left } = engine.tick(frames[engine.frame] as Parameters<Engine["tick"]>[0]);
    keys.push(...left); // On its own line: a lock during the tick empties `keys`.
  }
  return { turns, after, heldLast: now.held, board: boardOf(engine), attack };
}

const CLEARS = ["singles", "doubles", "triples", "quads"];

/** Whether the turns add up to what TETR.IO counted when it was played. */
function matches(game: ReplayGame, { turns, heldLast, board, attack }: Played) {
  const { stats, endsOn } = game;
  const placements = turns.map((t) => t.placement);
  const sum = (of: (placement: Placement) => number) => total(placements.map(of));
  const garbage = (stats?.garbage ?? {}) as Record<string, unknown>;
  const clears = (stats?.clears ?? {}) as Record<string, unknown>;
  // With and without a spin together, as a file has those apart.
  const counted = (kind: string) =>
    total(["", "tspin", "minitspin"].map((spin) => clears[spin + kind]).filter((n) => typeof n === "number"));
  const pairs = [
    [stats?.piecesplaced, turns.length],
    [stats?.lines, sum((p) => p.cleared)],
    [stats?.holds, sum((p) => Number(p.held)) + Number(heldLast)],
    ...CLEARS.map((kind, i) => [counted(kind), sum((p) => Number(p.cleared === i + 1))]),
    // Solo runs count no attack.
    ...(isMatch(game) ? [[garbage.attack, attack], [garbage.cleared, sum((p) => p.garbageCleared)]] : []),
  ];
  const sameBoard = !endsOn || board.every((row, y) => row.every((cell, x) => Boolean(endsOn[y]?.[x]) === (cell !== null)));
  return sameBoard && pairs.every(([said, found]) => said === found);
}

const NOT_EXACT = "This one could not be replayed exactly, so the coach leaves it out.";

/** Every turn of a game, or why there are none to judge. */
export function playGame(
  game: ReplayGame,
  file: Pick<ReplayFile, "mode" | "playedAt">,
): PlayedGame | { error: string } {
  const error = playable(game, file);
  if (error) return { error };
  try {
    const played = play(game, file.playedAt);
    return matches(game, played) ? { turns: played.turns, after: played.after } : { error: NOT_EXACT };
  } catch {
    return { error: NOT_EXACT };
  }
}
