import { expect, it } from "vitest";
import { cells, collides, lock, spawn, TYPES } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import { DEFAULT_WEIGHTS } from "../src/core/evaluate";
import { BOARD_FEATURES, boardFeatures } from "../src/core/features";
import { hashBoard, toFast } from "../src/core/fastBoard";
import { fastMoves } from "../src/core/fastMoves";
import { Game } from "../src/core/game";
import { defaultOptions, FLAT_RAMP, pendingLines } from "../src/core/incoming";
import { boardFromRows } from "../src/core/position";
import { scoreMove, searchLines } from "../src/core/search";
import type { Line, SearchState } from "../src/core/search";
import { bestBatchMs } from "./support/timing";
// 277 placements from one real TETRA LEAGUE match (X+ rank, December 2026).
import match from "./fixtures/real-match.json";

function state(rows: string[], over: Partial<SearchState> = {}): SearchState {
  return {
    board: toFast(boardFromRows(rows)),
    current: "O",
    hold: null,
    canHold: true,
    queue: ["L", "J", "S", "Z", "I"],
    unseen: TYPES,
    b2b: -1,
    combo: -1,
    incoming: [],
    lockAt: over.msPerPiece ?? 500,
    msPerPiece: 500,
    pieces: 100,
    openerPhase: 14,
    garbageCap: 8,
    ramp: FLAT_RAMP,
    ...over,
  };
}

/** Garbage that lands with the next lock. */
const ready = (lines: number) => [{ lines, readyAt: 0 }];

const fromMatch = (m: (typeof match)[number]) =>
  state(m.rows, {
    current: m.active as Tetromino,
    hold: m.hold as Tetromino | null,
    queue: [...m.next] as Tetromino[],
    b2b: m.b2b,
    combo: m.combo,
  });

function firstMoves(s: SearchState) {
  const held = s.hold ?? s.queue[0];
  return [false, true].flatMap((isHeld) =>
    fastMoves(s.board, isHeld ? held : s.current).map((m) => ({
      ...m,
      held: isHeld,
    })),
  );
}

function usesOwnPieces(s: SearchState, line: Line) {
  const have = [s.current, ...(s.hold ? [s.hold] : []), ...s.queue];
  return line.moves.every((m) => {
    const i = have.indexOf(m.piece.type);
    if (i >= 0) have.splice(i, 1);
    return i >= 0;
  });
}

const cellsOf = (piece: Parameters<typeof cells>[0]) =>
  cells(piece)
    .map(([x, y]) => y * 10 + x)
    .sort((a, b) => a - b)
    .join();

const WELL = Array<string>(4).fill("XXXXXXXXX.");
const TSD = ["XXXX......", "XXX...XXXX", "XXXX.XXXXX"];
const EXHAUSTIVE = { depth: 2, width: 100000 }; // no beam cuts at depth 2
const best = (s: SearchState) => searchLines(s).lines[0];

it("finds all 277 placements with the recorded results", () => {
  for (const [i, m] of match.entries()) {
    const s = fromMatch(m);
    const found = firstMoves(s).find(
      (f) =>
        f.held === m.held &&
        f.spin === m.spin &&
        f.piece.type === m.piece &&
        cellsOf(f.piece) === m.cells.join(),
    );
    expect(found, `placement ${i}`).toBeDefined();
    const [move] = scoreMove(s, found!, { depth: 1 })!.moves;
    expect(
      [move.lines, move.garbage, move.attack, move.b2b, move.combo],
      `placement ${i}`,
    ).toEqual([m.lines, m.garbage, m.attack, m.b2bAfter, m.comboAfter]);
  }
});

const heldFirst = (s: SearchState) =>
  searchLines(s).lines.filter((l) => l.moves[0].held);

it("takes the next queue piece when hold is empty, still six deep", () => {
  const lines = heldFirst(state([], { queue: ["I", "T", "S", "Z", "J"] }));
  expect(lines.length).toBeGreaterThan(0);
  for (const l of lines) {
    expect(l.moves[0].piece.type).toBe("I");
    expect(l.moves).toHaveLength(6);
  }
});

