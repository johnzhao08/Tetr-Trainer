// Facts about a board: heights, holes, wells, T-spin slots, and the holes a
// placement made. What a move is worth is up to the coach (verdict.ts).
import {
  HEIGHT,
  WIDTH,
  cells as pieceCells,
  classifyTSpin,
  collides,
  move,
  rotate,
  spawn,
  TYPES,
  type Board,
  type Piece,
} from "./board";
import { reach } from "./reach";
import { findSpins } from "./spins";

export type BoardShape = {
  heights: number[];
  /** Empty cells with a filled cell above them in the same column. */
  holes: number;
  /** Filled cells above a hole in their column (each costs a line to dig). */
  coveredCells: number;
  bumpiness: number;
  maxAdjacentDiff: number;
  maxHeight: number;
  /** Columns at least 2 below both neighbours (walls count as infinite). */
  wells: { x: number; depth: number }[];
};

export function analyzeBoard(board: Board): BoardShape {
  const heights = Array<number>(WIDTH).fill(0);
  let holes = 0;
  let coveredCells = 0;
  for (let x = 0; x < WIDTH; x++) {
    let h = HEIGHT;
    while (h > 0 && board[h - 1][x] === null) h--;
    heights[x] = h;
    let seenHole = false;
    for (let y = 0; y < h; y++) {
      if (board[y][x] === null) {
        holes++;
        seenHole = true;
      } else if (seenHole) coveredCells++;
    }
  }
  let bumpiness = 0;
  let maxAdjacentDiff = 0;
  for (let x = 0; x < WIDTH - 1; x++) {
    const d = Math.abs(heights[x] - heights[x + 1]);
    bumpiness += d;
    if (d > maxAdjacentDiff) maxAdjacentDiff = d;
  }
  const wells: BoardShape["wells"] = [];
  for (let x = 0; x < WIDTH; x++) {
    const left = x > 0 ? heights[x - 1] : Infinity;
    const right = x < WIDTH - 1 ? heights[x + 1] : Infinity;
    const depth = Math.min(left, right) - heights[x];
    if (depth >= 2) wells.push({ x, depth });
  }
  return {
    heights,
    holes,
    coveredCells,
    bumpiness,
    maxAdjacentDiff,
    maxHeight: Math.max(...heights),
    wells,
  };
}

// Map each `after` row to the `before` row it came from (or -1 for rows that
// are new, empty padding). Cleared rows are before rows that vanished.
function mapRows(
  before: Board,
  after: Board,
  cleared: number,
): number[] | null {
  const fits = (b: number, a: number) =>
    before[b].every((cell, x) => cell === null || after[a][x] !== null);
  const map: number[] = [];
  const go = (b: number, a: number, left: number): boolean => {
    if (b === HEIGHT) {
      for (let i = a; i < HEIGHT; i++) map[i] = -1;
      return after.slice(a).every((row) => row.every((c) => c === null));
    }
    if (a < HEIGHT && fits(b, a)) {
      map[a] = b;
      if (go(b + 1, a + 1, left)) return true;
    }
    return left > 0 && go(b + 1, a, left - 1);
  };
  return go(0, 0, cleared) ? map : null;
}

// Every covered empty cell (y * WIDTH + x) of `after`, with the `before`
// cell it came from through the clear compaction (-1 for new rows) and whether
// it is newly covered by this placement.
function coveredCells(
  before: Board,
  after: Board,
  bh: number[],
  ah: number[],
  cleared: number,
) {
  const map = mapRows(before, after, cleared);
  const out: { cell: number; from: number; fresh: boolean }[] = [];
  for (let x = 0; x < WIDTH; x++)
    for (let y = 0; y < ah[x]; y++) {
      if (after[y][x] !== null) continue;
      const row = map ? map[y] : -1;
      const fresh = row < 0 || before[row][x] !== null || row >= bh[x];
      out.push({
        cell: y * WIDTH + x,
        from: row < 0 ? -1 : row * WIDTH + x,
        fresh,
      });
    }
  return out;
}

/**
 * Covered cells (y * WIDTH + x) on `board` whose whole cover a reachable full
 * T-spin clearing 2+ lines removes: the cover lies in the rows the spin
 * clears, so the cell opens again afterwards. That is a donation (Kaidan, SZ
 * prop, ...), not a hole. One `findSpins` search, run only when needed.
 */
