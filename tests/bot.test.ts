import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptyBoard, spawn, TYPES } from "../src/core/board";
import type { Piece } from "../src/core/board";
import { Bot, BOT_LEVELS, botLabel, botPending, boardRows, planMove } from "../src/core/bot";
import type { BotState } from "../src/core/bot";
import { calibrateBot, calibrateDrill } from "../src/core/calibrate";
import { STAGES } from "../src/core/curriculum";
import type { Rank } from "../src/core/curriculum";
import { DrillSession } from "../src/core/drillSession";
import { constraintLines } from "../src/core/drillView";
import { Game } from "../src/core/game";
import { FLAT_RAMP, LEAGUE_GARBAGE_DELAY_MS, LEAGUE_PRESSURE } from "../src/core/incoming";
import {
  emptyProgress,
  exportProgress,
  FREEPLAY_ID,
  loadProgress,
  PROGRESS_KEY,
  recordSession,
} from "../src/core/progress";
import type { Progress } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";
import { findPlacements } from "../src/core/spins";
import { VersusInfo } from "../src/ui/DrillHud";
import { bestBatchMs } from "./support/timing";

const RANKS = Object.keys(BOT_LEVELS) as Rank[];
const make = (rank: Rank, seed = 1, pps = 2) => new Bot({ seed, pps, rank });
const run = (b: Bot, pieces: number) => {
  for (let i = 0; i < pieces && b.state.alive; i++) b.advance(1000 / b.config.pps);
  return b;
};
const drop = (g: Game) => {
  g.keyDown("hardDrop");
  g.keyUp("hardDrop");
};
/** Plan tickets are never reused, so two timelines differ only in them. */
const noTicket = (s: BotState) => ({ ...s, plan: s.plan && { ...s.plan, ticket: 0 } });
/** Make the bot's next placement `piece`, as if a worker had chosen it. */
const force = (b: Pick<Bot, "planAsk" | "offer">, piece: Piece) =>
  b.offer(b.planAsk()!.ticket, { piece, held: false, spin: null });

