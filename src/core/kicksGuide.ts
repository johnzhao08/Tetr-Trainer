// Kicks: what a turn does when the piece does not fit where it is.
//
// Boards are diagrams of the Hard Drop wiki, numbered from 0 as they come on the
// page. The numbers come from 300 real TETRA LEAGUE matches, November and
// December 2026: placements under a roof that no turn on the spot reaches with
// quarter turns, 999 from B to SS rank, 2,155 at U and X and 17,378 at X+, in
// 90,041, 90,767 and 504,132 pieces. A mirrored piece counts as the same shape.

import type { Guide } from "./guide";
import { hardDrop } from "./sources";

export const KICKS_GUIDE: Guide = {
  id: "kicks",
  title: "Kicks that matter",
  summary: "How a turn moves a piece in under a roof, and the few kicks that nearly all real spins use.",
  skills: ["T-spins", "All-spins", "Finesse"],
  intro:
    "A piece that cannot turn on the spot looks for room next to it. That jump is a kick, and it is how a piece gets " +
    "to places it could never fall into. There are many, but eight shapes make up 98 of 100 that X+ players use, and " +
    "two rules cover most of them.",
  practise: [{ label: "Practise on 40 real boards", start: { kind: "spin", tier: "kicks" } }],
  turns: true,
  basics: {
    title: "How it works",
    points: [
      [
        "A turn tries a few places in a fixed order.",
        "First on the spot, then up to four others, and up to five with a 180. The first one with room counts. If none has room, the piece does not turn.",
      ],
      [
        "From standing to lying: one to the side, one down.",
        "From the way the piece appears: stood up with a turn to the right it then goes right, with a turn to the left it goes left. Which way you turn it next makes no difference to that.",
      ],
      [
        "From lying to standing: two down.",
        "Either straight down, or down and one to the side. From the way the piece appears, a turn to the right takes it left and a turn to the left takes it right. From upside down it is the other way round.",
      ],
      [
        "The places before it must be blocked.",
        "The place straight to the side comes first, so a gap there catches the piece. The T into a triple slot uses the very last place. When a kick you know does not work, look for the cell that is still open.",
      ],
      [
        "The I follows its own order.",
        "It goes one or two to the side, straight or with one or two up or down. Only 2 of 100 of these placements at X+ rank are with an I, so learn the others first.",
      ],
    ],
  },
  table: {
    title: "Which ones real players use",
    columns: ["B to SS", "U and X", "X+"],
    rows: [
      { label: "S or Z lying flat", values: [19, 29, 30], unit: "%" },
      { label: "J or L with the short end up", values: [13, 19, 19], unit: "%" },
      { label: "J or L with the short end down", values: [8, 12, 15], unit: "%" },
      { label: "T standing, mostly in a triple slot", values: [26, 15, 13], unit: "%" },
      { label: "J or L standing on its short end, by a 180", values: [13, 12, 11], unit: "%" },
      { label: "T with its point up", values: [12, 7, 5], unit: "%" },
      { label: "S or Z standing", values: [1, 2, 4], unit: "%" },
      { label: "I lying flat", values: [1, 2, 1], unit: "%" },
      { label: "Such placements per 1,000 pieces", values: [11.1, 23.7, 34.5] },
      { label: "Those that need a 180", values: [1.6, 3.2, 4.4] },
    ],
    note:
      "Counted in 300 TETRA LEAGUE matches: pieces turned in under a roof, where a quarter turn on the spot does not do. " +
      "Now and then a 180 has room there and needs no kick; it counts too. At X+ rank 91 of 100 clear a line, so this is " +
      "not about looks: it is one in 29 pieces, and it keeps Back-to-Back going.",
  },
  cards: [
    {
      id: "lie-down",
      name: "Lie down: one to the side, one down",
      also: "S, Z, J, L and the T with its point up. Stand the piece in the opening beside the roof, then turn it under. About 7 of 10 kicks at X+ rank.",
      examples: [
        {
          id: "s-flat",
          title: "An S under the edge of the stack",
          // Diagrams 133 and 134.
          source: hardDrop("List of twists"),
          steps: [
            {
              rows: ["XXXXX**...", "XXXX**XXXX"],
              order: "S",
              text: "The gap is two wide, and the stack covers the left half of it. Dropped flat, the S would leave a hole there.",
            },
          ],
          end: "The gap is filled, one line is gone and the chain goes on.",
        },
        {
          id: "j-up",
          title: "A J down a shaft and along the row",
          // Diagrams 64 and 65.
          source: hardDrop("List of twists"),
          steps: [
            {
              rows: ["XXX*XXXXXX", "XXX***XXXX"],
              order: "J",
              text: "The opening is one wide, the row below it three. Stand the J in the opening, then turn it back: the long side goes under.",
            },
          ],
          end: "Two lines at once. An L does the same when the row runs to the left.",
        },
        {
          id: "l-down",
          title: "An L with its short end down",
          // Diagrams 88 and 89.
          source: hardDrop("List of twists"),
          steps: [
            {
              rows: ["XXXX..XXXX", "XXX***XXXX", "XXX*XXXXXX"],
              order: "L",
              text: "Stand the L in the opening with the short end at the top, and turn once more the same way. It lies down to the left and fills the cell below.",
            },
          ],
          end: "Two lines, and nothing is left under the roof.",
        },
        {
          id: "t-up",
          title: "A T with its point up",
          // Situation 00000 A, diagrams 2 and 3.
          source: hardDrop("T-Spin Situations 00000 To 05555"),
          steps: [
            {
              rows: ["......SS*.", "XXXXXSS***"],
              order: "ST",
              text: "The S covers one cell of the gap. The T stands at the wall and turns under. It is a mini, enough to keep the chain.",
            },
          ],
          end: "One line, with only bits of S and T left.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: ["An opening in the stack, and at its foot one or two empty cells that something covers."],
        },
        {
          title: "When it does not go in",
          items: [
            "It went to the wrong side. Stand it up with the other turn.",
            "It moved to the side but not down. The cells beside it were open, and that place comes first.",
          ],
        },
      ],
    },
    {
      id: "stand-up",
      name: "Stand up: two down",
      also: "The T into a triple slot, and an S or Z into a tall gap. The piece lies on top and one turn takes it two rows deeper. About 1 of 6 kicks at X+ rank.",
      examples: [
        {
          id: "cannon",
          title: "Double, then triple: the end of a DT Cannon in the middle of a game",
          // Diagrams 0 and 3 to 7.
          source: hardDrop("Double Triple Cannon Setups"),
          steps: [
            {
              rows: [".....XX...", "......X...", "XXXXX.XXXX", "XXXX..XXXX", "XXXX***XXX", "XXXXX*XXXX", "XXXXX.XXXX"],
              order: "T",
              text: "The T lies on the stack, slides under the overhang and turns left. That takes it down into the shaft. It drops one more row and turns again for the double.",
            },
            {
              rows: [".....XX...", "......X...", "XXXXX*XXXX", "XXXX**XXXX", "XXXXX*XXXX"],
              order: "T",
              text: "The double took the two rows it filled, and what stays is a triple slot under the same overhang. Same slide, same turn, and this time the T stays where the kick puts it.",
            },
          ],
          end: "Five lines with two Ts, worth 10 attack and more with Back-to-Back.",
        },
        {
          id: "s-stand",
          title: "An S into a gap three rows high",
          // Diagrams 0 to 4.
          source: hardDrop("Lucy"),
          steps: [
            {
              rows: ["........T.", "XXXXXX*TTT", "XXXXXX**OO", "XXXXXXX*OO"],
              order: "OTS",
              text: "The O and the T build the right side, and the T covers the lowest cell of the gap. The S lies on top and one turn to the left stands it up two rows deeper.",
            },
          ],
          end: "Three lines with an S. Without the T over the gap it would drop in, and that would be no spin.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "For the T: a shaft one wide with a notch in one side, three rows in all, and an overhang above it on the other side.",
            "For the S or Z: a gap in the shape of the piece standing up, with its lower half covered.",
          ],
        },
        {
          title: "What the overhang is for",
          items: ["It blocks the place beside the T, so that the turn goes on to the deep one. Without it the T stays up."],
        },
        {
          title: "Double then triple in real games",
          items: [
            "457 of the 1,686 triples at X+ rank came after the first 28 pieces.",
            "236 of those 457 followed a double with the T before. The two together sent 12 on average.",
            "In 22 of them the slot stood open right after the double, as here. In the others it was finished in between.",
          ],
        },
      ],
    },
    {
      id: "flip",
      name: "Turn it over: the 180",
      also: "J and L standing on their short end. They go down a shaft the wrong way up and turn over at the bottom, where a quarter turn has no room. About 1 of 9 kicks at X+ rank.",
      examples: [
        {
          id: "l-foot",
          title: "An L with its foot under the stack",
          // Diagrams 4 and 5.
          source: hardDrop("Twists with 180-degree"),
          steps: [
            {
              rows: ["...*......", "XXX*XXXXXX", "XXX**XXXXX"],
              order: "L",
              text: "Stand the L with its short end at the top and drop it down the shaft. The 180 brings the short end to the bottom, under the stack.",
            },
          ],
          end: "Two lines, and only one cell sticks out.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: ["A shaft one wide, with one more empty cell beside its foot."],
        },
        {
          title: "What you need",
          items: ["A key for the 180. TETR.IO has one, and so has this app, under Settings."],
        },
      ],
    },
  ],
};