it("is forbidden on the first move only when canHold is false", () => {
  const s = state(WELL, { current: "O", hold: "I", canHold: false });
  expect(heldFirst(s)).toEqual([]);
  expect(best(s).moves.some((m) => m.held)).toBe(true);
  expect(scoreMove(s, firstMoves(s).find((m) => m.held)!)).toBeNull();
});

it("never holds when the rules forbid it, whatever canHold says", () => {
  const forbid = (hold: "I" | null, canHold: boolean) =>
    state(WELL, { current: "O", hold, canHold, noHold: true });
  for (const s of [forbid("I", false), forbid("I", true), forbid(null, true)]) {
    expect(best(s).moves).toHaveLength(6);
    for (const line of searchLines(s, { moves: 99 }).lines)
      expect(line.moves.some((m) => m.held)).toBe(false);
    const allowed = { ...s, canHold: true, noHold: false };
    const held = heldFirst(allowed)[0].moves[0];
    expect(scoreMove(allowed, held)).not.toBeNull();
    expect(scoreMove(s, held)).toBeNull();
  }
});

it("does not double its room for a hold that is not allowed", () => {
  // The same piece twice gives each placement twice only if hold may be used.
  const s = state(WELL, { current: "O", queue: ["O", "T"], hold: null, noHold: true });
  expect(searchLines(s, { moves: 1, depth: 2 }).lines).toHaveLength(1);
  const once = { ...s, noHold: false, canHold: false };
  expect(searchLines(once, { moves: 1, depth: 2 }).lines).toHaveLength(1);
});

it("does not list a swap with a stored piece of the same type", () => {
  expect(heldFirst(state([], { current: "T", hold: "T" }))).toEqual([]);
});

it("never places a piece it does not have, or one twice", () => {
  for (const [i, m] of match.entries()) {
    if (i % 12) continue;
    const s = fromMatch(m);
    s.queue = s.queue.slice(0, 1 + (i % 5));
    for (const line of searchLines(s, { depth: 8, width: 20 }).lines)
      expect(usesOwnPieces(s, line), `placement ${i}`).toBe(true);
  }
}, 30000);

const quad = (over: Partial<SearchState>) => {
  // Plain cells and a leftover row: no garbage bonus and no all clear.
  const rows = ["J........."].concat(Array(4).fill("JJJJJJJJJ."));
  const s = state(rows, { current: "I", ...over });
  const move = firstMoves(s)
    .map((m) => scoreMove(s, m, { depth: 1 })!.moves[0])
    .find((m) => m.lines === 4)!;
  return [move.attack, move.cancelled, move.sent];
};

it("cancels pending lines, doubled in the opener phase when behind", () => {
  expect(quad({ incoming: ready(6) })).toEqual([4, 4, 0]);
  expect(quad({ incoming: ready(3) })).toEqual([4, 3, 1]);
  expect(quad({ incoming: ready(30), pieces: 2 })).toEqual([4, 8, 0]);
});

it("takes up to the cap on a move that clears nothing", () => {
  const s = state([], { incoming: ready(10) });
  expect(searchLines(s, { depth: 1 }).lines[0].moves[0].tanked).toBe(8);
});

it("lands garbage with the first lock after it is ready", () => {
  const tanks = (incoming: SearchState["incoming"]) =>
    best(state([], { incoming, msPerPiece: 300 })).moves.map((m) => m.tanked);
  // Locks happen at 300, 600, 900 ms and so on.
  expect(tanks([{ lines: 4, readyAt: 300 }]).slice(0, 2)).toEqual([4, 0]);
  expect(tanks([{ lines: 4, readyAt: 301 }]).slice(0, 2)).toEqual([0, 4]);
  // A later batch does not hold back one that is ready.
  const mixed = [{ lines: 3, readyAt: 700 }, { lines: 5, readyAt: 0 }];
  expect(tanks(mixed).slice(0, 3)).toEqual([5, 0, 3]);
  // The cap leaves the rest for the next lock.
  expect(tanks([{ lines: 10, readyAt: 0 }]).slice(0, 3)).toEqual([8, 2, 0]);
  const uncapped = state([], { incoming: ready(10), garbageCap: Infinity });
  expect(best(uncapped).moves[0].tanked).toBe(10);
});

