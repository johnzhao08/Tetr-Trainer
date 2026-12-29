import type { Piece, Tetromino } from "./board";
import { buildPuzzle } from "./lesson";
import type { Lesson, LessonStep, RecognizeRound } from "./lesson";
import type { Goal } from "./puzzle";
import { hardDrop } from "./sources";
import type { BoardSource } from "./sources";
import { KAIDAN_QUAD, STRUCTURES } from "./structures";

// Every start is a diagram of the Hard Drop wiki, or of winterNebs for two of the
// overhangs, with the pieces that the player puts back taken off, or the ready
// board itself, where only the spins remain.
// Pages and diagrams, numbered from 0 as they come on the page, are cited on each
// build. The engine never picks a shape; tests/sourcedBoards.test.ts keeps every
// diagram, piece letters included, and checks the starts and the guides against
// it, and tests/lessons.test.ts checks that each build ends in its structure and
// that every puzzle is solvable, mirrors included. `guides` lists the ghost for
// each piece in order.

type Build = { rows: string[]; from: BoardSource; place: Tetromino[]; guides: Piece[] };

/** The ready board of a structure, whose diagram is cited in structures.ts. */
const ready = (id: string, guides: Piece[]): Build => {
  const { fixture, source } = STRUCTURES.find((s) => s.id === id)!;
  return { rows: fixture, from: source, place: [], guides };
};

// The stair of the recognition rounds has a shallow well, so the lesson uses a
// Kaidan over a deep one: Hard Drop, Donation, diagram 5.
const KAIDAN: Build = {
  rows: KAIDAN_QUAD,
  from: hardDrop("Donation"),
  place: [],
  guides: [{ type: "T", x: 7, y: 5, rotation: 2 }, { type: "I", x: 8, y: 1, rotation: 1 }],
};
// Hard Drop, T-Spin Triple Overhang Setups: diagram 8 ("L-3") without its L, and
// diagram 2 ("J-1") without its J.
const TST_OVERHANGS = hardDrop("T-Spin Triple Overhang Setups");
const TST_A: Build = {
  rows: ["..........", ".X........", "XX.XXXXXXX", "XX..XXXXXX", "XX.XXXXXXX"],
  from: TST_OVERHANGS,
  place: ["L"],
  guides: [{ type: "L", x: 1, y: 4, rotation: 2 }, { type: "T", x: 2, y: 1, rotation: 1 }],
};
const TST_B: Build = {
  rows: ["..........", "..........", "XX........", "XX.XXXXXXX", "XX..XXXXXX", "XX.XXXXXXX"],
  from: TST_OVERHANGS,
  place: ["J"],
  guides: [{ type: "J", x: 1, y: 4, rotation: 0 }, { type: "T", x: 2, y: 1, rotation: 1 }],
};
// Hard Drop, Super T-Spin Double, diagram 26 ("J base, Z overhang") without both.
const STSD_A: Build = {
  rows: ["..........", ".....XXXXX", "...XXXXXXX", "...XXXXXXX", "...XXXXXXX"],
  from: hardDrop("Super T-Spin Double"),
  place: ["J", "Z"],
  guides: [{ type: "J", x: 0, y: 1, rotation: 1 }, { type: "Z", x: 3, y: 3, rotation: 0 }, { type: "T", x: 2, y: 1, rotation: 3 }, { type: "T", x: 1, y: 1, rotation: 2 }],
};
const STSD_B = ready("stsd", [{ type: "T", x: 2, y: 1, rotation: 3 }, { type: "T", x: 1, y: 1, rotation: 2 }]);
// Hard Drop, Triple Double Attack Setups, diagram 23 ("Shallow Grave") without
// its J. The L of the overhang lies there already.
const TD_BUILD: Build = {
  rows: ["........XX", "XXXX....XX", "XXXX..XXXX", "XXXXX..XXX", "XXXXX.XXXX", "XXXXXX.XXX"],
  from: hardDrop("Triple Double Attack Setups"),
  place: ["J"],
  guides: [{ type: "J", x: 4, y: 4, rotation: 1 }, { type: "T", x: 5, y: 2, rotation: 1 }, { type: "T", x: 6, y: 1, rotation: 2 }],
};
const TD_READY = ready("triple-double", [{ type: "T", x: 3, y: 2, rotation: 1 }, { type: "T", x: 4, y: 1, rotation: 2 }]);
const FRACTAL = ready("fractal", [{ type: "T", x: 5, y: 3, rotation: 2 }, { type: "T", x: 5, y: 1, rotation: 2 }]);
const IMPERIAL_CROSS = ready("imperial-cross", [{ type: "T", x: 2, y: 1, rotation: 1 }, { type: "T", x: 1, y: 1, rotation: 2 }]);

