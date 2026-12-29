// Two T-spins from one build: Cut Copy first of all, and how to tell it from
// the Fractal, the Imperial Cross and the Shachiku Train.
//
// Boards are diagrams of the Hard Drop wiki, numbered from 0 as they come on the
// page. The numbers come from 300 real TETRA LEAGUE matches, November and
// December 2026: 1,963 full T-spin doubles and triples from B to SS rank, 4,442
// at U and X and 29,582 at X+. After 234, 270 and 2,356 of them another slot for
// a full double or triple was ready at once. A shape goes by where the middle of
// the second T lies against the first, mirrored ones together: one column aside
// and one row up is the first kind of Cut Copy (402 at X+), one aside and two
// down the second (24), straight down two or three rows a Fractal, two aside and
// one up the train. "Played" means that a T cleared two or three lines there.

import type { Guide } from "./guide";
import type { Goal } from "./puzzle";
import { hardDrop } from "./sources";

const double: Goal = { kind: "tspin", lines: 2 };

export const TWO_T_SPINS: Guide = {
  id: "two-t-spins",
  title: "Two T-spins from one build",
  summary: "Cut Copy and its relatives: the first T clears two rows, and the slot of the next T is there.",
  skills: ["T-spins", "Board vision"],
  intro:
    "Some builds hold two T-spins: once the rows of the first are gone, the slot of the second is there. At X+ rank " +
    "that was so after 8 of 100 full doubles and triples. Late in a round its players mostly get a Fractal or a " +
    "Cut Copy, and this page is about the second.",
  practise: [{ label: "Make two doubles in a row", start: { kind: "spin", tier: "two-doubles" } }],
  basics: {
    title: "Look under the first T",
    points: [
      [
        "Cut Copy: the next slot is one column to the side.",
        "Mostly only its hole lies below. At X+ rank an S or Z lying flat covers that hole in 71 of 100. The first T clears the cover, and the hole becomes the foot of the second T. Each T needs a roof of its own.",
      ],
      [
        "Fractal: the next slot is in the same column, all of it below.",
        "The foot of the first T points at the middle of the second one. A single roof serves both, and it is an S or Z in 68 of 100.",
      ],
      [
        "Imperial Cross: like a Fractal, but the upper gap is one column off.",
        "The first T cannot lie in that gap. It goes in deeper and standing, as for a triple. It takes no piece of its own, only a roof that hangs one cell too far for a Fractal.",
      ],
      [
        "The next T seldom goes to waste.",
        "At X+ rank the T after a Cut Copy made a full double or triple in 84 of 100, in that slot or another. After a double or triple that left no slot it was 47.",
      ],
      [
        "What two doubles send.",
        "The first sends 4, or 5 with Back-to-Back running. The second sends 5, or 6 as the very next piece. That is with no combo before the first and no line clear between them. Garbage in the rows adds 1 to each.",
      ],
    ],
  },
  table: {
    title: "Which second slot was ready",
    columns: ["B to SS", "U and X", "X+"],
    rows: [
      { label: "Triple Double", values: [61, 52, 40], unit: "%" },
      { label: "Fractal", values: [6, 20, 28], unit: "%" },
      { label: "Cut Copy, a hole below", values: [2, 4, 17], unit: "%" },
      { label: "Cut Copy, a whole slot below", values: [0, 0, 1], unit: "%" },
      { label: "STSD", values: [2, 13, 6], unit: "%" },
      { label: "Others", values: [29, 10, 8], unit: "%" },
      { label: "Cut Copies per 10,000 pieces", values: [0.6, 1.3, 8.5] },
    ],
    note:
      "Counted in 300 TETRA LEAGUE matches, right after a full double or triple. Most Triple Doubles come in " +
      "the opening. After piece 28 at X+ rank the Fractal has 39 of 100, the first kind of Cut Copy 28 and the Triple Double 10.",
  },
  cards: [
    {
      id: "hole",
      name: "Cut Copy, first kind: a hole lies below",
      also: "Only the foot of the second slot is saved under the first T. Its wide part is the row right above the first T.",
      examples: [
        {
          id: "one-roof",
          title: "One roof is missing, then both Ts go in",
          // Diagrams 19 to 21.
          source: hardDrop("Cut copy"),
          steps: [
            {
              rows: ["..Z.......", ".ZZ.......", "XZ...XXXXX", "XXX***XXXX", "XXXX*XXXXX", "XXX.XXXXXX"],
              order: "ZT",
              text: "The hole at the bottom is covered already. The Z is the roof for the second T. The first T goes in under the edge on the right.",
            },
            {
              rows: ["..X.......", ".XX.......", "XX***XXXXX", "XXX*XXXXXX"],
              order: "T",
              text: "Two rows are gone, and the hole is open. It is the foot of this T.",
            },
          ],
          end: "Four lines with three pieces, and three cells of the Z are left.",
        },
        {
          id: "from-flat",
          title: "From the start: lay a Z over the hole",
          // Diagrams 0 to 4.
          source: hardDrop("Cut copy"),
          goal: { kind: "chain", steps: [double, double] },
          steps: [
            {
              rows: [".....OO...", "X....OO...", "X**...XXXX", "XX**.XXXXX", "XXX.XXXXXX"],
              order: "OZ",
              text: "The O is the roof of the first slot. The Z covers the hole at the bottom, and the slot beside it is ready.",
            },
            {
              rows: ["..Z.......", ".ZZ..XX..L", "XZ...XXLLL", "XXX***XXXX", "XXXX*XXXXX", "XXX.XXXXXX"],
              order: "ZLT",
              text: "Another Z is the roof for the second T, and the L fills its row beside the O. Only then the first T goes in.",
            },
            {
              rows: ["..X.......", ".XX..XX..X", "XX***XXXXX", "XXX*XXXXXX"],
              order: "T",
              text: "The hole is open again, and the row over it lacks nothing but the T.",
            },
          ],
          end: "Two doubles with six pieces. Bits of the second Z, the O and the L are left.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "A hole one cell wide, and an S or Z that can lie flat over it.",
            "The slot of the first T comes right beside the cover, its foot one column from the hole.",
            "The first roof is on the side away from the hole. The second one goes a row higher.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "Both Ts are in sight when you cover the hole. Of the second slots that got ready at X+ rank, 72 of 100 then took their T, otherwise 55.",
            "You want to hit twice. When the second T was played, it was the very next piece in 46 of 100, and in 80 at most three pieces lay between.",
            "Once the second slot is ready, it seldom goes to waste. In 35 of 100 another spin took cells of it, and only in 3 a plain clear or a piece without a clear did.",
          ],
        },
        {
          title: "How early it is planned",
          items: [
            "More than half of the covers went down six or more pieces before the first T.",
            "When both Ts were played, the later one was then 6 to 12 pieces away in about half, nearer in 31 of 100 and further in 22.",
          ],
        },
        {
          title: "When to leave it",
          items: [
            "After the first T there is no other in hold or among the next five. The second was then played in 24 of 100, against 71 with one in sight.",
          ],
        },
      ],
    },
    {
      id: "slot",
      name: "Cut Copy, second kind: a whole slot lies below",
      also: "Nothing is cut here, so it is also called Uncut Copy. It is rare: 24 of 2,356 second slots at X+ rank, and none at the other ranks.",
      examples: [
        {
          id: "uncut",
          title: "Hang the Z over the edge, then two Ts",
          // Diagrams 6 to 9.
          source: hardDrop("Cut copy"),
          steps: [
            {
              rows: ["XX..ZZXXXX", "XX***ZZXXX", "XXX*XXXXXX", "X...XXXXXX", "XX.XXXXXXX"],
              order: "ZT",
              text: "A whole slot lies at the bottom, mostly covered. The Z is the roof of the one above, which is a column further right.",
            },
            {
              rows: ["XX..XXXXXX", "X***XXXXXX", "XX*XXXXXXX"],
              order: "T",
              text: "The opening is the same. Its left edge is the roof now, where the Z on the right was the roof before.",
            },
          ],
          end: "Four lines with three pieces, and one row with a gap two wide.",
        },
        {
          id: "cave",
          title: "Build both slots with four pieces",
          // Diagrams 10 to 14.
          source: hardDrop("Cut copy"),
          steps: [
            {
              rows: ["OO..S.....", "OO..SSXXXX", "ZZ***SXXXX", "XZZ*JXXXXX", "X...JXXXXX", "XX.JJXXXXX"],
              order: "JZOST",
              text: "The J makes the lower slot, and the Z goes over it. The O and the S are the two roofs, one on each side.",
            },
            {
              rows: ["XX..X.....", "XX..XXXXXX", "X***XXXXXX", "XX*XXXXXXX"],
              order: "T",
              text: "Nothing has to be added. The S on the right was the roof before, now it is the O on the left.",
            },
          ],
          end: "Two doubles with six pieces, and no other piece between them.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "A T slot is there, and another fits right on top of it, one column to the side.",
            "Two roofs at the same height, one on each side of an opening two wide.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "The lower slot is ready and no T is in sight. You can go on stacking over it.",
            "In the 24 cases at X+ rank the second T was played 19 times, seven times as the very next piece.",
          ],
        },
        {
          title: "When to leave it",
          items: ["Your pieces fit straight over the slot as well. Then it is a Fractal, and that needs one roof, not two."],
        },
      ],
    },
    {
      id: "more",
      name: "Three in a row, and with a donation",
      also: "Good to know, but not to wait for: at X+ rank 264 Cut Copies were played to the end, and after 3 of them a third slot was ready.",
      examples: [
        {
          id: "three",
          title: "Both kinds at once: three doubles from one bag and two more Ts",
          // Diagrams 32 to 35.
          source: hardDrop("Cut copy"),
          steps: [
            {
              rows: [
                "..Z.......", ".ZZ..LLLXX", "JZ...LOOXX", "JJJ***OOXX",
                "IIII*SSXXX", "XXX.SSXXXX", "XXX...XXXX", "XXXX.XXXXX",
              ],
              order: "SIJZOLT",
              text: "The S goes over the slot at the bottom, and the I over the hole beside the S. J and O fill the row, Z and L are the roofs.",
            },
            {
              rows: ["..X.......", ".XX..XXXXX", "XX***XXXXX", "XXX*XXXXXX", "XXX...XXXX", "XXXX.XXXXX"],
              order: "T",
              text: "The first kind: the hole that lay under the I is the foot of this T.",
            },
            {
              rows: ["..X.......", ".XX..XXXXX", "XXX***XXXX", "XXXX*XXXXX"],
              order: "T",
              text: "The second kind: the slot from the start is open again, and the L on the right is its roof.",
            },
          ],
          end: "Six lines with nine pieces.",
        },
        {
          id: "donation",
          title: "One T opens the hole and the side column",
          // Diagram 37.
          source: hardDrop("Cut copy"),
          steps: [
            {
              rows: [".....OO.L.", ".....OO.L.", "XZZ***SSLL", "XXZZ*SSXJJ", "XX...XXXJ.", "XXX.XXXXJ."],
              order: "SJZOLT",
              text: "The Z covers column 4, the J and the L cover column 10. The T clears all of these covers.",
            },
          ],
          end: "Both columns are open. The slot below still needs a roof and something in column 10 before the next T.",
        },
      ],
      lists: [
        {
          title: "When it is good",
          items: [
            "The hole is an open column. Then the first T is a donation too, as in 18 of 100 of the first kind at X+ rank. See Donations in the Library.",
          ],
        },
        {
          title: "When to leave it",
          items: ["You have no T in hold. Every bag has one T, so three of them come from three bags."],
        },
      ],
    },
    {
      id: "train",
      name: "The hole two columns aside: Shachiku Train",
      also: "The next relative of the Cut Copy. Here the open column stays covered until the second T. More about covers under Donations in the Library.",
      examples: [
        {
          id: "train",
          title: "S and L over the side column, and a Z for each T",
          // Diagrams 0 to 3.
          source: hardDrop("Shachiku Train"),
          steps: [
            {
              rows: [
                ".....Z....", "XXXXZZ....", "XXXXZ***LL", "XXXXXX*SSL",
                "XXXXXXSS.L", "XXXXXXXXX.", "XXXXXXXXX.", "XXXXXXXXX.",
              ],
              order: "SLZT",
              text: "The S lies flat and leaves a hole under its end, two columns from the foot of the T. The L hooks over it, and the Z is the roof.",
            },
            {
              rows: [
                ".......Z..", ".....XZZ..", "XXXXXXZ***", "XXXXXXXX*X", "XXXXXXXXX.", "XXXXXXXXX.", "XXXXXXXXX.",
              ],
              order: "ZT",
              text: "Another Z fills the cell over the first foot and is the roof as well. Then the hole takes the second T.",
            },
          ],
          end: "Two doubles, and column 10 is open again, three rows deep.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: ["An S lies flat with a hole under its end, and an L hooks over the S. Mirrored it is a Z and a J."],
        },
        {
          title: "When it is good",
          items: ["You cover an open column anyway. At X+ rank 29 of 100 such pairs of doubles began with a donation."],
        },
        {
          title: "When to leave it",
          items: [
            "You need the second double at once. The cell over the first foot has to be filled before it, so in 274 pairs at X+ rank it was never ready right away.",
          ],
        },
      ],
    },
  ],
};