describe("bot play", () => {
  it("is deterministic per seed", () => {
    const [a, b, c] = [5, 5, 6].map((seed) => run(make("S", seed), 10));
    expect(a.state).toEqual(b.state);
    expect(a.state.board).not.toEqual(c.state.board);
  });
  it("places pieces at its target PPS on the game clock", () => {
    const b = make("B", 1, 2.5);
    b.advance(399);
    expect(b.state.pieces).toBe(0);
    b.advance(1);
    expect(b.state.pieces).toBe(1);
    const frames = make("B", 1, 2.5);
    for (let i = 0; i < 240; i++) frames.advance(1000 / 60);
    expect(frames.state.pieces).toBe(10);
  });
  // D to X differ only in noise, so the two ends stand for the rest. X+ thinks
  // five times as long, so its game is short.
  it("stays alive on a quiet board, and sends more at a higher rank", () => {
    const attack = { D: 0, X: 0 };
    let chain = 0;
    for (const rank of ["D", "X"] as const)
      for (const seed of [1, 2, 3]) {
        const b = make(rank, seed);
        for (let i = 0; i < 30; i++) {
          run(b, 1);
          if (rank === "X") chain = Math.max(chain, b.state.b2b);
        }
        expect([b.state.pieces, b.state.alive], `${rank} ${seed}`).toEqual([30, true]);
        attack[rank] += b.state.attack / 90;
      }
    // Measured: 0.60 and 0.10 attack per piece, and a chain of 4.
    expect(attack.X).toBeGreaterThan(0.4);
    expect(attack.D).toBeLessThan(attack.X / 2);
    expect(chain).toBeGreaterThanOrEqual(3);
    const top = run(make("X+"), 10).state;
    expect([top.pieces, top.alive]).toEqual([10, true]);
  }, 90000); // About 10 s alone; the rest is room for a busy machine.
  it("finds the quad by itself", () => {
    const b = quadReadyBot();
    b.replan(); // Drops the move the helper forced.
    b.advance(1000);
    expect(b.state.board[0].filter(Boolean)).toHaveLength(1);
    expect(b.state.attack).toBe(4);
  });
  it("cancels incoming garbage with its own attack", () => {
    const b = quadReadyBot();
    b.receive(3);
    expect(botPending(b.state)).toBe(3);
    const sent = b.advance(1000);
    expect(b.state.board[0].filter(Boolean)).toHaveLength(1);
    expect(botPending(b.state)).toBe(0);
    expect(sent).toEqual([{ lines: 1, at: 1000 }]);
  });
  it("digs garbage it receives when it cannot clear", () => {
    const b = make("X", 2, 1);
    b.receive(2);
    const rows = [];
    for (let i = 0; i < 20; i++) rows.push(run(b, 1).state.board.filter((r) => r.includes("X")).length);
    // Both lines land under the stack, and later pieces dig into them.
    expect([Math.max(...rows), botPending(b.state)]).toEqual([2, 0]);
    expect(rows.at(-1)).toBeLessThan(2);
  });
  it("lands garbage that is due at the very moment of its piece", () => {
    // Its 7th piece is due at 6250 ms, which 7000 / 1.12 misses by a hair.
    const b = make("X", 1, 1.12);
    b.advance(5917);
    b.receive(5, 5917);
    b.advance(6250 - 5917);
    expect([b.state.pieces, botPending(b.state)]).toEqual([7, 0]);
  });
  it("tops out under heavy garbage", () => {
    const b = make("B", 3, 1);
    for (let i = 0; i < 40 && b.state.alive; i++) {
      b.receive(8);
      b.advance(1000);
    }
    expect(b.state.alive).toBe(false);
    expect(b.advance(5000)).toEqual([]);
    expect(b.planAsk()).toBeNull();
  });
  it("decides within the time budget", { tags: "speed" }, () => {
    const ask = run(make("X", 9), 30).planAsk()!;
    for (const level of RANKS) {
      const at = { ...ask, state: { ...ask.state, level, noiseSeed: 1 } };
      planMove(at);
      const ms = bestBatchMs(() => planMove(at), 5);
      console.log(`planMove ${level}: ${ms.toFixed(1)} ms`);
      // About 50 ms alone, up to 60 on a busy machine. X+ needs the worker.
      if (level !== "X+") expect(ms, level).toBeLessThan(100);
    }
  });
  it("renders its board as MiniBoard rows", () => {
    const board = emptyBoard();
    board[0][0] = "T";
    const rows = boardRows(board);
    expect(rows).toHaveLength(20);
    expect(rows[19].startsWith("T.")).toBe(true);
  });
});

/** A 4-deep well on the right and the next move set to the vertical I quad. */
function quadReadyBot(rules?: ConstructorParameters<typeof Bot>[1]) {
  const b = new Bot({ seed: 1, pps: 1, rank: "X" }, rules);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 9; x++) b.state.board[y][x] = "J";
  // A stray block above keeps the quad from being an all clear.
  b.state.board[4][0] = "J";
  b.state.bag = ["I", "O", "O", "O", "O", "O", "O", "O"];
  force(b, findPlacements(b.state.board, "I").find((p) => p.lines === 4)!.piece);
  return b;
}