const tsd: Goal = { kind: "tspin", lines: 2 };
const tst: Goal = { kind: "tspin", lines: 3 };

const DOUBLE_TIERS = ["hand", "setup-1", "setup-2", "setup-3"];
const TRIPLE_TIERS = ["triple"];
const DONATION_TIERS = ["donate-upright", "donate-flat", "donate-jl", "donate-mixed"];

const round = (
  ids: readonly [string, string, string, string],
  answer: 0 | 1 | 2 | 3,
  note: string,
  mirrored: readonly number[] = [],
): RecognizeRound => {
  const shown = ids.map((id) => STRUCTURES.find((s) => s.id === id)!);
  return {
    boards: shown.map(({ fixture }, i) =>
      mirrored.includes(i) ? fixture.map((r) => [...r].reverse().join("")) : fixture) as unknown as RecognizeRound["boards"],
    answer,
    note,
    sources: shown.map((s) => s.source).sort((a, b) => (a.title < b.title ? -1 : 1)),
  };
};

type StructureLesson = {
  id: string;
  structureId: string;
  title: string;
  summary: string;
  why: string;
  whenToUse: string;
  mistakes: string[];
  goal: Goal;
  spins: number;
  /** The one prompt for the build: names no piece or side (the queue and its mirror vary) and ends at the lesson's goal. */
  build: string;
  /** Pieces after the spins (the I that takes the reopened well). */
  after?: Tetromino[];
  a: Build;
  b: Build;
  rounds: RecognizeRound[];
  /** Spin vision tiers that practise this lesson's spin, easiest first. */
  spinTiers: readonly string[];
  noMirror?: string;
};

function structureLesson(l: StructureLesson): Lesson {
  const make = (tag: string, b: Build, title: string, guided: boolean) =>
    buildPuzzle({
      id: `lesson-${l.id}-${tag}`,
      title,
      prompt: l.build,
      hint: guided ? "Hold is off. The ghost shows where each piece goes, in order." : undefined,
      explanation: l.whenToUse,
      rows: b.rows,
      from: b.from,
      place: b.place,
      spins: l.spins,
      after: l.after,
      goal: l.goal,
      guide: guided ? undefined : b.guides,
      allowHold: guided ? false : undefined,
      noMirror: l.noMirror !== undefined,
    });
  return {
    id: l.id,
    structureId: l.structureId,
    title: l.title,
    summary: l.summary,
    why: l.why,
    whenToUse: l.whenToUse,
    mistakes: l.mistakes,
    spinTiers: l.spinTiers,
    steps: [
      {
        id: "build",
        title: "Build it",
        kind: "guided",
        text: l.a.place.length ? "Follow the ghosts: place the pieces, then spin each T." : "Follow the ghosts: spin each T.",
        puzzle: make("build", l.a, l.title, true),
        guides: l.a.guides,
      },
      {
        id: "spot",
        title: "Spot it",
        kind: "recognize",
        text: "Four boards, one holds the structure. Press 1 to 4 or click.",
        rounds: l.rounds,
      },
      {
        id: "practice",
        title: "Build it unaided",
        kind: "practice",
        text: `${l.a.rows === l.b.rows ? "The same board" : "A new start"} with no ghosts. The mirror image follows.`,
        puzzles: [make("practice", l.b, l.title, false)],
      },
    ],
  };
}

