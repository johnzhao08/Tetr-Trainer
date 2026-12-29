// The kinds of donation, told apart by the piece that covers the column.
//
// Boards are copied from diagrams, numbered from 0 as they come on the page: "X"
// was on the board, letters are the pieces that make the setup, and "*" is where
// the T spins in. tests/donationCards.test.ts checks in the engine that every T
// gets in and opens a covered column.
//
// The numbers come from 300 real TETRA LEAGUE matches, November and December
// 2026: 684,940 pieces, 90,041 of them from B to SS rank, 90,767 at U and X and
// 504,132 at X+. A donation is what donationOf in donation.ts finds. Its kind
// goes by the first piece over the deepest column that opened.

import type { CoverType } from "./donation";

export type Shares = readonly [low: number, middle: number, top: number];

/** `by` is the piece over the column, and `column` counts from 1. */
type Example = { rows: readonly string[]; by: string; column: number; title: string; url?: string };

export type DonationCard = {
  id: string;
  name: string;
  also: string;
  /** What covers the column, when the card is about one kind of piece. */
  cover?: CoverType;
  /** In how many of 100 donations: from B to SS rank (228), at U and X (776) and at X+ (6,900). */
  share?: Shares;
  /** The tier of Spin vision that trains it. */
  tier: string;
  /** What to expect there, when the tier has other kinds too. */
  mixed?: string;
  examples: readonly Example[];
  spot: readonly string[];
  good: readonly string[];
  bad: readonly string[];
};

const four = (id: string, name: string) => ({ title: `four.lol: ${name}`, url: `https://four.lol/methods/${id}` });
const WELL = "XXXXXXX.XX";

export const DONATION_CARDS: readonly DonationCard[] = [
  {
    id: "flat",
    name: "S or Z lying flat",
    also: "The best known shape is the STMB Cave: the piece hangs over a gap three wide, and the T goes in beside it.",
    cover: "flat",
    share: [22, 29, 33],
    tier: "donate-flat",
    examples: [
      {
        // Diagram 0.
        rows: [
          "........S.", "........SS", "XXXXZZ***S", "XXXXXZZ*XX", "XXXXX...XX", "XXXXX...XX", "XXXXX...XX",
        ],
        by: "Z",
        column: 6,
        ...four("stmb", "STMB Cave"),
      },
    ],
    spot: [
      "Two columns of the same height with a gap three wide between them.",
      "An S or Z hooks onto one side of the gap, and its lower half lies over the open part.",
    ],
    good: [
      "What lies below does not matter. The rows under the gap stay as they were.",
      "It takes few pieces: the S or Z, one for the overhang, and the T.",
    ],
    bad: [
      "The cover lies in two rows, so both have to be full when the T goes in.",
      "A gap three wide is no reason by itself. If your next pieces fill it without a hole, stack.",
    ],
  },
  {
    id: "upright",
    name: "S or Z standing",
    also: "Called Kaidan when the stack goes down to the column like a stair. It is one kind of SZ prop.",
    cover: "upright",
    share: [17, 17, 18],
    tier: "donate-upright",
    examples: [
      {
        // Diagram 0, page 2.
        rows: ["...IIII...", "XXXXXX***Z", "XXXXXXX*ZZ", "XXXXXXXXZ.", "XXXXXXXXX."],
        by: "Z",
        column: 10,
        ...four("kaidan", "Kaidan"),
      },
    ],
    spot: [
      "The stack goes down one step at a time toward the open column.",
      "The S or Z stands on the last step, with its upper half over the column.",
    ],
    good: [
      "A stair takes few pieces well. This turns it into a double and leaves a flatter stack.",
      "It is a good place for an S or Z that would leave a hole anywhere else.",
    ],
    bad: [
      "The cover is two rows high over the column. A single takes only half of it, and the column stays shut.",
      "You still need an overhang on the other side of the slot. Look for that piece first.",
    ],
  },
  {
    id: "jl",
    name: "J or L",
    also: "Called Parapet when the piece stands beside the column and reaches over it with its short end.",
    cover: "jl",
    share: [38, 31, 28],
    tier: "donate-jl",
    examples: [
      {
        // Diagram 0: a double.
        rows: ["....SS..J.", "XXXSS***JX", "XXXXXX*JJX", WELL, WELL, WELL, WELL],
        by: "J",
        column: 8,
        ...four("parapet", "Parapet"),
      },
      {
        // Diagram 10, page 3: a single, which leaves a row more for the quad.
        rows: ["X....SS*.J", "XXZZSS**.J", "XXXZZXX*JJ", "XXXXXXXX.X", "XXXXXXXX.X", "XXXXXXXX.X"],
        by: "J",
        column: 9,
        ...four("parapet", "Parapet"),
      },
    ],
    spot: [
      "An open column with a step beside it on which a J or L can stand.",
      "The rows under the cover are full but for that column, so an I would clear four of them.",
    ],
    good: [
      "Only one row of the cover lies over the column, so even a T-spin single opens it again.",
      "A quad can follow at once. At X+ rank one came within seven pieces after 63 of 100 of these.",
    ],
    bad: [
      "With nothing to keep under the cover, a normal T-spin double is simpler and needs no luck.",
      "If you may need an I down that column soon, against garbage for example, do not shut it.",
    ],
  },
  {
    id: "other",
    name: "O, I or T",
    also: "Any piece can be the cover, and the T can spin somewhere else in the same rows.",
    cover: "other",
    share: [24, 24, 21],
    tier: "donate-mixed",
    mixed: "These puzzles mix all kinds. In 18 of the 30 an O, I or T covers.",
    examples: [
      {
        rows: [
          ".X........", "XX.....XXX", "X***XOOXXX", "XX*XXOOXXX",
          "XXXXX.XXXX", "XXXXX.XXXX", "XXXXX.XXXX", "XXXXX.XXXX",
        ],
        by: "O",
        column: 6,
        title: "a real TETRA LEAGUE match, X+ rank, December 2026",
      },
    ],
    spot: [
      "A T slot is there already, and only a gap over the open column keeps its rows from being full.",
      "One piece fills that gap in both rows and has nowhere better to go.",
    ],
    good: ["You finish the double at once, without waiting for an I or a piece that fits down the column."],
    bad: [
      "These fail more often. At X+ rank a T-spin opened 24 of 100 columns covered by an O, I or T, against 53 for an S or Z and 46 for a J or L.",
      "A T used as the cover is a T you cannot spin.",
    ],
  },
  {
    id: "train",
    name: "Two doubles in a row",
    also: "Called Shachiku Train. The first double opens the hole of the second. That slot then still needs the rest of its row and a roof.",
    tier: "two-doubles",
    mixed: "These puzzles ask for two doubles in a row, in any shape. In 9 of the 36 the second hole is two columns from the first and covered, as it is here.",
    examples: [
      {
        // Diagram 14, page 2, with X for the four full lines under it.
        rows: [
          "...Z......", "..ZZ......", "XXZ***LLXX", "XXXX*SSLXX", "XXXXSS.LXX", "XXXXXX.XXX", "XXXXXX.XXX", "XXXXXX.XXX",
        ],
        by: "S",
        column: 7,
        ...four("shachiku-train", "Shachiku Train"),
      },
    ],
    spot: [
      "A space four wide and two high, with two Ts coming.",
      "The S lies flat and the L hooks over it. For the mirrored shape it is a Z and a J.",
    ],
    good: ["The first double leaves the second slot behind. It needs only the rest of its row and an overhang."],
    bad: [
      "It is rare: about 2 of 100 donation doubles at X+ rank.",
      "It takes the S, the L, two overhangs and two Ts. With one T in sight, choose a simpler donation.",
    ],
  },
];