it("lands garbage due at the very moment of the lock", () => {
  const at = 1000 / 30; // Taking a pace off and adding it back misses this.
  const s = state([], { lockAt: at, incoming: [{ lines: 3, readyAt: at }] });
  expect(best(s).moves[0].tanked).toBe(3);
});

it("lands garbage due at the moment of a lock like the game, whatever the rounding", () => {
  const [lockAt, msPerPiece] = [210000, 1000 / 2.4];
  const readyAt = lockAt + 3 * msPerPiece;
  const s = state([], { lockAt, msPerPiece, incoming: [{ lines: 3, readyAt }] });
  const { moves } = best(s);
  expect(moves.map((m) => m.tanked).slice(0, 5)).toEqual([0, 0, 0, 3, 0]);
  const game = new Game(1);
  game.state.queue = [...s.queue, ...game.state.queue];
  game.state.active = spawn(s.current);
  game.tick(lockAt);
  game.receive(3, 3 * msPerPiece);
  const waiting = moves.slice(0, 5).map((m, i) => {
    if (i) game.tick(msPerPiece);
    // The clock is a hair early for the fourth piece.
    if (i === 3) expect(game.elapsedMs).toBeLessThan(readyAt);
    expect(game.placeAt(m.piece, m.held, m.spin)).toBe(true);
    return pendingLines(game.state.incoming);
  });
  expect(waiting).toEqual([3, 3, 3, 0, 0]);
});

it("raises the garbage multiplier with the clock, like the real game", () => {
  const options = { ...defaultOptions(), garbageIncrease: 0.008 };
  const lockAt = 221500; // 1.332 now and 1.336 a piece later: 9 becomes 12.
  const rows = ["JJJJJJJ...", "JJJJJJJ...", "JJJJJJJJJ.", "JJJJJJJJJ."];
  const s = state(rows, { current: "O", queue: ["I"], lockAt, ramp: options });
  const plan = scoreMove(s, { piece: { type: "O", x: 7, y: 2, rotation: 0 },
    held: false, spin: null }, { depth: 2 })!;
  const game = new Game(1, undefined, options);
  game.state.board = boardFromRows(rows);
  game.state.queue = ["I", ...game.state.queue];
  game.state.active = spawn("O");
  game.tick(lockAt);
  for (const m of plan.moves) {
    expect(game.placeAt(m.piece, m.held, m.spin)).toBe(true);
    game.tick(s.msPerPiece);
  }
  expect(plan.moves.map((m) => m.attack)).toEqual([0, 12]);
  expect(game.log.at(-1)).toMatchObject({ cleared: 4 });
  expect(game.state.stats.sent).toBe(12);
});

it("sees that garbage still on its way can be survived", () => {
  const tall = Array<string>(15).fill("XXXXXXXXX.");
  const at = (readyAt: number) =>
    best(state(tall, { queue: ["I", "T", "J", "S", "Z"], canHold: false,
      incoming: [{ lines: 8, readyAt }] }));
  expect(at(0).score).toBeLessThan(SURVIVES);
  expect(at(600).score).toBeGreaterThan(SURVIVES);
});

it("cancels rather than top out", () => {
  const tall = Array<string>(15).fill("XXXXXXXXX.");
  const s = state(tall, { hold: "I", incoming: ready(8) });
  expect(best(s).moves[0].lines).toBe(4);
});

const SURVIVES = -1e5;
const J9 = "JJJJJJJJJ.";

it("does not call a stack dead for passing row 20 while pieces still fit", () => {
  const over = { hold: "T", canHold: false, incoming: ready(8) } as const;
  const s = state(Array<string>(13).fill(J9), {
    ...over,
    queue: ["I", "T", "J", "L", "S"],
  });
  expect(best(s).score).toBeGreaterThan(SURVIVES);
  expect(best(s).moves).toHaveLength(6);
});

it("stores a piece to get the same one only when that saves the game", () => {
  const s = state(Array<string>(18).fill("JJJJJJJ..J"), {
    current: "I",
    queue: ["I", "O", "L", "J", "Z"],
  });
  expect(heldFirst(s)[0]?.score).toBeGreaterThan(SURVIVES);
});