describe("planning ahead", () => {
  it("plans from exactly what the bot's seat sees", () => {
    const b = run(make("S", 3), 9);
    const { search } = b.planAsk()!.state;
    const { bag, hold, b2b, combo, nextAt, pieces } = b.state;
    expect(search.current).toBe(bag[0]);
    expect(search.queue).toEqual(bag.slice(1, 6));
    expect(search).toMatchObject({ hold, b2b, combo, pieces, lockAt: nextAt, msPerPiece: 500 });
    expect(nextAt).toBeCloseTo(b.state.clock + 500, 6);
    const rest = (bag.length - 6) % 7;
    expect(search.unseen).toEqual(
      rest ? TYPES.filter((t) => bag.slice(6, 6 + rest).includes(t)) : TYPES,
    );
    expect(structuredClone(b.planAsk())).toEqual(b.planAsk());
  });
  it("knows how the garbage multiplier rises", () => {
    const g = new Game(1, defaultSettings(), { ...LEAGUE_PRESSURE, bot: { seed: 1, pps: 1, rank: "D" } });
    const { garbageMultiplier, garbageIncrease, garbageMarginMs } = LEAGUE_PRESSURE;
    expect(g.planner!.planAsk()!.state.search.ramp)
      .toEqual({ garbageMultiplier, garbageIncrease, garbageMarginMs });
  });
  it("does not see garbage sent after its last placement", () => {
    const b = run(make("S", 3), 5);
    const before = structuredClone(b.planAsk());
    // Still on its way at the next placement, 500 ms later.
    b.receive(4, b.state.clock + 1000);
    expect(b.planAsk()).toEqual(before);
    b.advance(500);
    expect(b.planAsk()!.state.search.incoming).toMatchObject([{ lines: 4 }]);
  });
  it("gives the same game whether a plan was offered or worked out on the spot", () => {
    const self = make("B", 8);
    const offered = make("B", 8);
    for (let i = 0; i < 30; i++) {
      const ask = offered.planAsk()!;
      offered.offer(ask.ticket, planMove(structuredClone(ask)));
      expect(offered.planAsk()).toBeNull();
      for (const b of [self, offered]) {
        if (i % 7 === 3) b.receive(2);
        b.advance(500);
      }
      expect(offered.state).toEqual(self.state);
    }
    expect(self.state.pieces).toBe(30);
  });
  it("lands garbage and scales attack at the planned time, not the frame's", () => {
    // Two lines that are ready exactly when the fourth piece is due.
    const [whole, frames] = [make("X", 1, 4), make("X", 1, 4)];
    whole.advance(700);
    for (let i = 0; i < 42; i++) frames.advance(1000 / 60);
    for (const b of [whole, frames]) b.receive(2, 1000 - LEAGUE_GARBAGE_DELAY_MS);
    whole.advance(300);
    for (let i = 0; i < 18; i++) frames.advance(1000 / 60);
    expect([frames.state.pieces, botPending(frames.state)]).toEqual([4, 0]);
    expect(frames.state).toEqual(whole.state);
    // Due at 1000 ms, where the multiplier is 2. The frame may end later.
    const late = quadReadyBot({ ...FLAT_RAMP, garbageIncrease: 1, garbageCap: 8,
      garbageMessiness: 0.3, openerPhase: 0 });
    expect(late.advance(1300)).toEqual([{ lines: 8, at: 1000 }]);
  });
  it("places before anything the player does later in the same frame", () => {
    // Due at 934.58 ms, between two frames.
    const g = new Game(1, defaultSettings(), { bot: { seed: 1, pps: 1.07, rank: "B" } });
    for (let i = 0; i < 56; i++) g.tick(1000 / 60);
    expect(g.state.bot!.pieces).toBe(0);
    g.tick(940 - 56000 / 60);
    // An all clear at 940 ms.
    g.state.board[0] = g.state.board[0].map((_, x) => (x > 2 && x < 7 ? null : "J"));
    g.state.active = spawn("I");
    drop(g);
    expect(g.state.stats.sent).toBeGreaterThan(3);
    expect(g.state.bot!.pieces).toBe(1);
    expect(g.planner!.planAsk()!.state.search.incoming).toEqual([]);
    expect(botPending(g.state.bot!)).toBe(g.state.stats.sent);
  });
  it("sends its attack at its own time, not at the end of the frame", () => {
    const g = new Game(1, defaultSettings(), { bot: { seed: 1, pps: 1.07, rank: "X" } });
    const { board, bag } = quadReadyBot().state;
    Object.assign(g.state.bot!, { board, bag });
    force(g.planner!, findPlacements(board, "I").find((p) => p.lines === 4)!.piece);
    g.tick(1000);
    expect(g.state.incoming).toEqual([
      { lines: 4, readyAt: 1000 / 1.07 + LEAGUE_GARBAGE_DELAY_MS },
    ]);
  });
  it("meets its deadlines exactly, however many came before", () => {
    // The sixth piece at 3 per second is due at 2000 ms, when these can land.
    const b = make("X", 1, 3);
    b.advance(1700);
    b.receive(5, 1667);
    b.state.combo = -1;
    b.state.board = emptyBoard(); // So the sixth piece clears nothing.
    b.replan();
    b.advance(300);
    expect([b.state.pieces, b.state.clock, botPending(b.state)]).toEqual([6, 2000, 0]);
  });
  it("plans again when the garbage rules change, and after undoing that", () => {
    const g = new Game(1, defaultSettings(), { bot: { seed: 4, pps: 3, rank: "B" } });
    const plan = () => g.planner!.planAsk()!;
    drop(g);
    const old = plan();
    g.setOptions({ gravity: 0.02 });
    expect(plan()).toEqual(old); // Not a garbage rule.
    g.planner!.offer(old.ticket, planMove(old));
    g.setOptions({ garbageCap: 2, openerPhase: 14, garbageMultiplier: 2 });
    const fresh = plan();
    expect(fresh.ticket).toBeGreaterThan(old.ticket);
    const { search, ...rest } = old.state;
    expect(fresh.state).toEqual({ ...rest, search: { ...search, garbageCap: 2,
      openerPhase: 14, ramp: { ...search.ramp, garbageMultiplier: 2 } } });
    // Undo brings back the older plan, but not the older rules.
    g.undo();
    expect(plan().state.search).toMatchObject({ garbageCap: 2, openerPhase: 14 });
  });
  it("draws no noise at noise 0", () => {
    const x = make("X", 4);
    const rng = x.state.rng;
    x.replan();
    expect(x.state.rng).toBe(rng);
    const ask = x.planAsk()!;
    const reseeded = { ...ask, state: { ...ask.state, noiseSeed: 99 } };
    expect(planMove(reseeded)).toEqual(planMove(ask));
    const d = make("D", 4);
    const before = d.state.rng;
    d.replan();
    expect(d.state.rng).not.toBe(before);
  });
  it("ignores an answer for a future that undo or restart dropped", () => {
    const g = new Game(1, defaultSettings(), { bot: { seed: 4, pps: 3, rank: "B" } });
    const planner = () => g.planner!;
    g.tick(1000);
    drop(g);
    g.tick(1000);
    const dropped = planner().planAsk()!;
    g.undo();
    g.tick(1000);
    const replayed = planner().planAsk()!;
    expect(replayed.state).toEqual(dropped.state);
    expect(replayed.ticket).not.toBe(dropped.ticket);
    planner().offer(dropped.ticket, planMove(dropped));
    expect(planner().planAsk()).toEqual(replayed);
    g.restart(2);
    const fresh = planner().planAsk()!;
    expect(fresh.ticket).toBeGreaterThan(replayed.ticket);
    planner().offer(replayed.ticket, planMove(replayed));
    expect(planner().planAsk()).toEqual(fresh);
  });
});