function donatedCells(board: Board, cells: number[]): Set<number> {
  const out = new Set<number>();
  if (cells.length === 0) return out;
  // A T-spin clearing 2+ lines needs two rows that are nearly full already.
  let nearFull = 0;
  for (let y = 0; y < HEIGHT; y++) {
    const n = rowCount(board, y);
    if (n >= WIDTH - 3 && n < WIDTH) nearFull++;
  }
  if (nearFull < 2) return out;
  for (const m of findSpins(board, "T")) {
    if (m.spin !== "full" || m.lines < 2) continue;
    const own = new Set(pieceCells(m.piece).map(([x, y]) => y * WIDTH + x));
    const ownRows = new Map<number, number>();
    for (const k of own) ownRows.set((k / WIDTH) | 0, (ownRows.get((k / WIDTH) | 0) ?? 0) + 1);
    const cleared = new Set<number>();
    for (const [y, n] of ownRows) if (rowCount(board, y) + n === WIDTH) cleared.add(y);
    for (const k of cells) {
      if (out.has(k) || own.has(k)) continue;
      const x = k % WIDTH;
      let covered = false;
      let free = true;
      for (let y = ((k / WIDTH) | 0) + 1; y < HEIGHT && free; y++)
        if (board[y][x] !== null || own.has(y * WIDTH + x)) {
          covered = true;
          free = cleared.has(y);
        }
      if (covered && free) out.add(k);
    }
  }
  return out;
}

type CellStatus = "spin" | "open" | "sealed";

/**
 * Classify covered empty cells (y * WIDTH + x) on `board` with one exact
 * reachability pass (see reach.ts): "spin" cells a T can spin into, "open"
 * cells pieces can still reach (a tuck, a spin, or stacking up under a roof),
 * and "sealed" cells no piece can reach, which are real holes.
 */
function classifyCells(board: Board, cells: number[]): Map<number, CellStatus> {
  const out = new Map<number, CellStatus>();
  if (cells.length === 0) return out;
  const { open, spin } = reach(board);
  for (const k of cells)
    out.set(k, spin[k] ? "spin" : open[k] ? "open" : "sealed");
  return out;
}

// Covered cells sealed now that were already covered before this placement.
const closing0 = (
  covered: { cell: number; from: number; fresh: boolean }[],
  status: Map<number, CellStatus>,
) =>
  covered.filter(
    (c) => !c.fresh && c.from >= 0 && status.get(c.cell) === "sealed",
  );

// Empty cells connected through empty cells to where pieces spawn. Pieces
// only move through empty cells from their spawn footprint, so a cell outside
// this region can never be reached (a roof above spawn can cut the region off
// from the top row, which is why the flood does not start there).
function airCells(board: Board): Uint8Array {
  const air = new Uint8Array(HEIGHT * WIDTH);
  const queue: number[] = [];
  for (const type of TYPES)
    for (const [x, y] of pieceCells(spawn(type))) {
      const k = y * WIDTH + x;
      if (board[y][x] !== null || air[k]) continue;
      air[k] = 1;
      queue.push(k);
    }
  while (queue.length) {
    const k = queue.pop()!;
    const x = k % WIDTH;
    const next = [k - WIDTH, k + WIDTH];
    if (x > 0) next.push(k - 1);
    if (x < WIDTH - 1) next.push(k + 1);
    for (const n of next) {
      if (n < 0 || n >= HEIGHT * WIDTH || air[n]) continue;
      if (board[(n / WIDTH) | 0][n % WIDTH] !== null) continue;
      air[n] = 1;
      queue.push(n);
    }
  }
  return air;
}

function rowCount(board: Board, y: number): number {
  let n = 0;
  for (let x = 0; x < WIDTH; x++) if (board[y][x] !== null) n++;
  return n;
}

/**
 * T placements pointing down (rotation 2) that form a real T-spin double:
 * resting in place, 3 occupied corners, clearing 2+ lines, not reachable by a
 * plain drop in that pose, and reached from spawn with a rotation as the last
 * move (kicks included).
 */