type Pose = [Tetromino, number, number, Piece["rotation"]];
/** A real game after six placements, with 16 garbage lines about to land. */
function afterOpening(seed: number, opening: Pose[], unseen: Tetromino[]) {
  const game = new Game(seed);
  for (const [type, x, y, rotation] of opening)
    expect(game.placeAt({ type, x, y, rotation }, false, null)).toBe(true);
  game.receive(16, 0);
  const { active, hold, b2b, combo, pieces } = game.state;
  const s: SearchState = {
    ...state([], { current: active!.type, hold, b2b, combo, pieces }),
    board: toFast(game.state.board),
    queue: game.state.queue.slice(0, 5),
    unseen,
    incoming: ready(16),
    openerPhase: 0,
  };
  const survives = ({ moves }: Line) =>
    moves.every((m) => game.placeAt(m.piece, m.held, m.spin)) &&
    game.state.status === "playing";
  return { game, line: best(s), survives };
}

it("finds the hold that saves a real game several pieces later", () => {
  // I now, with I next and nothing stored: only storing this I survives.
  const opening: Pose[] = [
    ["O", 2, 0, 0], ["T", 2, 3, 3], ["J", 2, 5, 2],
    ["S", 7, 1, 2], ["L", 1, 7, 1], ["Z", 6, 2, 1],
  ];
  const { line, survives } = afterOpening(1655, opening, ["T", "Z"]);
  expect(line.score).toBeGreaterThan(SURVIVES);
  expect(survives(line)).toBe(true);
});

it("never counts on the bag dealing the same piece twice", () => {
  const opening: Pose[] = [
    ["I", 5, 1, 1], ["S", 6, 4, 1], ["J", 7, 6, 2],
    ["T", 2, 1, 1], ["Z", 4, 1, 1], ["L", 3, 3, 1],
  ];
  const orders: Tetromino[][] = [["I", "S"], ["S", "I"]];
  const results = orders.map((order) => {
    const { game, line, survives } = afterOpening(1684, opening, ["I", "S"]);
    game.state.queue.splice(5, 2, ...order);
    expect(line.score).toBeGreaterThan(SURVIVES);
    return survives(line);
  });
  expect(results).toContain(true);
});

it("counts a line as lost when the next known piece cannot spawn", () => {
  const rows = ["JJJJ..JJJJ", ...Array<string>(19).fill(J9)];
  const s = state(rows, { current: "I", queue: ["T", "I", "J", "S", "Z"] });
  for (const { moves, score } of searchLines(s, { depth: 2 }).lines) {
    let board = boardFromRows(rows);
    for (const { piece } of moves) board = lock(board, piece).board;
    // Hold starts empty, so storing a piece uses up one more preview.
    const next = moves.length - 1 + Number(moves.some((m) => m.held));
    const blocked = collides(board, spawn(s.queue[next]));
    expect(score < SURVIVES, JSON.stringify(moves)).toBe(blocked);
  }
});

it("returns placements the real game accepts after garbage rises", () => {
  let rose = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const game = new Game(seed);
    const rows = ["J.JJJJJJJJ", "JJJJJJJJ.J"]; // Covers every garbage hole.
    game.state.board = boardFromRows(rows);
    game.receive(8, 0);
    const line = best(
      state(rows, {
        current: game.state.active!.type,
        queue: game.state.queue.slice(0, 5),
        incoming: ready(8),
        pieces: 0,
      }),
    );
    for (const m of line.moves) {
      const what = `seed ${seed} ${JSON.stringify(m)}`;
      const { lines } = game.state;
      expect(game.placeAt(m.piece, m.held, m.spin), what).toBe(true);
      const { lines: now, b2b, combo } = game.state;
      expect([now - lines, b2b, combo], what).toEqual([m.lines, m.b2b, m.combo]);
      rose += m.tanked;
    }
  }
  expect(rose).toBeGreaterThan(8);
});