// One guided step per piece with a sourced diagram: the first piece makes the
// overhang, the second is the T that spins under it. Each board is the source
// diagram with the overhang piece taken off. The O and the T are left out.
//  I: Hard Drop, T-Spin Double Overhang Setups, diagram 1 ("I-1").
//  J: winterNebs' FAQ, "Building overhangs", third image (imgur B2a40do), the
//     blue piece.
//  L: the board of the TST lesson (a triple, not a double).
//  S: the same section, second image (imgur lZrASYB), the green piece.
//  Z: Hard Drop, T-Spin Double Overhang Setups, diagram 13 ("Z-2").
type Overhang = { type: Tetromino; rows: string[]; from: BoardSource; piece: Piece; t: Piece; goal: Goal; how: string };
const TSD_OVERHANGS = hardDrop("T-Spin Double Overhang Setups");
const WINTER_NEBS: BoardSource = { title: "winterNebs: TETRIS FAQ", url: "https://winternebs.github.io/TETRIS-FAQ/tspin" };
const OVERHANGS: Overhang[] = [
  {
    type: "I",
    rows: ["..........", "XXX...XXXX", "XXXX.XXXXX"],
    from: TSD_OVERHANGS,
    piece: { type: "I", x: 1, y: 1, rotation: 0 },
    t: { type: "T", x: 4, y: 1, rotation: 2 },
    goal: tsd,
    how: "Lay the I flat on the stack so its right end hangs over the gap.",
  },
  {
    type: "J",
    rows: ["..........", "..........", "......XX..", "......XX..", "XXX...XXXX", "XXXX.XXXXX"],
    from: WINTER_NEBS,
    piece: { type: "J", x: 5, y: 3, rotation: 1 },
    t: { type: "T", x: 4, y: 1, rotation: 2 },
    goal: tsd,
    how: "Stand the J in the gap with its hook resting on the block, so its foot hangs over the notch.",
  },
  {
    type: "L",
    rows: TST_A.rows,
    from: TST_A.from,
    piece: TST_A.guides[0],
    t: TST_A.guides[1],
    goal: tst,
    how: "Lay the L with its foot on the stack at the wall, so its flat top reaches over the shaft.",
  },
  {
    type: "S",
    rows: ["..........", "..........", "XXX....XXX", "XXXX.XXXXX"],
    from: WINTER_NEBS,
    piece: { type: "S", x: 5, y: 2, rotation: 1 },
    t: { type: "T", x: 4, y: 1, rotation: 2 },
    goal: tsd,
    how: "Stand the S in the gap on the right; its upper half hangs over the notch.",
  },
  {
    type: "Z",
    rows: ["..........", "X.........", "XX...XXXXX", "XXX.XXXXXX"],
    from: TSD_OVERHANGS,
    piece: { type: "Z", x: 1, y: 2, rotation: 0 },
    t: { type: "T", x: 3, y: 1, rotation: 2 },
    goal: tsd,
    how: "Lay the Z flat on the block at the wall, so its lower right cell hangs over the gap.",
  },
];

const overhangs: Lesson = {
  id: "overhangs",
  structureId: "tsd",
  title: "Overhangs from different pieces",
  summary: "Most pieces can hang a cell over a notch; learn where, so a T-spin slot never waits on luck.",
  why: "winterNebs: T-spinning comes back to stacking. His drill is to take each piece and see what overhangs it can build. The more you can build, the less you rely on a lucky T.",
  whenToUse: "Whenever the next piece can leave a notch under a ledge with three corners filled. Check each piece before you place.",
  mistakes: [
    "Building the overhang over a hole that the spin will not clear.",
    "Stacking the ledge so high the T cannot reach the notch.",
    "Compromising the stack for a T-spin: never do it.",
  ],
  steps: [
    ...OVERHANGS.map(({ type, rows, from, piece, t, goal, how }): LessonStep => ({
      id: `piece-${type}`,
      title: `${type} piece`,
      kind: "guided",
      text: how,
      puzzle: buildPuzzle({
        id: `lesson-overhangs-${type}`,
        title: `Overhang with the ${type}`,
        prompt: `${how} Then spin the T into the notch.`,
        hint: "Hold is off. The ghost shows both placements, in order.",
        explanation: "A cell hanging over the notch, with the stack on the far side, makes the T-spin.",
        rows,
        from,
        place: [type],
        spins: 1,
        goal,
        allowHold: false,
      }),
      guides: [piece, t],
    })),
    {
      id: "drill",
      title: "Hunt T-spin doubles",
      kind: "drill",
      text: "Random bags. Build overhangs with whatever comes.",
      drillId: "tsd-hunt",
      target: 0.3,
    },
  ],
};

