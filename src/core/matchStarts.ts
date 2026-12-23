// Positions taken from real TETRA LEAGUE matches, with what the player did next.
import type { Board, Piece, Rotation, Tetromino } from "./board";
import type { Spin } from "./attack";
import { Game } from "./game";
import type { StartPosition } from "./incoming";
import data from "./matchStarts.json";
import { defaultSettings } from "./settings";

export type StartKind = "dig" | "spike" | "survive" | "repair";

export type MatchStart = StartPosition & {
  rank: string;
  /** "YYYY-MM" of the match. */
  month: string;
  /** Attack the pro sent reaching the goal; in survive, in their first 7 pieces. */
  attack: number;
  /** Pieces the pro used to reach the goal; absent in survive. */
  pieces?: number;
  /** The pro's placements, such as "T4,1,2hf"; absent in survive. */
  moves?: string;
};

export type ProMove = { piece: Piece; held: boolean; spin: Spin };

export const STARTS = data as unknown as Record<StartKind, readonly MatchStart[]>;

export function pickStart(kind: StartKind, seed: number): MatchStart {
  return STARTS[kind][(seed >>> 0) % STARTS[kind].length];
}

/** Each move is type, x, y, rotation, then h (held), f (full spin) or m (mini). */
export function proMoves(start: Pick<MatchStart, "moves">): ProMove[] {
  return (start.moves?.split(" ") ?? []).map((text) => {
    const [, type, x, y, rotation, held, spin] =
      /^([IJLOSTZ])(-?\d+),(-?\d+),([0-3])(h?)([fm]?)$/.exec(text)!;
    return {
      piece: {
        type: type as Tetromino,
        x: Number(x),
        y: Number(y),
        rotation: Number(rotation) as Rotation,
      },
      held: held === "h",
      spin: spin === "f" ? "full" : spin === "m" ? "mini" : null,
    };
  });
}

export type ProStep = {
  /** Board before the placement. */
  board: Board;
  landing: Piece;
  /** Name of the clear, such as "T-spin Double"; "" when nothing cleared. */
  clear: string;
  attack: number;
};

/** The pro's placements played by the engine; empty without moves. */
export function proSteps(start: MatchStart): ProStep[] {
  const game = new Game(0, defaultSettings(), { start });
  return proMoves(start).map(({ piece, held, spin }) => {
    const { board } = game.state;
    if (!game.placeAt(piece, held, spin)) throw new Error("Unreachable pro move");
    const { cleared, attack } = game.log.at(-1)!;
    const clear = cleared ? game.state.lastEvent!.label : "";
    return { board, landing: piece, clear, attack };
  });
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December",
];

export function sourceText(start: Pick<MatchStart, "rank" | "month">): string {
  const [year, month] = start.month.split("-");
  return `From a real TETRA LEAGUE match, ${start.rank} rank, ${MONTHS[Number(month) - 1]} ${year}.`;
}

/** Your result beside the pro's, from the same board. */
export function compareText(
  start: MatchStart,
  you: { pieces?: number; attack?: number; attack7?: number },
): string {
  if (start.pieces === undefined) {
    const n = you.pieces ?? 0;
    // A run that topped out early has fewer than 7 pieces to count.
    const span = n >= 7 ? "the first 7 pieces" : `${n} piece${n === 1 ? "" : "s"}`;
    return `You: ${you.attack7 ?? 0} attack in ${span}. ${start.rank} player: ${start.attack} attack in the first 7 pieces.`;
  }
  return `You: ${you.pieces ?? 0} pieces, ${you.attack ?? 0} attack. ${start.rank} player: ${start.pieces} pieces, ${start.attack} attack.`;
}