it("times garbage like the real game", () => {
  let rose = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const game = new Game(seed);
    const rows = ["J.JJJJJJJJ", "JJJJJJJJ.J"]; // Covers every garbage hole.
    game.state.board = boardFromRows(rows);
    game.receive(3, 900);
    game.receive(6, 200);
    game.receive(5, 500);
    const line = best(
      state(rows, {
        current: game.state.active!.type,
        queue: game.state.queue.slice(0, 5),
        incoming: structuredClone(game.state.incoming),
        msPerPiece: 250,
        pieces: 0,
        openerPhase: 0,
      }),
    );
    for (const m of line.moves) {
      const what = `seed ${seed} ${JSON.stringify(m)}`;
      const before = pendingLines(game.state.incoming);
      game.tick(250);
      expect(game.placeAt(m.piece, m.held, m.spin), what).toBe(true);
      const gone = before - pendingLines(game.state.incoming);
      expect(gone, what).toBe(m.cancelled + m.tanked);
      rose += m.tanked;
      // A clear can open a hole in the new garbage that no one could foresee.
      if (m.lines) break;
    }
  }
  expect(rose).toBeGreaterThan(14);
});

it("does not call a line lost when the next piece is unknown", () => {
  const s = state(Array<string>(18).fill(J9), {
    current: "I",
    hold: "I",
    queue: [],
  });
  const piece: Piece = { type: "I", x: 3, y: 19, rotation: 3 };
  const line = scoreMove(s, { piece, held: false, spin: null });
  expect(line?.score).toBeGreaterThan(SURVIVES);
});

const NEAR_TOP = state(Array<string>(19).fill("JJJJJ.JJ.J"), {
  current: "J",
  queue: ["T", "Z", "O", "L", "I"],
});

it("counts a line as lost when no unseen piece could spawn after it", () => {
  expect(best(NEAR_TOP).score).toBeGreaterThan(SURVIVES);
  for (const { moves, score } of searchLines(NEAR_TOP).lines) {
    let board = boardFromRows(Array<string>(19).fill("JJJJJ.JJ.J"));
    for (const { piece } of moves) board = lock(board, piece).board;
    if (TYPES.every((type) => collides(board, spawn(type))))
      expect(score).toBeLessThan(SURVIVES);
  }
});

it("knows which pieces the bag can still deal after the previews", () => {
  // The previews T Z O L I open a bag, so S and J come next, in either order.
  const unseen: Tetromino[] = ["S", "J"];
  const { moves, score } = best({ ...NEAR_TOP, unseen });
  let board = boardFromRows(Array<string>(19).fill("JJJJJ.JJ.J"));
  for (const { piece } of moves) board = lock(board, piece).board;
  expect(score).toBeGreaterThan(SURVIVES);
  expect(unseen.some((type) => !collides(board, spawn(type)))).toBe(true);
});

it("prefers a full line over one that has to stop early", () => {
  const piece: Piece = { type: "T", x: 0, y: 20, rotation: 1 };
  const line = scoreMove(NEAR_TOP, { piece, held: true, spin: null })!;
  expect(line.moves).toHaveLength(6);
  expect(line.score).toBeGreaterThan(SURVIVES);
});

it("refuses to score a piece that is off the board or its grid", () => {
  for (const [x, y] of [[14, -1], [0, 0.5]]) {
    const piece: Piece = { type: "O", x, y, rotation: 0 };
    expect(scoreMove(state([]), { piece, held: false, spin: null })).toBeNull();
  }
});

it("sees a T-spin double slot under an overhang", () => {
  const rows = ["JJJJJ.....", "JJJJ......", "JJJJ......", "JJJ...JJJJ"];
  const board = toFast(boardFromRows([...rows, "JJJJ.JJJJJ"]));
  // The feature is 1 for a slot that would clear two lines.
  const i = Object.keys(BOARD_FEATURES).indexOf("tSlot");
  expect(boardFeatures(board, 0, null, -1)[i]).toBe(1);
});

it("takes a ready T-spin double and scores burying it lower", () => {
  const s = state(TSD, { hold: "T" });
  const tsd = best(s).moves.find(
    (m) => m.piece.type === "T" && m.spin === "full" && m.lines === 2,
  );
  expect(tsd?.attack).toBeGreaterThanOrEqual(4);
  const bury = firstMoves(s).find(
    (m) => !m.held && cellsOf(m.piece) === "14,15,24,25",
  )!;
  expect(scoreMove(s, bury)!.score).toBeLessThan(best(s).score);
});

