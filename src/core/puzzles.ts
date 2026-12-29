import type { Goal, PuzzleDef } from "./puzzle";
import { STRUCTURES } from "./structures";

// Starter puzzles: the fixtures of structures.ts, each a diagram that is cited
// there; the engine only verifies it. Each queue is just the T pieces its answer
// needs; the game then carries on with random bags, and one spare piece is allowed.
const tsd: Goal = { kind: "tspin", lines: 2 };
const tst: Goal = { kind: "tspin", lines: 3 };

function structure(
  def: Omit<PuzzleDef, "position" | "pieceLimit" | "from"> & { ts: number },
): PuzzleDef {
  const { ts, ...rest } = def;
  const { fixture, source } = STRUCTURES.find((s) => s.id === def.id)!;
  return {
    ...rest,
    from: source,
    position: { rows: fixture, queue: Array(ts).fill("T") },
    pieceLimit: ts + 1,
  };
}

const STRUCTURE_PUZZLES: readonly PuzzleDef[] = [
  structure({
    id: "tsd",
    themes: ["Basics"],
    title: "T-spin Double",
    prompt: "Clear two lines with a T-spin.",
    hint: "Slide the T into the overhang notch, then rotate it into the slot.",
    explanation:
      "The TSD is the default attack: a T pointing down into a one-cell notch under an overhang, three corners filled. Build it whenever a slot appears.",
    ts: 1,
    goal: tsd,
    guide: [{ type: "T", x: 4, y: 1, rotation: 2 }],
  }),
  structure({
    id: "tst",
    themes: ["Basics"],
    title: "T-spin Triple",
    prompt: "Clear three lines with one T-spin.",
    hint: "The T enters the tall notch sideways and spins in.",
    explanation:
      "A TST needs a shaft three rows deep, a gap beside its middle row, and a roof above. The roof stays behind and has to be cleared, so a TSD is sometimes the better call.",
    ts: 1,
    goal: tst,
    guide: [{ type: "T", x: 3, y: 1, rotation: 1 }],
  }),
  structure({
    id: "stsd",
    title: "STSD",
    prompt: "Two T-spin doubles in a row.",
    hint: "The first T fills the upper slot. The second finds a new slot once the lines clear.",
    explanation:
      "Two doubles from one small space, often used in mid-game. It needs two Ts soon, or it leaves a hole, and garbage with its hole in the wrong column breaks it.",
    themes: ["Attack"],
    ts: 2,
    goal: { kind: "chain", steps: [tsd, tsd] },
    guide: [{ type: "T", x: 2, y: 1, rotation: 3 }],
  }),
  structure({
    id: "fractal",
    title: "Fractal",
    prompt: "Spin two T-spin doubles, one after the other.",
    hint: "Spin the first T under the overhang. The second slot opens when those lines clear.",
    explanation:
      "Two T-spin doubles on top of each other, one of the most common T-spin setups in multiplayer. It is a risk when the Ts do not come in time.",
    themes: ["Attack"],
    ts: 2,
    goal: { kind: "chain", steps: [tsd, tsd] },
    guide: [{ type: "T", x: 5, y: 3, rotation: 2 }],
  }),
  structure({
    id: "imperial-cross",
    title: "Imperial Cross",
    prompt: "Spin two T-spin doubles to clear the cross.",
    hint: "Turn the first T down into the cross as for a triple, then turn it twice more.",
    explanation:
      "An Imperial Cross is a T-spin triple with one gap too many. The first T goes through the triple's kick and clears two rows, and the second makes a normal double. All that turning is slow.",
    themes: ["Cleanup"],
    ts: 2,
    goal: { kind: "chain", steps: [tsd, tsd] },
    guide: [{ type: "T", x: 2, y: 1, rotation: 1 }],
  }),
  structure({
    id: "triple-double",
    title: "Triple Double",
    prompt: "A T-spin triple, then a T-spin double.",
    hint: "Spin the triple down the notch first. The double slot is waiting above it.",
    explanation:
      "The triple sends 7 and the double 5 with B2B and no combo. Its overhang is often a J and an L, and the C they form gave it its other name, C-Spin.",
    themes: ["Attack"],
    ts: 2,
    goal: { kind: "chain", steps: [tst, tsd] },
    guide: [{ type: "T", x: 3, y: 2, rotation: 1 }],
  }),
];

// All-Mini+ keepers, each from a diagram on the TETR.IO wiki "Spins" page
// (https://tetrio.wiki.gg/wiki/Spins, "Other Spins"). The wiki draws a 5-wide
// excerpt with the finished piece; the rows here are that excerpt with the
// piece removed, filled out to 10 columns (2 left, 3 right) and the drawn rows
// above left empty. The engine only verifies: tests/decision.test.ts replays a
// found mini spin. The chain starts at B2B 3, so a plain clear drops it and the
// mini lifts it to 4. No I-spin, and no single-line S or Z, is drawn there, so
// there are none here.
const MINI_WHY =
  "Season 2 All-Mini+: a piece that cannot move after a rotation counts as a mini spin, and a mini spin keeps back-to-back. S, Z, L and J can all do it, so digging does not have to break the chain.";

function miniKeeper(
  piece: "S" | "Z" | "L" | "J",
  lines: 1 | 2,
  rows: string[],
): PuzzleDef {
  const name = lines === 1 ? "single" : "double";
  return {
    id: `mini-${piece.toLowerCase()}-${name}`,
    title: `${piece}-spin mini ${name}`,
    themes: ["All-mini B2B"],
    prompt: `Clear ${lines === 1 ? "a line" : "two lines"} with a ${piece} mini spin and keep B2B at 4.`,
    hint: `Make a rotation your last move, so the ${piece} cannot move afterward.`,
    explanation: MINI_WHY,
    position: { rows, queue: [piece], b2b: 3 },
    goal: {
      kind: "chain",
      steps: [
        { kind: "spinClear", piece, lines, mini: true },
        { kind: "keepB2b", min: 4 },
      ],
    },
    pieceLimit: 1,
    noMirror: true,
  };
}

export const MINI_PUZZLES: readonly PuzzleDef[] = [
  // "S/Z-Spin", basic setup: rows "WW..W" / "W..WW", S-spin double.
  miniKeeper("S", 2, ["XXXX..XXXX", "XXX..XXXXX"]),
  // The same diagram mirrored, as the page directs ("setups can be mirrored, but so must the piece").
  miniKeeper("Z", 2, ["XXX..XXXXX", "XXXX..XXXX"]),
  // "L/J-Spin", first diagram: rows "WWW.W" / "W...W", L-spin double.
  miniKeeper("L", 2, ["XXXXX.XXXX", "XXX...XXXX"]),
  // The same diagram mirrored for J.
  miniKeeper("J", 2, ["XXX.XXXXXX", "XXX...XXXX"]),
];
export const PUZZLES: readonly PuzzleDef[] = [...STRUCTURE_PUZZLES, ...MINI_PUZZLES];

export function findPuzzle(id: string): PuzzleDef | null {
  return PUZZLES.find((p) => p.id === id) ?? null;
}

/** Puzzles grouped by their first theme, in list order. */
export function puzzleGroups(): { theme: string; puzzles: PuzzleDef[] }[] {
  const groups = new Map<string, PuzzleDef[]>();
  for (const p of PUZZLES) {
    const theme = p.themes[0];
    groups.set(theme, [...(groups.get(theme) ?? []), p]);
  }
  return [...groups].map(([theme, puzzles]) => ({ theme, puzzles }));
}
