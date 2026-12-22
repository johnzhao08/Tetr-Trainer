// Seeding the search above the stack is adapted from Afterline (MIT), see THIRD_PARTY_NOTICES.md.
import { HEIGHT, SHAPES, spawn, TYPES, WIDTH } from "./board";
import type { Piece, Rotation, Tetromino } from "./board";
import type { Spin } from "./attack";
import { FULL_ROW, stackHeight } from "./fastBoard";
import type { FastBoard } from "./fastBoard";
import { TABLES } from "./reach";

/**
 * Every landing a piece can make, with the same movement and spin rules as
 * `findPlacements` and `findSpins` in spins.ts, but no paths or boards. A
 * landing reached both plainly and by a spin is listed once for each; one only
 * a rotation reaches is listed with its spin alone.
 */
export type Move = { piece: Piece; spin: Spin };

const PAD = 2;
const SPAN = WIDTH + 2 * PAD;
const POSES = (HEIGHT + 2 * PAD) * SPAN * 4;
const TURNS = [1, 3, 2] as const;
const PLAIN = 1; // How a landing was reached, as bits.
const FULL = 2;
const MINI = 4;

const encode = (x: number, y: number, r: number) =>
  ((y + PAD) * SPAN + (x + PAD)) * 4 + r;
const decode = (k: number) => ({
  x: ((k >> 2) % SPAN) - PAD,
  y: (((k >> 2) / SPAN) | 0) - PAD,
  r: k & 3,
});

// Rotations that cover the same cells (I, S, Z, O) share one footprint: each
// rotation maps to the first equal one, plus the offset between their pivots.
const SAME = Object.fromEntries(
  TYPES.map((type) => {
    const shapes = TABLES[type].cells.map((o) => {
      const points = [0, 2, 4, 6].map((i) => [o[i], o[i + 1]]);
      const x = Math.min(...points.map((p) => p[0]));
      const y = Math.min(...points.map((p) => p[1]));
      const shape = points.map((p) => (p[1] - y) * 4 + p[0] - x).sort();
      return { x, y, id: shape.join() };
    });
    return [
      type,
      shapes.map((s) => {
        const r = shapes.findIndex((other) => other.id === s.id);
        return { r, dx: s.x - shapes[r].x, dy: s.y - shapes[r].y };
      }),
    ];
  }),
) as Record<Tetromino, { r: number; dx: number; dy: number }[]>;

/** A number naming the four cells a piece covers, among pieces of its type. */
export function footprint({ type, x, y, rotation }: Piece): number {
  const same = SAME[type][rotation];
  return encode(x + same.dx, y + same.dy, same.r);
}

// Buffers reused between calls, so a search does not allocate for every node.
const seen = new Uint8Array(POSES);
const plain = new Uint8Array(POSES);
const queue = new Int32Array(POSES);

/**
 * Whether a piece can enter. `rise` counts garbage lines that have come up but
 * are not in `board`, so the piece enters that much lower on it.
 */
export function canSpawn({ rows }: FastBoard, type: Tetromino, rise = 0) {
  const { x, y, rotation } = spawn(type);
  return SHAPES[type][rotation].every(
    ([dx, dy]) => !((rows[y - rise + dy] ?? FULL_ROW) & (1 << (x + dx))),
  );
}

export function fastMoves(board: FastBoard, type: Tetromino, rise = 0): Move[] {
  const { rows } = board;
  const { cells, kicks } = TABLES[type];
  const ceiling = HEIGHT - rise;
  const hits = (x: number, y: number, r: number) => {
    const o = cells[r];
    for (let i = 0; i < 8; i += 2) {
      const cx = x + o[i];
      const cy = y + o[i + 1];
      if (cx < 0 || cx >= WIDTH || cy < 0 || cy >= ceiling) return true;
      if (rows[cy] & (1 << cx)) return true;
    }
    return false;
  };
  if (!canSpawn(board, type, rise)) return [];
  const start = spawn(type);
  start.y -= rise;
  seen.fill(0);
  plain.fill(0);
  let head = 0;
  let tail = 0;
  const push = (x: number, y: number, r: number) => {
    const k = encode(x, y, r);
    if (seen[k]) return;
    seen[k] = 1;
    queue[tail++] = k;
  };
  const found = new Map<number, { piece: Piece; how: number }>();
  const land = (x: number, y: number, r: number, how: number) => {
    const piece: Piece = { type, x, y, rotation: r as Rotation };
    const id = footprint(piece);
    const prior = found.get(id);
    if (prior) prior.how |= how;
    else found.set(id, { piece, how });
  };

  const shift = (x: number, y: number, r: number) => {
    if (hits(x, y, r)) return;
    push(x, y, r);
    plain[encode(x, y, r)] = 1;
  };
  // Open air above the stack is all reachable, so start there. Two rows of
  // seeds cover every rotation that can still kick down onto the stack.
  const top = stackHeight(board);
  if (top + 6 < start.y) {
    for (const y of [top + 3, top + 4])
      for (let r = 0; r < 4; r++)
        for (let x = -PAD; x < WIDTH + PAD; x++) shift(x, y, r);
  } else shift(start.x, start.y, 0);

  while (head < tail) {
    const { x, y, r } = decode(queue[head++]);
    shift(x - 1, y, r);
    shift(x + 1, y, r);
    shift(x, y - 1, r);
    for (let t = 0; t < 3; t++) {
      const to = (r + TURNS[t]) & 3;
      const test = kicks[r][to];
      for (let i = 0; i < test.length; i += 2) {
        const nx = x + test[i];
        const ny = y + test[i + 1];
        if (hits(nx, ny, to)) continue;
        push(nx, ny, to);
        if (type !== "O" && hits(nx, ny - 1, to)) {
          const spin = spinAt(nx, ny, to, i >> 1);
          if (spin) land(nx, ny, to, spin);
        }
        break;
      }
    }
  }

  /** The same test `Game.lockPiece` applies to a rotation that ends at rest. */
  function spinAt(x: number, y: number, r: number, kick: number): number {
    if (type === "T") {
      let corners = 0;
      let front = 0;
      for (let dx = -1; dx <= 1; dx += 2)
        for (let dy = -1; dy <= 1; dy += 2) {
          const cx = x + dx;
          const cy = y + dy;
          const open =
            cx >= 0 && cx < WIDTH && cy >= 0 && cy < ceiling &&
            !(rows[cy] & (1 << cx));
          if (open) continue;
          corners++;
          if (r === 0 ? dy === 1 : r === 1 ? dx === 1 : r === 2 ? dy === -1 : dx === -1)
            front++;
        }
      if (corners >= 3) return front === 2 || kick === 4 ? FULL : MINI;
    }
    return hits(x - 1, y, r) && hits(x + 1, y, r) && hits(x, y + 1, r)
      ? MINI
      : 0;
  }

  // Plain landings are added last so spins keep their rotation pose.
  for (let i = 0; i < tail; i++) {
    const k = queue[i];
    const { x, y, r } = decode(k);
    if (hits(x, y - 1, r)) land(x, y, r, plain[k] ? PLAIN : 0);
  }

  const moves: Move[] = [];
  for (const { piece, how } of found.values()) {
    if (how & PLAIN || !(how & (FULL | MINI)))
      moves.push({ piece, spin: null });
    if (how & FULL) moves.push({ piece, spin: "full" });
    if (how & MINI) moves.push({ piece, spin: "mini" });
  }
  return moves;
}