const lessons: Lesson[] = [
  overhangs,
  structureLesson({
    id: "kaidan",
    structureId: "kaidan",
    title: "Kaidan (donation)",
    summary: "Cover the well beside a stair with an S or Z, spin the cover away, and the well reopens for a quad.",
    why: "You send a double without giving up the well, and both the double and the quad after it keep Back-to-Back. The name is Japanese for stairs. winterNebs: a T-slot cannot form above a side well, so side wells need donations.",
    whenToUse: "A stair of two steps beside a well, with a T coming and an I to follow.",
    mistakes: [
      "Donating with no I coming, which wastes the reopened well.",
      "Misusing a donation: it can leave a worse stack than plain stacking.",
      "Covering a well when no T-spin can clear the cover: that is a hole.",
    ],
    goal: { kind: "chain", steps: [tsd, { kind: "clear", piece: "I", lines: 4 }] },
    spins: 1,
    build: "Spin a double over the stair, then clear a quad down the reopened well.",
    after: ["I"],
    a: KAIDAN,
    b: KAIDAN,
    rounds: [
      round(["tsd", "kaidan", "tst", "fractal"], 1, "The stair at the edge covers a well at least 2 deep."),
      round(["stsd", "imperial-cross", "kaidan", "triple-double"], 2, "Mirrored: the stair and cover sit at the left edge.", [2]),
    ],
    spinTiers: DONATION_TIERS,
  }),
  structureLesson({
    id: "stsd",
    structureId: "stsd",
    title: "STSD (super T-spin double)",
    summary: "Two doubles from a 3x3 space: the first T opens the slot for the second.",
    why: "winterNebs: STSD is very space-efficient but needs T pieces immediately, or it leaves a hole and can leave a dead board. Hard Drop: it is often used in mid-game, and garbage with its hole in the wrong column breaks it.",
    whenToUse: "A 3-column, 3-row empty space with a roof on one side, and two Ts available across hold and preview or across a bag boundary.",
    mistakes: [
      "Starting it without T pieces soon, which leaves a hole.",
      "Using it by habit when a single TSD would do.",
      "If you can wait a bag, STSD into a double TST can send more.",
    ],
    goal: { kind: "chain", steps: [tsd, tsd] },
    spins: 2,
    build: "Fill the 3x3 space if it is open, then spin two doubles.",
    a: STSD_A,
    b: STSD_B,
    rounds: [
      round(["tsd", "tst", "stsd", "kaidan"], 2, "A shaft offset one column runs two rows deeper than the 3x3 space."),
      round(["triple-double", "stsd", "imperial-cross", "tsd"], 1, "Mirrored: the roof and the offset shaft swap sides.", [1]),
    ],
    spinTiers: DOUBLE_TIERS,
  }),
  structureLesson({
    id: "tst",
    structureId: "tst",
    title: "TST (T-spin triple)",
    summary: "A tall notch takes the T for three lines when a triple fits the stack better than a double.",
    why: "Three lines with one T send 7 with B2B, against 5 for a TSD. The roof stays behind, though. Hard Drop: a T-spin single can clear it, but the longer you wait with that, the higher and worse the stack gets.",
    whenToUse: "A 3-deep shaft whose middle row is 2 wide, with a roof two rows above, and a T within reach.",
    mistakes: [
      "Leaving an overhang that costs pieces to clean afterwards.",
      "Choosing it when a TSD would keep the stack cleaner.",
    ],
    goal: tst,
    spins: 1,
    build: "Fill beside the notch with the pieces shown, then spin a triple down it.",
    a: TST_A,
    b: TST_B,
    rounds: [
      round(["stsd", "tst", "kaidan", "tsd"], 1, "The notch is 3 deep with a 2-wide middle row."),
      round(["fractal", "tsd", "imperial-cross", "tst"], 3, "Mirrored: the same notch from the other side.", [3]),
    ],
    spinTiers: TRIPLE_TIERS,
  }),
  structureLesson({
    id: "triple-double",
    structureId: "triple-double",
    title: "Triple Double (C-Spin)",
    summary: "A TST that opens a TSD: the triple clears the notch and leaves the double slot on top.",
    why: "The two Ts send 7 and 5 with B2B and no combo. Hard Drop: the notch it needs is common, for example where one block lies on top of garbage. A J and an L often make the overhang, and the C they form gave it its other name, C-Spin.",
    whenToUse: "A notch with a TSD slot stacked on top, and two Ts coming.",
    mistakes: [
      "Spending the setup when no T arrives in time.",
      "Skipping the check that the triple leaves the double slot intact.",
    ],
    goal: { kind: "chain", steps: [tst, tsd] },
    spins: 2,
    build: "Spin the triple down the notch, then the double above it.",
    a: TD_BUILD,
    b: TD_READY,
    rounds: [
      round(["tst", "stsd", "triple-double", "tsd"], 2, "A TSD slot sits on top of a notch."),
      round(["kaidan", "triple-double", "fractal", "tsd"], 1, "Mirrored: the stacked slot and notch swap sides.", [1]),
    ],
    spinTiers: TRIPLE_TIERS,
  }),
  structureLesson({
    id: "fractal",
    structureId: "fractal",
    title: "Fractal",
    summary: "One TSD slot on top of another: the first double clears the way to the second.",
    why: "Hard Drop: this is one of the most common T-spin setups in multiplayer, also called Spider or TSD stacking. It is a risk when the Ts do not come in time, and three or more on top of each other are rare.",
    whenToUse: "A TSD slot to build on, and two Ts to follow. It needs no I.",
    mistakes: [
      "Starting it without two T pieces in sight.",
      "Forcing it when the stack has no TSD to build on.",
    ],
    goal: { kind: "chain", steps: [tsd, tsd] },
    spins: 2,
    build: "Spin two doubles, the upper pocket first, then the lower.",
    a: FRACTAL,
    b: FRACTAL,
    rounds: [
      round(["tsd", "fractal", "kaidan", "tst"], 1, "Two TSD pockets stacked one above the other, a one-cell notch under each."),
      round(["kaidan", "tst", "tsd", "fractal"], 3, "Mirrored: the pockets lean the other way.", [3]),
    ],
    spinTiers: DOUBLE_TIERS,
  }),
  structureLesson({
    id: "imperial-cross",
    structureId: "imperial-cross",
    title: "Imperial Cross",
    summary: "Two TSDs from a triple with one gap too many: the first T clears the cross, the second goes in above it.",
    why: "Hard Drop: the shaft of a triple with an extra gap makes a cross. The first T goes in through the kick of a triple and turns twice more, and the second is a normal double. Move the overhang, and the same stack is a Fractal.",
    whenToUse: "A shaft for a triple whose middle row is open on both sides, and two Ts to follow.",
    mistakes: [
      "Building it when a faster TSD is available.",
      "Missing the rotations: the first spin takes several.",
    ],
    goal: { kind: "chain", steps: [tsd, tsd] },
    spins: 2,
    build: "Spin two doubles, the lower gap first, then the upper.",
    a: IMPERIAL_CROSS,
    b: IMPERIAL_CROSS,
    rounds: [
      round(["tsd", "kaidan", "imperial-cross", "tst"], 2, "Two flat 3-wide gaps stacked, each with a one-cell notch below."),
      round(["stsd", "imperial-cross", "tsd", "kaidan"], 1, "Mirrored: the same cross, flipped.", [1]),
    ],
    spinTiers: DOUBLE_TIERS,
  }),
];

export const LESSONS: readonly Lesson[] = lessons;

export function findLesson(id: string): Lesson | null {
  return LESSONS.find((l) => l.id === id) ?? null;
}

/**
 * Lesson ids shown under each curriculum stage: T-spin doubles, the B2B
 * economy (combo spins keep B2B), and efficient attack at pressure.
 */
export const STAGE_LESSONS: Readonly<Record<string, readonly string[]>> = {
  tsd: ["overhangs", "kaidan", "tst"],
  b2b: ["stsd", "triple-double"],
  pressure: ["fractal", "imperial-cross"],
};