/**
 * How often each rank donates, and what became of an open column at least two
 * deep that a piece went over and left empty: 595, 747 and 5,795 of them. Those
 * still shut when the round ended are not counted.
 */
export const PER_100_PIECES: Shares = [0.25, 0.85, 1.37];
export const COVERED: readonly { label: string; of100: Shares }[] = [
  { label: "A T-spin opened it", of100: [21, 36, 45] },
  { label: "Another spin or a quad did", of100: [7, 15, 24] },
  { label: "Dug out with plain clears", of100: [60, 42, 24] },
  { label: "Still shut after 21 pieces", of100: [12, 7, 7] },
];

/** The board before the setup, with the cover on, and after the T. */
export function pictures(rows: readonly string[]): [before: string[], covered: string[], after: string[]] {
  const filled = (list: string[]) => list.slice(Math.max(0, list.findIndex((row) => /[^.]/.test(row))));
  return [
    filled(rows.map((row) => row.replace(/[^X]/g, "."))),
    [...rows],
    filled(rows.filter((row) => row.includes(".")).map((row) => row.replaceAll("*", "T"))),
  ];
}

/** The three pictures in words, for who cannot see them. */
export function inWords({ rows, by, column }: Example): [before: string, covered: string, after: string] {
  const slot = rows.flatMap((row) => [...row].flatMap((cell, x) => (cell === "*" ? [x + 1] : [])));
  const lines = rows.filter((row) => row.includes("*") && !row.includes(".")).length;
  return [
    `Column ${column} is open.`,
    `The ${by} covers column ${column}. The T goes into columns ${Math.min(...slot)} to ${Math.max(...slot)}.`,
    `The T-spin ${lines === 1 ? "single" : "double"} cleared the cover, and column ${column} is open again.`,
  ];
}