export function findTsdSlots(board: Board): Piece[] {
  const top = spawn("T").y;
  const candidates: Piece[] = [];
  const counts = board.map((_, y) => rowCount(board, y));
  for (let x = 1; x < WIDTH - 1; x++)
    for (let y = 1; y < HEIGHT; y++) {
      if (counts[y] !== WIDTH - 3 || counts[y - 1] !== WIDTH - 1) continue;
      const piece: Piece = { type: "T", x, y, rotation: 2 };
      if (collides(board, piece)) continue;
      if (!collides(board, { ...piece, y: y - 1 })) continue;
      if (classifyTSpin(board, piece, 0) === null) continue;
      // Rows holding the piece: y (three cells) and y - 1 (the nub).
      if (rowCount(board, y) !== WIDTH - 3) continue;
      if (rowCount(board, y - 1) !== WIDTH - 1) continue;
      // Spawn is rotation 0, so only slots strictly below spawn height can be
      // reached by a straight drop; check the path above each of those.
      let droppable = y < top;
      for (let yy = y + 1; yy <= top && droppable; yy++)
        if (collides(board, { ...piece, y: yy })) droppable = false;
      if (!droppable) candidates.push(piece);
    }
  if (candidates.length === 0) return [];
  const key = (p: Piece) => (p.y * WIDTH + p.x) * 4 + p.rotation;
  const wanted = new Set(candidates.map(key));
  const found = new Set<number>();
  const start = spawn("T");
  if (collides(board, start)) return []; // topped out: nothing is reachable
  // Visit each pose once. A candidate counts when some visited pose reaches it
  // by a rotation, so the last move is a rotation.
  const seen = new Uint8Array(HEIGHT * WIDTH * 4);
  seen[key(start)] = 1;
  const stack: Piece[] = [start];
  while (stack.length && found.size < wanted.size) {
    const piece = stack.pop()!;
    const next = [
      move(board, piece, -1, 0),
      move(board, piece, 1, 0),
      move(board, piece, 0, -1),
    ];
    for (const amount of [1, -1, 2] as const) {
      const p = rotate(board, piece, amount);
      if (p !== piece && wanted.has(key(p))) found.add(key(p));
      next.push(p);
    }
    for (const p of next) {
      if (p === piece || seen[key(p)]) continue;
      seen[key(p)] = 1;
      stack.push(p);
    }
  }
  return candidates.filter((p) => found.has(key(p)));
}

/** Some open column where a vertical I would clear 4 lines. */
export function quadReady(board: Board): boolean {
  for (let x = 0; x < WIDTH; x++) {
    let base = HEIGHT;
    while (base > 0 && board[base - 1][x] === null) base--;
    if (base + 3 >= HEIGHT) continue;
    let ok = true;
    for (let y = base; y < base + 4 && ok; y++)
      ok = rowCount(board, y) === WIDTH - 1;
    if (ok) return true;
  }
  return false;
}

// A lock adds 4 cells and each cleared row removes WIDTH, so the clear count
// follows from the change in filled cells when the caller does not pass it.
function filledCells(board: Board) {
  let n = 0;
  for (const row of board) for (const cell of row) if (cell !== null) n++;
  return n;
}
function inferCleared(before: Board, after: Board) {
  const removed = filledCells(before) + 4 - filledCells(after);
  return Math.max(0, Math.round(removed / WIDTH));
}

/**
 * What a placement covered. `after` is the board after the lock and line
 * clears; the number of cleared rows follows from the cells when left out.
 */
export function newCovers(
  before: Board,
  after: Board,
  cleared = inferCleared(before, after),
): {
  /** Cells no piece can reach any more: holes. */
  sealed: number;
  /** Newly covered cells that pieces can still reach. */
  overhang: number;
  /** Columns with a newly covered cell that a T can spin into. */
  spinCols: Set<number>;
} {
  // Newly covered cells only: a clear that uncovers an old hole never cancels
  // a hole this placement just covered.
  const covered = coveredCells(
    before, after, analyzeBoard(before).heights, analyzeBoard(after).heights, cleared,
  );
  const status = classifyCells(
    after,
    covered.map((c) => c.cell),
  );
  // Cells that were already covered but sealed now: if they were still
  // reachable before, this placement closed the last way in.
  // Cells already walled off from open air before (old garbage holes) were
  // sealed already, so only the rest need the search on `before`.
  const wasAir = closing0(covered, status).length ? airCells(before) : null;
  const closing = covered.filter(
    (c) =>
      !c.fresh &&
      c.from >= 0 &&
      status.get(c.cell) === "sealed" &&
      wasAir !== null &&
      wasAir[c.from] === 1,
  );
  const was = classifyCells(
    before,
    closing.map((c) => c.from),
  );
  // A cover that a reachable T-spin clears is a donation, never a hole.
  const donated = donatedCells(after, [
    ...closing.map((c) => c.cell),
    ...covered
      .filter((c) => c.fresh && status.get(c.cell) !== "spin")
      .map((c) => c.cell),
  ]);
  let sealed = closing.filter(
    (c) => was.get(c.from) !== "sealed" && !donated.has(c.cell),
  ).length;
  let overhang = 0;
  const spinCols = new Set<number>();
  for (const c of covered) {
    if (!c.fresh) continue;
    const st = status.get(c.cell);
    if (st !== "spin" && donated.has(c.cell)) continue;
    if (st === "sealed") sealed++;
    else if (st === "open") overhang++;
    else spinCols.add(c.cell % WIDTH);
  }
  return { sealed, overhang, spinCols };
}

/** Covered cells no piece can reach, counting only those this placement made. */
export const newHoles = (before: Board, after: Board, cleared?: number) =>
  newCovers(before, after, cleared).sealed;