describe("bot in a game", () => {
  const options = { ...LEAGUE_PRESSURE, bot: { seed: 4, pps: 3, rank: "S" } as const };
  it("sends garbage to the player", () => {
    const g = new Game(1, defaultSettings(), options);
    g.tick(10000);
    expect(g.state.bot!.attack).toBeGreaterThan(0);
    expect(g.pendingLines).toBeGreaterThan(0);
  });
  it("restores the plan on undo and replays the same future", () => {
    const g = new Game(1, defaultSettings(), { ...options, gravity: 0 });
    g.tick(1500);
    drop(g);
    g.tick(1000);
    const before = structuredClone(g.state.bot!);
    drop(g);
    g.tick(1500);
    const after = structuredClone(g.state.bot!);
    g.undo();
    expect(g.state.bot).toEqual(before);
    g.tick(1500);
    expect(noTicket(g.state.bot!)).toEqual(noTicket(after));
  });
  it("shows the bot, its rank and its speed to the HUD", () => {
    const g = new Game(1, defaultSettings(), options);
    g.tick(2000);
    const html = renderToStaticMarkup(createElement(VersusInfo, { state: g.state }));
    // Its board shows how high it is.
    expect(html).not.toContain('role="meter"');
    expect(html).toMatch(/B2B \d/);
    expect(html).toContain(`aria-label="Bot board, height ${g.state.bot!.height}"`);
    // Both classes, or the small size does not apply and it fills the column.
    expect(html).toContain('class="mini-board bot-board"');
    expect(html).toContain("Bot: plays like an S rank player at 3.0 pieces per second.");
  });
});

