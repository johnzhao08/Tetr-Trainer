// Getting rid of covered cells: after a triple, after a misdrop, under an
// overhang, and with a plain clear that ends Back-to-Back.
//
// Boards are diagrams of the Hard Drop wiki, numbered from 0 as they come on the
// page, and one moment of a real match. The numbers come from 300 real TETRA
// LEAGUE matches, November and December 2026, with 684,940 pieces, 178,616 cells
// that players covered with a piece of their own and 2,158 T-spin triples.
// Garbage is left out. Ending the chain was compared with keeping it on boards of
// the same height, chain, number of covered cells and garbage on the way, when no
// spin and no quad was at hand: it was ended 8,557 times. A height is the average
// of the ten columns.

import type { Guide } from "./guide";
import { hardDrop, realMatch } from "./sources";

export const CLEAN_UP: Guide = {
  id: "clean-up",
  title: "Cleaning up",
  summary: "What to do after a triple, a misdrop or an overhang you no longer need, and when a plain clear is worth the chain.",
  skills: ["Stacking", "All-spins"],
  intro:
    "Every game leaves covered cells: after a triple, after a piece in the wrong place, under an overhang that never got " +
    "its T. A cell is covered when it is empty and has a block above it. Here is how to open or fill one, and what it costs.",
  practise: [
    { label: "Open covered holes on match boards", start: { kind: "drill", id: "match-repair" } },
    { label: "Fill a gap with a spin", start: { kind: "spin", tier: "all-spin-1" } },
    { label: "Dig without ending the chain", start: { kind: "drill", id: "mini-keeper" } },
  ],
  basics: {
    title: "Is it worth it?",
    points: [
      [
        "Covering a cell is fine, as long as it does not last.",
        "X+ players covered one with 18 of 100 pieces, players from B to SS rank with 10. After seven pieces 89 of 100 such cells were gone at X+ rank, and 78 from B to SS.",
      ],
      [
        "Try to fill it before you clear your way to it.",
        "At X+ rank a T-spin filled 33 of 100 covered cells and a spin of another piece 20. From B to SS rank it was 23 and 7, and 48 had to be opened by a clear above them.",
      ],
      [
        "With an old one, more rounds are lost.",
        "With a cell covered for more than seven pieces, players at U and X rank lost the round within the next 14 pieces in 14.4 of 100 cases. On like boards with nothing older than three pieces it was 9.3. At X+ rank it was 8.4 and 7.",
      ],
      [
        "Ending the chain for it sends less.",
        "Where a plain clear could open a covered cell, X+ players who took it sent 13.6 in 14 pieces. Those who kept the chain sent 15.2. From B to SS rank it was 6.7 and 8.3.",
      ],
      [
        "On a high stack it may be right all the same.",
        "From B to SS rank, with the columns eight rows high on average or higher, 6 of 100 who ended the chain lost the round within 14 pieces, and 12 of 100 who kept it. At X+ rank it was 10 both ways.",
      ],
    ],
  },
  table: {
    title: "What became of covered cells",
    columns: ["B to SS", "U and X", "X+"],
    rows: [
      { label: "Pieces per 100 that covered a cell", values: [10, 15.5, 18.2] },
      { label: "Cells gone within three pieces", values: [51, 58, 61], unit: "%" },
      { label: "Cells gone within seven pieces", values: [78, 87, 89], unit: "%" },
      { label: "Opened by a clear above", values: [48, 36, 35], unit: "%" },
      { label: "Filled by a T-spin", values: [23, 32, 33], unit: "%" },
      { label: "Filled by another spin", values: [7, 15, 20], unit: "%" },
      { label: "Filled by a slide without a spin", values: [10, 10, 6], unit: "%" },
      { label: "Still there at the end of the round", values: [12, 7, 5], unit: "%" },
      { label: "Attack in 14 pieces, chain ended to open one", values: [6.7, 9.9, 13.6] },
      { label: "Attack in 14 pieces, chain kept", values: [8.3, 12.1, 15.2] },
    ],
    note:
      "Counted in 300 TETRA LEAGUE matches, for cells that a player's own piece covered. The comparisons show what went " +
      "together in these matches. They do not prove that one caused the other.",
  },
  cards: [
    {
      id: "triple",
      name: "After a triple",
      also: "The T is gone, and the overhang it went under is still there. On these boards another spin gets in, or a quad takes the rows above.",
      examples: [
        {
          id: "l-under",
          title: "An L turns in under the overhang",
          // Diagram 11.
          source: hardDrop("T-Spin Triple Setups"),
          b2b: 1,
          steps: [
            {
              rows: ["....XXXXXX", "XX..XXXXXX", "X***XXXXXX", "X*XXXXXXXX"],
              order: "L",
              text: "The overhang lies over column 2. The L comes down beside it, turns in under it and clears both rows.",
            },
          ],
          end: "Two rows for one piece, nothing is covered, and the chain goes on.",
        },
        {
          id: "t-under",
          title: "With a T it is a mini",
          // Diagram 10. The page calls it a T-spin single, the game a mini.
          source: hardDrop("T-Spin Triple Setups"),
          b2b: 1,
          steps: [
            {
              rows: ["....XXXXXX", "....XXXXXX", "XX*.XXXXXX", "X***XXXXXX"],
              order: "T",
              text: "The T turns in under the overhang and fills the row. That sends 1 with Back-to-Back running, or 2 with garbage in the row, so do it when no slot for a double is near.",
            },
          ],
          end: "The next row lacks only column 4, and that is open from above.",
        },
        {
          id: "quad-after",
          title: "Leave the cell, and take the rows over it with a quad",
          // Diagrams 26 and 27. The page stops with the I still to come.
          source: hardDrop("Tetris stacking"),
          b2b: 1,
          steps: [
            {
              rows: ["XXXXXXJJJ*", "XXXXXXXXJ*", "XXXXXXXXL*", "XXXXXXXXL*", "XXXXXXX.LL"],
              order: "LJI",
              text: "Column 8 is covered in the lowest row. L and J fill the right side and leave column 10 open. The I clears the four rows above the cell.",
            },
          ],
          end: "Column 8 is open, and Back-to-Back never stopped.",
        },
      ],
      lists: [
        {
          title: "What real players do next",
          items: [
            "At X+ rank the next clear was a T-spin double after 59 of 100 triples, a spin of another piece after 17, a T-spin single after 11 and a quad after 6.",
            "A slot for a full T-spin was there at once on 82 of 100 boards at X+ rank and on 70 from B to SS.",
            "From B to SS rank a plain clear came within seven pieces after 42 of 100 triples, at X+ rank after 14. It ends the chain that the triple carried on.",
          ],
        },
      ],
    },
    {
      id: "misdrop",
      name: "A piece in the wrong place",
      also: "One column too far, and a cell is covered. On these boards the grey piece on top is the misdrop. Look at the cells beside the covered one first.",
      examples: [
        {
          id: "turn-under",
          title: "A cell beside it is open: turn a piece in",
          // Diagrams 7 to 9. The I then goes down the well the page leaves open.
          source: hardDrop("Misdrop"),
          steps: [
            {
              rows: ["......X...", "..ZZXXX...", "XXXZZXXXX*", "XXXXXXXXX*", "XXXXXXXXX*", "XXXXXXXXX*"],
              order: "ZI",
              text: "An L lies over column 5, but column 4 is open. The Z goes in there and turns under the L. Now four rows are ready for the I.",
            },
          ],
          end: "The quad comes as planned. The rest of L and Z covers nothing.",
        },
        {
          id: "row-above",
          title: "The right piece is not coming: clear the one row above it",
          // Diagrams 13 to 16.
          source: hardDrop("Misdrop"),
          steps: [
            {
              rows: ["OOS..X.*..", "OOSSXXX***", "XXXS.XXXX.", "XXXXXXXXX.", "XXXXXXXXX.", "XXXXXXXXX."],
              order: "OSJ",
              text: "A T lies over column 5. Only an L or a Z would turn in from column 4. O, S and J fill the rest of the row the T lies in, and just that row goes.",
            },
          ],
          end: "Column 5 is open again, and so is the well. The single ended the chain if one was running.",
        },
        {
          id: "build-round",
          title: "Build on both sides, and clear the row together with the ones below",
          // Diagrams 3 to 6. Diagram 12 shows the J turned in under the L instead.
          source: hardDrop("Misdrop"),
          steps: [
            {
              rows: [".....X.T..", "JJJXXXTTT*", "XXJ..XXXX*", "XXXXXXXXX*", "XXXXXXXXX*"],
              order: "JTI",
              text: "The L lies over columns 4 and 5. J and T fill its row to the left and right. The I takes that row and the two at the bottom that were ready.",
            },
          ],
          end: "The gap is open again. On this board the J could also have turned in under the L.",
        },
      ],
      lists: [
        {
          title: "Turn in, or clear above?",
          items: [
            "Turn a piece in if a cell next to the covered one is open from above and a piece fits. No row has to go for that.",
            "If none of your next pieces fits, fill the row right above it and clear that one. Every further row on top is one more to clear.",
            "The I may do it when it goes down the well anyway, as on the third board.",
          ],
        },
        {
          title: "What it costs",
          items: [
            "Once in 157 pieces a player from B to SS rank covered a cell although the same piece would have lain flatter, with nothing covered, one column further left or right. Some of these were on purpose.",
            "41 of 100 of those cells were still there after seven pieces, against 22 of all covered cells.",
            "Half of the ones filled by a slide were gone within three pieces. For the ones opened by a clear above it took ten.",
          ],
        },
      ],
    },
    {
      id: "overhang",
      name: "An overhang you do not need",
      also: "The T went somewhere else, or it is far away. Fill the gap with another spin, or make a slot of it after all.",
      examples: [
        {
          id: "two-spins",
          title: "Two spins empty a gap that bends",
          // Diagrams 1 to 6.
          source: hardDrop("Hook"),
          b2b: 1,
          steps: [
            {
              rows: ["..XXXXXXXX", "***XXXXXXX", "XX*XXXXXXX", "X..XXXXXXX"],
              order: "J",
              text: "The gap runs down column 3 and then to the left under a block. The J turns in under the edge at the top and clears two rows.",
            },
            {
              rows: ["**XXXXXXXX", "X**XXXXXXX"],
              order: "Z",
              text: "What is left has the shape of a Z, with one cell of it covered. The Z turns in.",
            },
          ],
          end: "Four rows, two spins and an empty board.",
        },
        {
          id: "one-block",
          title: "A single block over the gap",
          // Diagrams 56 to 59. The T for the gap below is a mini in this game.
          source: hardDrop("Regular T-Spin Single Skimming Setups"),
          b2b: 1,
          steps: [
            {
              rows: ["...X......", "X***XXXXXX", "X*XXXXXXXX", "XXXX..XXXX", "XXXX...XXX"],
              order: "L",
              text: "The block hangs over column 4. The L comes down on the left, turns in under it and clears two rows.",
            },
            {
              rows: ["...X......", "XXXX.*XXXX", "XXXX***XXX"],
              order: "T",
              text: "That opens the next gap. The T turns in under its right edge. It is a mini and keeps the chain.",
            },
          ],
          end: "Three rows, two spins, and column 5 is open.",
        },
        {
          id: "into-slot",
          title: "Turn it into a slot after all",
          source: realMatch("X+", "December 2026"),
          b2b: 1,
          steps: [
            {
              rows: [".........J", "...XX....J", "XXXX***XJJ", "XXXXX*XXXX"],
              order: "JT",
              text: "An S lies with one block in the air over column 5. The row under it is open three wide, and below that one wide. The J fills the right side, and the T goes under the S.",
            },
          ],
          end: "A full double, and nothing is covered any more.",
        },
      ],
      lists: [
        {
          title: "How to tell which way out",
          items: [
            "Three open cells in the covered row and one open cell under their middle: that is a T slot. See whether the two rows can be filled before the T comes.",
            "A gap that goes down and then to the side: look for the J, L, S or Z that has its shape.",
            "No spin fits: open it from above, with a quad if the rows are nearly full.",
          ],
        },
        {
          title: "When to leave it",
          items: [
            "You are about to clear the rows above it anyway, with a quad or a T-spin. Half of all covered cells were gone within three pieces at every rank.",
          ],
        },
      ],
    },
    {
      id: "break",
      name: "A plain clear that ends the chain",
      also: "A single, double or triple without a spin ends Back-to-Back, unless it empties the board. If you pay that price, get something for it. On both boards a chain of 8 is running.",
      examples: [
        {
          id: "restart",
          title: "End it with a clear that leaves the next slot",
          // Diagrams 0 and 5 to 7.
          source: hardDrop("Alternative Line Clear"),
          b2b: 8,
          steps: [
            {
              rows: ["XXXXXXXX.*", "XXXXXXXX**", "XXXXXXXX*X", "XXXXXXXXX.", "XXXXXXXXX."],
              order: "Z",
              text: "The Z clears two rows and ends the chain, and the Surge goes out. The last block of the Z still covers column 10, and the gap beside it is one wide.",
            },
            {
              rows: ["......SS*.", ".....SS**.", "XXXXXXXX*X", "XXXXXXXXX.", "XXXXXXXXX."],
              order: "ST",
              text: "The S lies beside that gap, its upper half one column nearer. The T stands in the gap with its point under the S and clears the row.",
            },
          ],
          end: "A full T-spin single has started the next chain, and column 10 is open.",
        },
        {
          id: "one-for-two",
          title: "One plain clear instead of two",
          // Diagrams 8 and 9.
          source: hardDrop("Alternative Line Clear"),
          b2b: 8,
          steps: [
            {
              rows: ["XX........", "XXLL**XXXX", "XXXL*XXXXX", "XXXL*XXXX.", "XXXXXXXXX.", "XXXXXXXXX."],
              order: "LJ",
              text: "An O would fit at the bottom of the gap, but it clears one row, and the row above needs a second clear. L and J fill the gap together and clear both at once.",
            },
          ],
          end: "Three rows are ready, and column 10 is open.",
        },
      ],
      lists: [
        {
          title: "When it is worth it",
          items: [
            "The columns are eight rows high on average or higher, and neither a spin nor a quad is at hand. From B to SS rank such boards were lost half as often with the clear.",
            "The chain is 8 or longer. At X+ rank players who ended it sent 22.7 in 14 pieces, and those who kept it 20.9. The 22.7 has the Surge in it, which goes out with the clear from a chain of 4 up.",
          ],
        },
        {
          title: "When to leave it",
          items: [
            "The chain is under 4. At X+ rank ending it sent 11 and keeping it 13.6, and the round was lost about as often.",
            "The columns are under eight rows high on average. From B to SS rank ending it sent 5.5 and keeping it 7.6, and at X+ rank 10.9 and 12.4.",
            "A spin or a quad opens the same cell a piece or two later.",
          ],
        },
      ],
    },
  ],
};
