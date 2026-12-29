// Planning over a bag or two: counting towards a quad, where the well goes, LST
// stacking, and T-spins seen before the slot is there.
//
// Boards are diagrams of the Hard Drop wiki, numbered from 0 as they come on the
// page, and two moments of real matches. The numbers come from 300 real TETRA
// LEAGUE matches, November and December 2026, with 684,940 pieces, 32,151 quads
// and 33,827 T-spin doubles. The rule for the quad was checked on the pieces
// before a quad while no line was cleared and no garbage came. "In sight" is in
// hold or among the next five, "roof" the block over one side of the T.

import type { Guide } from "./guide";
import { hardDrop, realMatch } from "./sources";

export const STACK_PLAN: Guide = {
  id: "stack-plan",
  title: "Planning your stack",
  summary: "Think a bag ahead: count towards the quad, choose the column of the well, and see a T-spin before its slot is there.",
  skills: ["Stacking", "T-spins", "Board vision"],
  intro:
    "A good place for one piece is not yet a plan. This page is about the next seven to fourteen pieces: whether the " +
    "rows are ready when the I comes, and which piece has to go down first so that the T finds a slot.",
  practise: [
    { label: "Place 100 pieces, leave no hole", start: { kind: "drill", id: "flat-stack" } },
    { label: "Clear 40 lines with quads only", start: { kind: "drill", id: "quads-40l" } },
    { label: "Build a slot with two pieces", start: { kind: "spin", tier: "setup-2" } },
    { label: "Build a slot with three pieces", start: { kind: "spin", tier: "setup-3" } },
  ],
  basics: {
    title: "The plan in five steps",
    points: [
      [
        "Count the empty cells.",
        "Take the four rows from the bottom of the well up and count what they lack, the well left out. Divide by four, round up and add one. That many pieces come before the I. From U rank up this was the middle value for every count from 3 to 24. From B to SS rank it took one piece more once 17 cells were missing.",
      ],
      [
        "Allow for one piece more.",
        "With nine or more cells missing the rule was right to within one piece in 89 of 100 cases at X+ rank and in 63 from B to SS. A clear or garbage on the way changes the count, so count again after it.",
      ],
      [
        "Look for the I before the rows are ready.",
        "When four rows were ready at X+ rank, the I was in hold or among the next five in 92 of 100 cases. The quad then came within 14 pieces in 94 of 100, and without an I in sight in 77.",
      ],
      [
        "Plan a T-spin from its roof.",
        "The roof is the block that hangs over one side of the T. In 58 of 100 doubles at X+ rank it was there three or more pieces before the T.",
      ],
      [
        "Finish the slot when you can see the T.",
        "95 of 100 slots for a double at X+ rank were made with the T in hold or among the next five. In the 14 pieces after them players sent 15.3 attack, after the others 13.1. Of those others, 19 of 100 were gone before the T came.",
      ],
    ],
  },
  table: {
    title: "Quads and slots of real players",
    columns: ["B to SS", "U and X", "X+"],
    rows: [
      { label: "Quads per 100 pieces", values: [3.5, 4.4, 5] },
      { label: "Four rows ready, and the quad within 14 pieces", values: [84, 91, 93], unit: "%" },
      { label: "Average height of the ten columns at a quad", values: [10.6, 10.3, 10] },
      { label: "Quads with the well at a side wall", values: [46, 26, 23], unit: "%" },
      { label: "The same with no garbage on the board", values: [81, 36, 28], unit: "%" },
      { label: "Slots for a T-spin double per 100 pieces", values: [2, 5, 6.1] },
      { label: "Slots made with the T in sight", values: [93, 94, 95], unit: "%" },
      { label: "Doubles with the roof three or more pieces before the T", values: [65, 58, 58], unit: "%" },
    ],
    note:
      "Counted in 300 TETRA LEAGUE matches. The stack is about as high at every rank when the quad comes, and nearly " +
      "everyone finishes a slot with the T in sight. Players of higher rank get there more often.",
  },
  cards: [
    {
      id: "count",
      name: "Count towards the quad",
      also: "Every bag has one I. Counting tells you whether the rows will be ready for it.",
      examples: [
        {
          id: "side",
          title: "20 cells missing, and the I is the seventh piece",
          source: realMatch("X+", "December 2026"),
          steps: [
            {
              rows: ["....L.OOS.", "*TLLLJOOSS", "*TTZZJJJXS", "*TXXZZXXXX", "*XXXXXXXXX"],
              order: "TZJSOLI",
              text: "The well is column 1. The four rows lack 20 cells: 20 divided by 4 is 5, plus one is 6 pieces. The I comes right after them.",
            },
          ],
          end: "Four of the 24 cells lie above the four rows. That is what the extra piece is for.",
        },
        {
          id: "middle",
          title: "18 cells missing, and the first I comes too early",
          source: realMatch("X+", "December 2026"),
          steps: [
            {
              rows: ["LOO....JJJ", "LOOSS*IZZJ", "LLSSX*IXZZ", "XXXXX*IXXX", "XXXXX*IXXX"],
              order: "IZJSLOI",
              text: "Without the well in column 6 the four rows lack 18 cells. That is 6 pieces, so the first I cannot be the quad. It fills column 7, and the next one is the quad.",
            },
          ],
          end: "One row is left with six cells in it, and nothing is covered.",
        },
      ],
      lists: [
        {
          title: "How to do it while you play",
          items: [
            "Find the bottom of the well and look at four rows from there up. Only what they lack counts.",
            "You need the number of pieces, not of cells. A count that is two cells off moves the answer by one piece at most.",
            "Then find the I in hold or among the next pieces, and see how many come before it.",
          ],
        },
        {
          title: "If the I comes too early",
          items: [
            "Hold it. When four rows got ready at X+ rank, the I was already in hold in 39 of 100 cases.",
            "Or fill a column with it, as in the second board. The next bag brings another.",
          ],
        },
        {
          title: "If the I comes late",
          items: [
            "At most 12 pieces lie between two I pieces. Build the next rows and leave the well open.",
            "Do not wait for a clean board. At X+ rank 81 of 100 quads came with a covered cell somewhere on it, garbage counted in.",
          ],
        },
      ],
    },
    {
      id: "well",
      name: "Where the well goes",
      also: "Without garbage, players from B to SS rank have it at a wall in 81 of 100 quads, X+ players in 28. It may be in any column. The two boards are about the hole below it.",
      examples: [
        {
          id: "tower",
          title: "Build on one side while you wait, and leave the next hole free",
          // Diagrams 15 to 19.
          source: hardDrop("Non-overstacking construction"),
          steps: [
            {
              rows: ["....TLLL..", "...TTLZZ..", "...XTXXZZ.", "XXXXXXXXX*", "XXXXXXXXX*", "XXXXXXXXX*", "XXXXXXXXX*", "XX.XXXXXXX", "XX.XXXXXXX"],
              order: "ZLTI",
              text: "The rows are ready and the I is three pieces away. The next hole is in column 3, under the four rows. Z, L and T go to the right of it, and columns 1 to 3 stay low.",
            },
          ],
          end: "After the quad nothing lies over column 3. A piece lying across columns 1 to 3 would have covered it.",
        },
        {
          id: "foresight",
          title: "Look two holes down before you lay the I",
          // Diagrams 25 to 29. The page draws the second hole in column 4 at first, then in 5.
          source: hardDrop("Non-overstacking construction"),
          steps: [
            {
              rows: [".........I", ".........I", ".........I", "*........I", "**XXXXXXXX", "X*XXXXXXXX", "XXXX.XXXXX", "XXXX.XXXXX", "XXXXXXX.XX", "XXXXXXX.XX", "XXXXXXX.XX"],
              order: "IS",
              text: "The holes go from column 2 to 5 to 8. Lying at the right, the I would end up over column 8. So it stands at the wall, and the S clears two rows.",
            },
            {
              rows: [".........X", ".........X", ".........X", "X...**...X", "XXXX*XXXXX", "XXXX*XXXXX", "XXXXXXX.XX", "XXXXXXX.XX", "XXXXXXX.XX"],
              order: "J",
              text: "The J clears the two rows of column 5.",
            },
          ],
          end: "Column 8 is open. With the I lying over it, one more row would have to go first.",
        },
      ],
      lists: [
        {
          title: "Where to put it",
          items: [
            "Over the hole of the top garbage row, if there is garbage. The I can then take those rows along.",
            "At a wall the other nine columns are one surface. In the middle they are two, and every piece has to fit on one of them.",
          ],
        },
        {
          title: "What the checkerboard says",
          items: [
            "Colour the board like a checkerboard. Every piece covers two dark and two light cells, only the T covers three and one.",
            "Four rows of nine columns have 18 cells of each colour, wherever the well is. Ts shift the balance, and so do clears of one or three rows, because the rows above change colour.",
            "It matters little. Without garbage the colours were at most three cells apart on 98 of 100 boards. At four apart, an O had a place that left the surface no rougher on 48 of 100 boards at X+ rank, against 57 with the colours even.",
            "To even it out, put the middle of the next T on the colour you have more of.",
          ],
        },
      ],
    },
    {
      id: "lst",
      name: "LST stacking",
      also: "A loop named after the three pieces that make it: L and S at the left wall, and the T. Every bag gives one T-spin double in the same place.",
      examples: [
        {
          id: "lst-start",
          title: "Into the loop: the S makes the left side",
          // Diagram 74, the second bag.
          source: hardDrop("TKI 3 Opening"),
          steps: [
            {
              rows: [".......I..", ".......I..", "...ZZLLI..", "S***ZZLIOO", "SS*XXXLJOO", "XS.XXXXJJJ"],
              order: "ZLSJIOT",
              text: "The S stands at the wall and is the left side of the slot. This once the Z is the roof. The other four pieces fill the right side.",
            },
          ],
          end: "Column 3 is open again, and columns 1 and 2 are flat for the next L and S.",
        },
        {
          id: "lst-loop",
          title: "Two turns of the loop: first the S is the roof, then the L",
          // Diagrams 76 and 78.
          source: hardDrop("TKI 3 Opening"),
          steps: [
            {
              rows: [".........I", "S........I", "SS...ZJ..I", "LS..ZZJX.I", "L***ZJJXOO", "LL*XXXXXOO", "XX.XXXXXXX"],
              order: "ZLSJOIT",
              text: "The L stands at the wall and the S on it is the roof. Z, J, O and I fill the right side, and the J turns in under the Z.",
            },
            {
              rows: ["L.......I.", "L....JJJI.", "LL...OOJIX", "X***ZOOSIX", "XX*ZZXXSSX", "XX.ZXXXXSX", "XX.XXXXXXX"],
              order: "LOZSIJT",
              text: "What is left of that S is now the left side of the slot, and the L on it is the roof. This time the S goes to the right.",
            },
          ],
          end: "The L is the left side of the next slot, and an S goes on top of it. Two rows below lack only column 3.",
        },
      ],
      lists: [
        {
          title: "How the loop runs",
          items: [
            "The roof of one double is the left side of the next. So L and S take turns: one goes to the left wall, the other to the right side.",
            "Column 3 stays open under the slot all the time.",
            "J and Z do the same at the right wall, with column 8 open.",
          ],
        },
        {
          title: "What it sends, and what it costs",
          items: [
            "Each double sends 4, and 5 while Back-to-Back runs. X+ players who made three or more in a row sent 6.4 per seven pieces.",
            "A bag has 28 cells and a double takes 20. The stack grows by eight cells a bag, that is four rows in five bags. A quad down column 3 takes them.",
          ],
        },
        {
          title: "What ends it",
          items: [
            "Garbage with its hole in another column lies under the loop, and the loop does not dig.",
            "In real matches it is short and rare. Three or more in a row came about once in 200 rounds at X+ rank, and the longest run was six.",
            "Leave it when something better is there. Of 19 such runs, 12 were followed by a double or triple somewhere else.",
          ],
        },
      ],
    },
    {
      id: "ahead",
      name: "See the T-spin before the slot is there",
      also: "The roof can go down while the gap is still too wide, or while other rows lie between the two. On each board, first find the row the T will lie in.",
      examples: [
        {
          id: "filling",
          title: "Roof first, then the wall",
          // Diagrams 0 to 3.
          source: hardDrop("Prophecy T-Spin Double Filling Setups"),
          steps: [
            {
              rows: [".....OO...", ".....OO..J", "XXXXXX***J", "XXXXXXX*JJ", "XXXXXXX.XX", "XXXXXXX.XX", "XXXXXXX.XX"],
              order: "OJT",
              text: "Column 8 is the well, and the two rows over it are still open to the wall. The O goes down with half of it in the air. The J closes the right side, and the slot is there.",
            },
          ],
          end: "Two rows are gone, and the well is as open as before.",
        },
        {
          id: "skimming",
          title: "Clear the rows between the roof and the slot",
          // Diagrams 0 to 4.
          source: hardDrop("Prophecy T-Spin Double Skimming Setups"),
          steps: [
            {
              rows: ["......OO..", "......OO..", "XXXXXXX...", "XXXXXXXX**", "XXXXXXXX*X", "XXXXXXXX*X", "XXXXXXXX.X"],
              order: "OJ",
              text: "The O hangs over column 8. Below it the gap is three wide, then two, then one. The J clears the row that is two wide and two more.",
            },
            {
              rows: ["......XX..", "......XX..", "XXXXXXX***", "XXXXXXXX*X"],
              order: "T",
              text: "The row three wide now lies right on a row one wide, and that is the slot.",
            },
          ],
          end: "Five rows with three pieces. The J ends Back-to-Back. Use it when no chain is running or the chain is 4 or longer. In the second case it sends the Surge.",
        },
        {
          id: "next-roof",
          title: "Two slots at once: the S is the roof of the second",
          // Diagrams 16 and 17.
          source: hardDrop("T-Spin Forecast"),
          steps: [
            {
              rows: ["....L.SS..", "..LLLSS...", "***XXXXXXX", "X*XXXXXXXX", "XXXXXXXX.X", "XXXXXXXX.X"],
              order: "LST",
              text: "The L is the roof of the first slot. The S lies beside it, and its upper half reaches out over column 8.",
            },
            {
              rows: ["OO..X.XX..", "OOXXXXX***", "XXXXXXXX*X", "XXXXXXXX.X"],
              order: "OT",
              text: "Two rows are gone, and the S has come down to the open column 9. The O fills the row on the left, and the T goes under the S.",
            },
          ],
          end: "Two doubles with five pieces. The second roof was there three pieces before its T.",
        },
        {
          id: "roof-below",
          title: "The first T brings the roof of the second slot down",
          // Diagrams 23 to 28.
          source: hardDrop("T-Spin Forecast"),
          steps: [
            {
              rows: [".....OOXXX", "J....OOXXX", "JJJ***XXXX", "IIII*XXXXX", "...XXXXXXX", "X.XXXXXXXX", "X.XXXXXXXX"],
              order: "OIJT",
              text: "The O is the roof of the upper slot. I and J fill the left side, for the moment right over the lower slot.",
            },
            {
              rows: [".....XXXXX", "X....XXXXX", "***XXXXXXX", "X*XXXXXXXX", "X.XXXXXXXX"],
              order: "T",
              text: "The T has cleared the I and most of the J. Its last block hangs over column 1, and that is the roof here.",
            },
          ],
          end: "Two doubles with five pieces, and column 2 is open again.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "An open column, and over it a row that is three wide or will be after one piece or one clear.",
            "An edge beside it where a piece can lie with a part in the air. At X+ rank S and Z made 56 of 100 roofs, J and L 27 and the O 11.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "The T is in hold or among the next five, and you know where each piece before it goes.",
            "The roof can come first or last, as long as each piece has something to lie on. At X+ rank it was the last part of the slot in 49 of 100 doubles.",
          ],
        },
        {
          title: "When to leave it",
          items: [
            "No T is in sight. At X+ rank half of the slots made that way waited seven pieces or longer for it.",
            "The roof would lie over a well with four rows ready, and the I comes before the T.",
          ],
        },
      ],
    },
  ],
};