describe("calibrateBot", () => {
  const withGames = (games: { pps: number; app?: number }[]): Progress =>
    games.reduce(
      (p, g, i) =>
        recordSession(p, {
          id: `f${i}`,
          drillId: FREEPLAY_ID,
          endedAt: i + 1,
          durationMs: 60000,
          completed: true,
          metrics: g,
        }),
      emptyProgress(),
    );
  it("plays as a B rank player without saves", () => {
    expect(calibrateBot(emptyProgress(), 7)).toEqual({ seed: 7, pps: 1.07, rank: "B" });
  });
  it("takes the rank and 5 percent over the speed from recent freeplay", () => {
    const p = withGames([
      { pps: 1.5, app: 0.4 },
      { pps: 2.5, app: 0.4 },
    ]);
    expect(calibrateBot(p).pps).toBeCloseTo(2 * 1.05, 6);
    expect(calibrateBot(withGames([{ pps: 1.27, app: 0.38 }])).rank).toBe("A");
    expect(calibrateBot(withGames([{ pps: 3.5, app: 0.87 }])).rank).toBe("X+");
  });
  it("looks at the same ten games for speed and attack", () => {
    // The only APP is eleven games old, so there is none to go by.
    const games = [{ pps: 3.5, app: 0.95 }, ...Array(10).fill({ pps: 3.5 })];
    expect(calibrateBot(withGames(games)).rank).toBe("B");
    expect(calibrateBot(withGames(games.slice(0, 10))).rank).toBe("X+");
  });
  it("clamps absurd speeds", () => {
    expect(calibrateBot(withGames([{ pps: 20, app: 0.5 }])).pps).toBe(4);
  });
  it("still loads sessions saved before this bot", () => {
    const old = recordSession(withGames([{ pps: 1.6, app: 0.49 }]), {
      id: "s1",
      drillId: "spar",
      endedAt: 9,
      durationMs: 90000,
      completed: true,
      metrics: { win: 1, app: 0.4, pps: 1.2 },
    });
    const storage = { getItem: (k: string) => (k === PROGRESS_KEY ? exportProgress(old) : null) };
    const loaded = loadProgress(storage);
    expect(loaded).toEqual(old);
    expect(calibrateBot(loaded).rank).toBe("S");
  });
});

const sparDrill = () => STAGES.flatMap((s) => s.drills).find((d) => d.id === "spar")!;
const sparSession = () =>
  new DrillSession(calibrateDrill(sparDrill(), emptyProgress()), 7, defaultSettings());

