// T-spins that clear one line: full singles and minis.
//
// Boards are diagrams of the Hard Drop wiki, numbered from 0 as they come on the
// page. The numbers come from 300 real TETRA LEAGUE matches, November and
// December 2026: 12,860 Ts from B to SS rank, 12,930 at U and X and 71,806 at
// X+, with 8,795 full singles and 3,678 minis at X+.

import type { Guide } from "./guide";
import { hardDrop } from "./sources";

export const T_SINGLES: Guide = {
  id: "t-singles",
  title: "T-spin singles and minis",
  summary: "One line with the T, and the chain goes on: when a single beats waiting for a double, and what a mini is good for.",
  skills: ["T-spins", "Board vision"],
  intro:
    "A double is the T's best everyday use, but strong players do not wait for it at any price. A T-spin that clears " +
    "one line still sends attack or at least keeps Back-to-Back, and it often leaves the better board.",
  practise: [
    { label: "Find the full single", start: { kind: "spin", tier: "single" } },
    { label: "Find the mini", start: { kind: "spin", tier: "mini" } },
  ],
  basics: {
    title: "Single, mini or wait?",
    points: [
      [
        "A full single is worth as much per line as a double.",
        "It sends 2 for one line, the double 4 for two, and each 1 more while Back-to-Back runs. What it costs you is a T.",
      ],
      [
        "A mini only keeps the chain.",
        "It sends nothing by itself, and 1 while Back-to-Back runs. That is what an S or a J would send with a spin, so use the T for it only when the T has nothing better.",
      ],
      [
        "Full or mini depends on the point of the T.",
        "When the last turn is done, look at the four corners around the middle of the T. Three must be filled. With both corners beside the point filled it is full, with only one of them it is a mini. One more rule: when the turn has to jump all the way, two rows down and one to the side, it is full in any case, also when only one line clears.",
      ],
      [
        "Look for the double first.",
        "At X+ rank a double was there in the same moment in 18 of 100 full singles, and the player still took one line. In the other 82 the single was the best that T could do right then.",
      ],
      [
        "It should lead somewhere.",
        "After a full single the next clear kept the chain in 76 of 100 cases at X+ rank, after a mini in 69, and from B to SS rank in 55 and 42.",
      ],
    ],
  },
  table: {
    title: "What became of each T",
    columns: ["B to SS", "U and X", "X+"],
    rows: [
      { label: "Full double", values: [13, 33, 39], unit: "%" },
      { label: "Full single", values: [4, 9, 12], unit: "%" },
      { label: "Mini single", values: [2, 4, 5], unit: "%" },
      { label: "Triple", values: [2, 2, 2], unit: "%" },
      { label: "Cleared lines without a spin", values: [21, 13, 10], unit: "%" },
      { label: "Cleared nothing", values: [58, 39, 32], unit: "%" },
    ],
    note:
      "Counted in 300 TETRA LEAGUE matches. The difference between the ranks is not the triple. " +
      "It is how many Ts end up in the stack.",
  },
  cards: [
    {
      id: "lying",
      name: "The slot of a double with one row not full",
      also: "The T goes in as for a double, but only one row clears, mostly the lower one. 62 of 100 full singles at X+ rank look like this.",
      examples: [
        {
          id: "purple-rain",
          title: "Purple Rain: two Ts spin over the well, and it opens again",
          // Diagrams 6, 7, 9 and 11 to 15.
          source: hardDrop("Purple Rain Setups"),
          steps: [
            {
              rows: [".....OO...", ".....OO...", "XXXXXX***.", "XXXXXXX*XX", "XXXXXXX.XX", "XXXXXXX.XX"],
              order: "OT",
              text: "The O is the overhang. The T clears the row of the well and lies over it, one cell short of a second row.",
            },
            {
              rows: [".....XX..*", ".....XX.**", "XXXXXXXXX*", "XXXXXXX.XX", "XXXXXXX.XX"],
              order: "T",
              text: "The next T fills that cell at the wall. It is a mini, and it takes the first T away.",
            },
          ],
          end: "Two lines, two spins, and the well is open as before.",
        },
        {
          id: "hamburger",
          title: "Hamburger: singles over an open side column",
          // Diagrams 0 to 3.
          source: hardDrop("Hamburger"),
          steps: [
            {
              rows: ["...XX.....", ".***X.....", "ZZ*XXXXXXX", ".ZZXXXXXXX"],
              order: "ZT",
              text: "The Z covers the side column and builds the slot at once. The T clears the row of the Z.",
            },
          ],
          end: "The side column is open again, and the T has filled three cells of the next row.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "A T slot whose upper row lacks one or two cells that no piece in sight can fill.",
            "A row over the well or over a hole that is in the way of a quad.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "The T is in hand, the next one comes soon, and the double would take several more pieces.",
            "The clear opens a column for a quad. At X+ rank the next clear was a quad after 27 of 100 full singles.",
          ],
        },
        {
          title: "When to leave it",
          items: ["One piece fills the second row. Place it and take the double."],
        },
      ],
    },
    {
      id: "standing",
      name: "The T standing, with its point in the wall",
      also: "The shape of a triple with one row full. 38 of 100 full singles at X+ rank stand.",
      examples: [
        {
          id: "stand",
          title: "A standing single opens the column for a quad",
          // Diagrams 24 and 25.
          source: hardDrop("Cut copy"),
          steps: [
            {
              rows: [".JJ.......", ".J........", "XJX.*XXXXX", "XXX.**XXXX", "XXXX*XXXXX", "XXX.XXXXXX", "XXX.XXXXXX"],
              order: "JT",
              text: "The J fills the hole on the left. The T falls in standing with its point to the left, and a 180 turns the point into the notch.",
            },
            {
              rows: [".XX.......", ".X........", "XXX*XXXXXX", "XXX*XXXXXX", "XXX*XXXXXX", "XXX*XXXXXX"],
              order: "I",
              text: "The T has filled its side and the column runs down four rows. The I takes them all.",
            },
          ],
          end: "Five lines with three pieces, all of them for the chain.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "A notch one cell deep in the side of a hole, with the stack closed above and below it.",
            "The cell under the notch is the last one its row needs.",
          ],
        },
        {
          title: "When it is good",
          items: ["The notch would stay a hole: with the stack closed above it, only a spin gets in."],
        },
        {
          title: "When to leave it",
          items: ["The two rows above are nearly full as well. Then the same T is a triple one or two pieces later."],
        },
      ],
    },
    {
      id: "wall",
      name: "Mini: the T standing at the wall",
      also: "Also called EZ T-spin. The T stands over a gap one wide, and a wall or a higher stack at its back stops it. 67 of 100 minis at X+ rank.",
      examples: [
        {
          id: "yoshihiro",
          title: "Yoshihiro: a mini that builds the slot of a double",
          // Diagrams 0 to 3.
          source: hardDrop("Yoshihiro SD Setups"),
          steps: [
            {
              rows: [".....XX...", "XXXXXX...*", "XXXXXXX.**", "XXXXXXXXX*"],
              order: "T",
              text: "Drop the T flat over the gap at the wall and turn it once. Its lowest cell clears the row.",
            },
            {
              rows: [".....XX...", "XXXXXX***X", "XXXXXXX*XX"],
              order: "T",
              text: "What is left of the first T is the right side of a T slot. The overhang was there already.",
            },
          ],
          end: "Three lines with two Ts, and the board is almost clean.",
        },
        {
          id: "mini-quad",
          title: "A mini at one wall before the quad at the other",
          // Diagrams 4 to 6.
          source: hardDrop("Back-to-Back"),
          steps: [
            {
              rows: ["*.........", "**........", "*XXXXXXXXX", "XXXXXXXXX.", "XXXXXXXXX.", "XXXXXXXXX.", "XXXXXXXXX."],
              order: "T",
              text: "The gap on the left has to go before anything covers it. With the T it does not cost the chain.",
            },
            {
              rows: ["X.........", "XX........", "XXXXXXXXX*", "XXXXXXXXX*", "XXXXXXXXX*", "XXXXXXXXX*"],
              order: "I",
              text: "The quad comes with Back-to-Back. An L or J in that gap would have ended it.",
            },
          ],
          end: "The mini sent little. Its worth is the chain before the quad.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: ["A gap one wide and one deep, right at the wall or at the foot of a step two high."],
        },
        {
          title: "When it is good",
          items: [
            "The chain is long, the T is in hand, and no slot is near.",
            "The gap would be a hole soon, because your next pieces have to go over it.",
          ],
        },
        {
          title: "When to leave it",
          items: ["A spin with another piece clears the same row. Then keep the T for a double."],
        },
      ],
    },
    {
      id: "point-up",
      name: "Mini: the T lying under a roof, point up",
      also: "The T fills three cells of a covered row. 27 of 100 minis at X+ rank.",
      examples: [
        {
          id: "covered-row",
          title: "Hang the Z over the gap, spin a mini, then a double",
          // Situation 00000 B, diagrams 4 and 5.
          source: hardDrop("T-Spin Situations 00000 To 05555"),
          steps: [
            {
              rows: ["XXXXX.*ZZ.", "XXXXX***ZZ"],
              order: "ZT",
              text: "The Z covers one end of the gap three wide. The T comes down standing beside it and turns under.",
            },
            {
              rows: ["OO.SS.....", "OOSS***JJJ", "XXXXX*XXXJ"],
              order: "OSJT",
              text: "The point of the T is now the edge of the next slot. O, S and J fill the row, and the S is the overhang.",
            },
          ],
          end: "Three lines, two spins, and only bits of O and S are left.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: ["A gap three wide on one row with a roof over one end, and an opening for the T over the rest."],
        },
        {
          title: "When it is good",
          items: ["You covered a row by mistake and a plain clear would end the chain."],
        },
        {
          title: "When to leave it",
          items: ["The opening is over one end only. Then a J or an L does the same, see Spins of the other pieces."],
        },
      ],
    },
  ],
};