it("takes the quad from a ready well", () => {
  const { moves } = best(state(WELL, { current: "I" }));
  expect(moves.some((m) => m.lines === 4)).toBe(true);
});

const sample = () =>
  [TSD, WELL].map((rows) => state(rows, { current: "T" })).concat(
    [0, 50, 100, 150].map((i) => fromMatch(match[i])),
  );

it("agrees with scoreMove, and no first move beats the best line", () => {
  for (const s of sample()) {
    const best = searchLines(s, EXHAUSTIVE).lines[0];
    expect(scoreMove(s, best.moves[0], EXHAUSTIVE)!.score).toBe(best.score);
    const scores = firstMoves(s).map(
      (m) => scoreMove(s, m, EXHAUSTIVE)!.score,
    );
    expect(Math.max(...scores)).toBeLessThanOrEqual(best.score + 1e-9);
  }
}, 30000);

it("gives a first move the same score listed or asked for alone", () => {
  for (const [i, m] of match.entries()) {
    if (i % 40) continue;
    const s = fromMatch(m);
    const { lines } = searchLines(s);
    expect(lines.length, `placement ${i}`).toBeGreaterThan(1);
    for (const line of lines)
      expect(scoreMove(s, line.moves[0]), `placement ${i}`).toEqual(line);
  }
}, 30000);

it("is deterministic and never mutates its input", () => {
  for (const s of sample()) {
    const before = structuredClone(s);
    expect(searchLines(s)).toEqual(searchLines(s));
    expect(s).toEqual(before);
  }
}, 30000);

it("gives a state it has searched before the same lines as a new one", () => {
  const heavy = { ...DEFAULT_WEIGHTS, base: { ...DEFAULT_WEIGHTS.base, holes: -9 } };
  const asks = [{}, { width: 24, moves: 24 }, { weights: heavy }, {}, { depth: 2 }];
  for (const s of sample().slice(1, 4)) {
    const same = (opts = {}) => {
      const small = { depth: 3, ...opts };
      expect(searchLines(s, small)).toEqual(searchLines(structuredClone(s), small));
      const [first] = firstMoves(s);
      expect(scoreMove(s, first, small)).toEqual(scoreMove(structuredClone(s), first, small));
    };
    for (const opts of asks) same(opts);
    // The same object with something else in it: garbage on its way, then a chain, then another board.
    for (const change of [{ incoming: ready(4) }, { b2b: 7 }, { pieces: 3 }, { board: toFast(boardFromRows(TSD)) }]) {
      Object.assign(s, change);
      same();
    }
  }
});

it("does not take a board or weights for others that look the same", () => {
  const s = state([], { current: "I" });
  const weights = structuredClone(DEFAULT_WEIGHTS);
  const same = () => expect(searchLines(s, { depth: 1, weights })).toEqual(searchLines(structuredClone(s), { depth: 1, weights: structuredClone(weights) }));
  // Two boards with one hash.
  const twins = [[571, 518, 780, 496, 1002, 490], [460, 122, 231, 908, 1002, 490]].map((rows) => {
    const board = toFast(boardFromRows([]));
    board.rows.set(rows);
    return board;
  });
  expect(hashBoard(twins[0])).toBe(hashBoard(twins[1]));
  for (const board of twins) {
    s.board = board;
    same();
  }
  // Also when it is changed in place.
  s.board.rows.set(twins[0].rows);
  same();
  weights.base.height += 100;
  same();
});

it("yields no lines on a blocked spawn", () => {
  const s = state(Array<string>(23).fill("XXXXXXXXX."));
  for (const type of TYPES) {
    s.current = type;
    expect(searchLines(s).lines).toEqual([]);
  }
});

it("is fast enough on a mid-game board", { tags: "speed" }, () => {
  const s = fromMatch(match[150]);
  searchLines(s);
  const ms = bestBatchMs(() => searchLines(s), 5);
  console.log(`searchLines: ${ms.toFixed(1)} ms`);
  expect(ms).toBeLessThan(400);
});