describe("spar drill", () => {
  it("ends the moment the bot is out, before anything the player does later", () => {
    const s = sparSession();
    const { game } = s;
    game.state.bot!.board[21][3] = "X"; // Where the next I spawns.
    game.state.bot!.bag = ["I", "O", "O", "O", "O", "O", "O", "O"];
    const due = 1000 / game.state.bot!.pps;
    // The player's piece would lock in the same frame, a little later.
    s.tick(due + 5 - LEAGUE_PRESSURE.lockDelayMs!);
    s.keyDown("softDrop");
    expect(Math.ceil(due / (1000 / 60))).toBe(Math.ceil((due + 5) / (1000 / 60)));
    s.tick(1000);
    expect([s.status, s.endReason]).toEqual(["complete", "opponentKO"]);
    expect(game.state.pieces).toBe(0);
    expect(s.elapsedMs).toBeCloseTo(due, 6);
  });
  it("lets freeplay go on after the bot is out", () => {
    const g = new Game(1, defaultSettings(), { bot: { seed: 1, pps: 1.07, rank: "B" } });
    g.state.bot!.board[21][3] = "X";
    g.state.bot!.bag = ["I", "O", "O", "O", "O", "O", "O", "O"];
    g.tick(3000);
    expect([g.state.bot!.alive, g.elapsedMs]).toEqual([false, 3000]);
  });
  it("is in the pressure stage and asks for calibration", () => {
    expect(STAGES.find((s) => s.id === "pressure")!.drills).toContain(sparDrill());
    expect(sparDrill().calibrated).toBe(true);
  });
  it("ends in a win when the bot tops out", () => {
    const s = new DrillSession(sparDrill(), 7, defaultSettings());
    expect(s.game.state.bot).not.toBeNull();
    s.game.state.bot!.alive = false;
    s.tick(100);
    expect(s.status).toBe("complete");
    expect(s.endReason).toBe("opponentKO");
    expect(s.metrics()).toMatchObject({ win: 1, score: 1 });
  });
  it("loses when the player tops out first", () => {
    const s = new DrillSession(sparDrill(), 7, defaultSettings());
    for (let i = 0; i < 60 && s.status === "playing"; i++) {
      s.keyDown("hardDrop");
      s.keyUp("hardDrop");
    }
    expect(s.status).toBe("failed");
    expect(s.metrics()).toMatchObject({ win: 0 });
  });
});

