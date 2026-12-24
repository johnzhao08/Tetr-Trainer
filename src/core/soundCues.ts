import { classifyTSpin, immobile, move, rotate } from "./board";
import type { Board, Piece } from "./board";
import type { Controller } from "./controller";
import type { GameState } from "./game";
import { hasGarbage } from "./garbage";

/** One thing worth hearing. */
export type Cue =
  | {
      kind:
        | "move" | "rotate" | "spin" | "hold" | "lock"
        | "quad" | "spinClear" | "allClear"
        | "b2bKept" | "b2bBroken" | "garbage" | "topOut";
    }
  | { kind: "clear"; lines: number }
  | { kind: "combo"; count: number };

/** The game changes its state in place, so what is compared has to be copied. */
const snapshot = (s: GameState) => ({ ...s, garbageCleared: s.stats.garbageCleared });
type Snapshot = ReturnType<typeof snapshot>;

const garbageRows = (board: Board) => board.filter(hasGarbage).length;

/** The rotation put the piece at rest where the engine would score a spin. */
function intoSpin(board: Board, from: Piece, to: Piece): boolean {
  const turn = (to.rotation - from.rotation + 4) % 4;
  const turned = rotate(board, from, turn === 3 ? -1 : turn === 1 ? 1 : 2);
  // A held direction or soft drop moved it on, which ends the spin.
  if (turned.x !== to.x || turned.y !== to.y || to.type === "O") return false;
  if (move(board, to, 0, -1) !== to) return false;
  return classifyTSpin(board, to, 0) !== null || immobile(board, to);
}

function moveCues({ board, active: from }: Snapshot, { active: to }: Snapshot): Cue[] {
  if (!from || !to) return [];
  if (from.rotation !== to.rotation)
    return [{ kind: intoSpin(board, from, to) ? "spin" : "rotate" }];
  return from.x === to.x ? [] : [{ kind: "move" }];
}

function clearCues(before: Snapshot, after: Snapshot): Cue[] {
  const lines = after.lastClear;
  if (!lines) return [];
  const spin = after.lastEvent?.id === after.pieces && after.lastEvent.spin;
  const cues: Cue[] = [
    spin ? { kind: "spinClear" } : lines >= 4 ? { kind: "quad" } : { kind: "clear", lines },
  ];
  if (after.allClearId !== null && after.allClearId !== before.allClearId)
    cues.push({ kind: "allClear" });
  if (after.combo > 0) cues.push({ kind: "combo", count: after.combo });
  if (after.b2b > 0) cues.push({ kind: "b2bKept" });
  else if (before.b2b > 0 && after.b2b < 0) cues.push({ kind: "b2bBroken" });
  return cues;
}

function lockCues(before: Snapshot, after: Snapshot): Cue[] {
  const cleared = after.garbageCleared - before.garbageCleared;
  const risen = garbageRows(after.board) > garbageRows(before.board) - cleared;
  return [
    { kind: "lock" },
    ...clearCues(before, after),
    ...(risen ? [{ kind: "garbage" } as const] : []),
  ];
}

function cuesBetween(before: Snapshot, after: Snapshot): Cue[] {
  // Fewer pieces than before: an undo or a restart.
  if (after.pieces < before.pieces) return [];
  const cues: Cue[] =
    after.pieces > before.pieces
      ? lockCues(before, after)
      : after.usedHold && !before.usedHold
        ? [{ kind: "hold" }]
        : moveCues(before, after);
  if (after.status === "over" && before.status !== "over") cues.push({ kind: "topOut" });
  return cues;
}

/** Runs `act`, a key or a tick, and returns what it should sound like. */
export function cuesDuring(game: Pick<Controller, "state">, act: () => void): Cue[] {
  const before = snapshot(game.state);
  act();
  return cuesBetween(before, snapshot(game.state));
}
