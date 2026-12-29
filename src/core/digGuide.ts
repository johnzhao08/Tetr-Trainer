// How to dig: get down to the hole of the next garbage row, and send meanwhile.
//
// Boards are fumen diagrams of the Hard Drop wiki, numbered from 0 as they come
// on the page, and two from real matches. The numbers come from 300 real TETRA
// LEAGUE matches, November and December 2026: 8,846 garbage rows cleared from B
// to SS rank, 10,246 at U and X and 60,531 at X+. "The next hole" is that of
// the topmost garbage row, and the blocks over it are all those in its column.

import type { Guide } from "./guide";
import { hardDrop, realMatch } from "./sources";

const wiki = hardDrop("Anonymous's Downstacking Guide");
const match = realMatch("X+", "December 2026");

export const DIGGING: Guide = {
  id: "digging",
  title: "Digging garbage",
  summary: "Get down to the next hole and send while you dig: what to count, what to keep open, and which piece turns an opening.",
  skills: ["Digging", "Board vision"],
  intro:
    "Garbage is gone when its hole is filled, so digging means getting to one hole after the other. " +
    "On the boards here grey is garbage, pale blocks are your own from before, and bright ones are the pieces to play.",
  practise: [
    { label: "Dig on real match boards", start: { kind: "drill", id: "match-dig" } },
    { label: "Dig ten rows of cheese", start: { kind: "drill", id: "cheese-10" } },
    { label: "Open covered holes", start: { kind: "drill", id: "match-repair" } },
  ],
  basics: {
    title: "What digging comes down to",
    points: [
      [
        "Every block over a hole is a row to clear.",
        "Each lies in a row of its own, and that row goes before the garbage row or together with it. It was so for more than 99 of 100 garbage rows at every rank. The few others were filled by a piece that got in under a block.",
      ],
      [
        "Each of those blocks costs three or four pieces.",
        "At X+ rank the top garbage row was gone after 6 pieces with nothing over its hole, after 8 with one block, 12 with two and 15 with three. From B to SS rank it was 4, 8, 12 and 15. Rank does not get you around this.",
      ],
      [
        "Look at the next hole before you place.",
        "With the hole left open, the row was gone 6 pieces later at X+ rank. With one block put on it that was 7, with two 9 and with three 10. From B to SS rank it was 5, and then 8, 10 and 15.",
      ],
      [
        "One piece takes two garbage rows only when their holes are in one column.",
        "Every row has one hole, so no piece fills two holes in different columns. What it can take along is a row of yours: half of the garbage clears at X+ rank did, and 39 of 100 from B to SS.",
      ],
      [
        "An I is for four rows.",
        "Of the I pieces that cleared something, 74 of 100 made a quad at X+ rank and 44 from B to SS. There, 39 of 100 went into one to three rows of the player's own, at X+ rank 13.",
      ],
      [
        "Garbage feeds the chain.",
        "A quad or a spin sends 1 line more when there is garbage in it, and Back-to-Back goes on. X+ players who had a chain running kept it in 72 of 100 garbage clears, players from B to SS in 36.",
      ],
    ],
  },
  table: {
    title: "How real players dig",
    columns: ["B to SS", "U and X", "X+"],
    rows: [
      { label: "Rows cleared by a quad", values: [32, 44, 51], unit: "%" },
      { label: "Rows cleared by a T-spin", values: [4, 7, 8], unit: "%" },
      { label: "Rows cleared by another spin", values: [0, 1, 2], unit: "%" },
      { label: "Rows cleared by a plain single, double or triple", values: [64, 48, 39], unit: "%" },
      { label: "Attack sent per garbage row", values: [1.3, 1.8, 2.1] },
      { label: "Pieces per garbage row, with four or more on the board", values: [4.5, 3.5, 3.1] },
      { label: "Next hole open after a garbage clear", values: [35, 39, 43], unit: "%" },
    ],
    note:
      "Counted in 300 TETRA LEAGUE matches. With the same number of blocks over the hole, all ranks get to it about as fast. " +
      "The difference is what the rows are cleared with.",
  },
  cards: [
    {
      id: "count",
      name: "Count the blocks over the next hole",
      also: "When garbage comes in under a stack, its hole is open in 10 or 11 of 100 cases, and about four blocks lie over it. That holds at every rank.",
      examples: [
        {
          id: "count",
          title: "Four blocks over the next hole, so take four rows",
          // Fumen 3, pages 0 to 4.
          source: wiki,
          steps: [
            {
              rows: ["s.T.......", "s.TT......", "s*TZssssss", "s*ZZssssss", "s*Zsssssss", "X*XXXXXXXX", "XXXXXXXX.X", "XXXXXXX.XX"],
              order: "ZTI",
              text: "Over the hole of the second garbage row lie four blocks: one of garbage and three of yours. Z and T fill the gap, and the I takes all four rows.",
            },
          ],
          end: "The next hole is open. Fewer rows would have left a block on it.",
        },
      ],
      lists: [
        {
          title: "How to count",
          items: [
            "Find the hole of the topmost garbage row and go straight up. Every block in that column counts.",
            "Then do the same for the row below it. The garbage row on top counts as a block too, unless both holes are in one column.",
          ],
        },
        {
          title: "What to do with the number",
          items: [
            "None: fill the hole, or put the piece beside it.",
            "One or two: look for a piece that takes these rows and leaves the opening beside the hole. The card on turning it shows how.",
            "Four: fill up the rows and keep the column of the I open.",
          ],
        },
      ],
    },
    {
      id: "open",
      name: "Keep the next hole open, or cover it flat",
      also: "Players of all ranks cover an open hole with only 4 or 5 of 100 pieces. If you have to, one flat layer costs the least.",
      examples: [
        {
          id: "run",
          title: "Three rows with three pieces, and no block on a hole",
          // Fumen 29, pages 0 to 5.
          source: wiki,
          goal: { kind: "dig", lines: 3 },
          steps: [
            {
              rows: [
                ".....*....", "....**....", "XXXX*XXXXX", "XX.XXXXXXX", ".XXXXXXXXX", "XXXXXXXXX.",
                "XXXX.XXXXX", "X.XXXXXXXX", "XXX.XXXXXX", "XXXXXXXX.X", "XXXX.XXXXX", "XXXXX.XXXX",
              ],
              order: "Z",
              text: "The next three holes are in columns 3, 1 and 10. The Z fills the top one and stays clear of all of them.",
            },
            {
              rows: [
                ".....z....", ".***zz....", "XX*XXXXXXX", ".XXXXXXXXX", "XXXXXXXXX.",
                "XXXX.XXXXX", "X.XXXXXXXX", "XXX.XXXXXX", "XXXXXXXX.X", "XXXX.XXXXX", "XXXXX.XXXX",
              ],
              order: "T",
              text: "The T goes into column 3 and leaves column 1 open.",
            },
            {
              rows: [
                "**...z....", "*tttzz....", "*XXXXXXXXX", "XXXXXXXXX.",
                "XXXX.XXXXX", "X.XXXXXXXX", "XXX.XXXXXX", "XXXXXXXX.X", "XXXX.XXXXX", "XXXXX.XXXX",
              ],
              order: "J",
              text: "The J stands in column 1, with its short end on the T.",
            },
          ],
          end: "Column 10 is still free, so the fourth hole is open too.",
        },
        {
          id: "flat",
          title: "A flat layer over the next hole comes off with one piece",
          // Fumen 14, pages 0 to 3. The stack with a block beside the hole is page 8.
          source: wiki,
          goal: { kind: "dig", lines: 2 },
          steps: [
            {
              rows: ["ss.......s", "ssssss***s", "XXXXXXXX*X", "XX.XXXXXXX", "XXXX.XXXXX", "XXXXXXXX.X"],
              order: "J",
              text: "Two blocks lie over the hole in column 3, one of yours and one of garbage, and your stack is flat there. The J takes both rows.",
            },
            {
              rows: ["..*.......", "ss**.....s", "XX*XXXXXXX", "XXXX.XXXXX", "XXXXXXXX.X"],
              order: "T",
              text: "The opening is seven wide now, so every piece but S and O gets into the hole. Here it is the T.",
            },
          ],
          end: "The hole in column 5 is open. With one block at the right side of column 3, only I, J and L would have fit there.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: ["Before you place a piece, find the holes of the top two garbage rows. Keep it off both columns."],
        },
        {
          title: "When to cover it",
          items: ["The piece would leave a gap everywhere else. Then lay it flat on the hole: that is one more row, not two or three."],
        },
        {
          title: "When to leave it",
          items: ["The piece would stand upright on the hole. Of the covers at X+ rank, 62 of 100 were one block high and only 3 were three high."],
        },
      ],
    },
    {
      id: "turn",
      name: "Turn the opening to the side of the hole",
      also:
        "One block lies on the hole, and the gap in that row is right beside it. At X+ rank a T cleared this row in 64 of 100 cases, and the hole was open after 87 of 100 of these. " +
        "From B to SS rank it was 40 and 62.",
      examples: [
        {
          id: "turn",
          title: "The T opens the hole, a Z covers it",
          // Fumen 44, pages 0 to 4.
          source: wiki,
          steps: [
            {
              rows: [".....*....", "sssss**sss", "sssss*ssss", "XXXXXX.XXX", "XXXXXXXX.X"],
              order: "T",
              text: "The hole is in column 7, your gap in column 6. The T stands in the gap and takes both rows.",
            },
          ],
          end: "What is left of the T stands beside the hole. A Z clears the same two rows and leaves a block on it.",
        },
        {
          id: "ahead",
          title: "Turn it before the I comes, and two rows become four",
          // Fumen 25, pages 8 to 11. Pages 5 to 7 show it without the T.
          source: wiki,
          steps: [
            {
              rows: [
                ".Ts.......", "TTsssssss*", "sTsssssss*", "sssssssss*", "XXXXXXXXX*",
                ".XXXXXXXXX", "XXX.XXXXXX", "XXXXXXXX.X", "XXXXXXX.XX",
              ],
              order: "TI",
              text: "Two of your rows have a gap at the left. Without the T the I would take two rows, with it four.",
            },
          ],
          end: "The next hole is at the left wall, and nothing lies over it.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "The gap in your row is right beside the column of the hole.",
            "The row above is open over both, so one piece can fill both rows.",
          ],
        },
        {
          title: "Which piece",
          items: [
            "The T turns the opening to either side. It fits when the row above is open over the gap and the hole, and no further.",
            "With one more cell open in the row above, on the far side of the hole, the L does it when the hole is to the right of the gap, the J when it is to the left.",
            "An I upright in the gap never covers the hole, but it takes only the rows that lack just this one cell.",
          ],
        },
        {
          title: "When to leave it",
          items: ["The T has a T-spin ready somewhere else. Then take an I here, or the L or J if it fits."],
        },
      ],
    },
    {
      id: "side",
      name: "Holes side by side",
      also:
        "Three garbage rows with their holes in neighbouring columns took 8 pieces at X+ rank, and 12 with the holes apart. From B to SS rank it was 10 and 14. " +
        "Counted from the clear of the first row to that of the third.",
      examples: [
        {
          id: "three",
          title: "Three pieces, each for a row of yours and one of garbage",
          // Fumen 38, pages 1 to 5.
          source: wiki,
          goal: { kind: "dig", lines: 3 },
          steps: [
            {
              rows: ["...sssssss", "...sssssss", "***sssssss", "XX*XXXXXXX", ".XXXXXXXXX", "X.XXXXXXXX", "XXXXXXX.XX"],
              order: "J",
              text: "Your rows are open over all three holes. The J fills one of them and puts its short end into column 3.",
            },
            {
              rows: ["...sssssss", "***sssssss", "*XXXXXXXXX", "X.XXXXXXXX", "XXXXXXX.XX"],
              order: "L",
              text: "The L does the same with its short end in column 1.",
            },
            {
              rows: ["***sssssss", "X*XXXXXXXX", "XXXXXXX.XX"],
              order: "T",
              text: "The hole in the middle is for the T.",
            },
          ],
          end: "Six rows with three pieces.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: ["The holes of the next two or three rows lie in three neighbouring columns, and your own rows are open over them."],
        },
        {
          title: "When it is good",
          items: ["You have rows that lack only these three cells. Each goes along with a garbage row."],
        },
        {
          title: "When to leave it",
          items: [
            "You would have to build those rows first. X+ players had three of them ready in 10 of 6,565 cases. " +
              "With no such row and nothing over the holes, the three garbage rows took them 6 pieces.",
          ],
        },
      ],
    },
    {
      id: "chain",
      name: "Dig with quads and spins",
      also: "X+ players clear 61 of 100 garbage rows with a quad or a spin, players from B to SS rank 36.",
      examples: [
        {
          id: "open-well",
          title: "A T-spin double opens four rows for the I",
          source: match,
          steps: [
            {
              rows: ["......zj..", ".ss..zzjjj", "ss***zsjjj", "XXX*XXXXXX", ".XXXXXXXXX", ".XXXXXXXXX", ".XXXXXXXXX", ".XXXXXXXXX"],
              order: "T",
              text: "Four rows have their hole in column 1, with two blocks over it. The T takes exactly those two rows.",
            },
            {
              rows: ["......zj..", ".ss..zzjjj", "*XXXXXXXXX", "*XXXXXXXXX", "*XXXXXXXXX", "*XXXXXXXXX"],
              order: "I",
              text: "Column 1 is open down to the floor, and the I takes the rest.",
            },
          ],
          end: "Five garbage rows with two pieces, and both clears are for the chain.",
        },
        {
          id: "fifth-row",
          title: "Four rows for the I, the fifth for an L-spin",
          source: match,
          steps: [
            {
              rows: ["...j......", "llljjj...j", "XXXXXX.XXX", "XXXXXX*XXX", "XXXXXX*XXX", "XXXXXX*XXX", "XXXXXX*XXX"],
              order: "I",
              text: "Five rows have their hole in column 7. The I falls to the floor and takes four.",
            },
            {
              rows: ["........OO", "...j....OO", "llljjj***j", "XXXXXX*XXX"],
              order: "OL",
              text: "The O covers one end of the gap, and the L turns in under it.",
            },
          ],
          end: "An L dropped into the open gap clears the same two rows, but as a plain double it ends the chain.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "Four garbage rows with their holes in one column are a quad. Look at what lies over that column.",
            "A row left over above or below them is one for a T or another spin.",
          ],
        },
        {
          title: "When a plain clear is fine",
          items: [
            "No chain is running, so there is none to end.",
            "Even at X+ rank 39 of 100 garbage rows go with a plain clear.",
          ],
        },
      ],
    },
  ],
};