describe("bot review fixes", () => {
  it("tops out on a blocked spawn instead of holding out of it", () => {
    const b = make("X", 1, 1);
    // (3,21) is an I spawn cell the O spawn does not use.
    b.state.board[21][3] = "X";
    b.state.bag = ["I", "O", "O", "O", "O", "O", "O", "O"];
    b.advance(1000);
    expect(b.state.alive).toBe(false);
    expect(b.state.pieces).toBe(0);
  });
  it("tops out when the next spawn is blocked, at that placement", () => {
    const b = make("X", 1, 1);
    // A shaft in columns 4-5, so the O can only land on the spawn cells.
    for (let y = 0; y < 24; y++)
      for (let x = 1; x < 10; x++)
        b.state.board[y][x] = (x !== 4 && x !== 5) || y < 20 ? "X" : null;
    b.state.bag = ["O", "O", "O", "O", "O", "O", "O", "O"];
    force(b, findPlacements(b.state.board, "O")[0].piece);
    b.advance(1000);
    expect(b.state.pieces).toBe(1);
    expect(b.state.alive).toBe(false);
  });
  it("lands player garbage 333 ms after it was sent, not after the bot frame", () => {
    const b = make("X", 1, 3);
    b.receive(4, 1);
    b.advance(1000 / 3);
    expect(botPending(b.state)).toBe(4);
    b.advance(1000 / 3);
    expect(botPending(b.state)).toBe(0);
  });
  it("cancels double in the opener phase and obeys the cap", () => {
    const setup = (openerPhase: number) => {
      const b = quadReadyBot({ ...FLAT_RAMP, openerPhase, garbageCap: 8, garbageMessiness: 0.3 });
      b.receive(7);
      return b;
    };
    const opener = setup(14);
    expect(opener.advance(1000)).toEqual([]);
    expect(botPending(opener.state)).toBe(0);
    const plain = setup(0);
    plain.advance(1000);
    expect(botPending(plain.state)).toBe(3);
    // A cap of 2 digs at most 2 rows per lock.
    const capped = new Bot(
      { seed: 2, pps: 1, rank: "X" },
      { ...FLAT_RAMP, openerPhase: 0, garbageMessiness: 0, garbageCap: 2 },
    );
    capped.receive(6, -1000);
    capped.advance(1000);
    expect(botPending(capped.state)).toBe(4);
  });
  it("shares the game's rules and picks one rival", () => {
    const g = new Game(1, defaultSettings(), {
      bot: { seed: 4, pps: 3, rank: "S" },
      opponent: { seed: 3, apm: 60 },
      openerPhase: 14,
    });
    expect(g.state.bot).not.toBeNull();
    expect(g.state.opponent).toBeNull();
    g.setOptions({ opponent: { seed: 5, apm: 60 } });
    g.restart(2);
    expect(g.state.opponent).toBeNull();
    g.setOptions({ bot: undefined });
    g.restart(3);
    expect(g.state.bot).toBeNull();
    expect(g.planner).toBeNull();
    expect(g.state.opponent).not.toBeNull();
  });
  it("derives the bot seed again on a drill restart", () => {
    const s = sparSession();
    const first = s.game.state.bot!.garbage.rng;
    s.restart(8);
    expect(s.game.state.bot!.garbage.rng).not.toBe(first);
  });
  it("times a knockout at the game clock, not the last player lock", () => {
    const s = sparSession();
    s.keyDown("hardDrop");
    s.keyUp("hardDrop");
    const lockMs = s.lockTimes[0];
    s.tick(500);
    s.game.state.bot!.board[21][4] = "X";
    s.tick(3000);
    expect(s.endReason).toBe("opponentKO");
    expect(s.metrics().timeMs).toBeCloseTo(s.elapsedMs, 6);
    expect(s.elapsedMs).toBeGreaterThan(lockMs + 400);
  });
  it("still plays the frame on which the bot tops out in freeplay", () => {
    const knockout = (ms: number) => {
      // The player's piece lands on the first frame and locks at 500 ms.
      const g = new Game(1, defaultSettings(), { gravity: 30,
        lockDelayMs: 500 - 1000 / 60, bot: { seed: 1, rank: "D", pps: 2 } });
      g.state.bot!.board[21][4] = "X"; // So its first piece, at 500 ms, is its last.
      g.tick(ms);
      return [g.state.bot!.alive, g.state.pieces];
    };
    expect(knockout(499)).toEqual([true, 0]);
    expect(knockout(501)).toEqual([false, 1]);
    expect(knockout(500)).toEqual([false, 1]);
  });
  it("plays that frame when the tick and the knockout miss it by a hair", () => {
    // The 7th bot piece is due at 6250 ms, but 7000 / 1.12 is a hair less.
    const g = new Game(1, defaultSettings(), { gravity: 30,
      lockDelayMs: 6250 - 1000 / 60, bot: { seed: 1, rank: "D", pps: 1.12 } });
    g.tick(6000);
    expect(g.state.pieces).toBe(0);
    g.state.bot!.board[21][4] = "X";
    g.tick(250 - 5e-7);
    expect([g.state.bot!.alive, g.state.pieces, g.elapsedMs]).toEqual([false, 1, 6250]);
  });
  it("names the calibrated bot in the intro", () => {
    const label = botLabel({ rank: "B", pps: 1.07 });
    expect(label).toBe("Bot: plays like a B rank player at 1.1 pieces per second.");
    expect(constraintLines(calibrateDrill(sparDrill(), emptyProgress())).join(" ")).toContain(label);
  });
});
