// Spins with S, Z, J, L and I, told apart by how the piece ends up.
//
// Boards are diagrams of the Hard Drop wiki, numbered from 0 as they come on the
// page. The numbers come from 300 real TETRA LEAGUE matches, November and
// December 2026: 601 of these spins from B to SS rank, 2,075 at U and X and
// 19,371 at X+, in 90,041, 90,767 and 504,132 pieces. A mirrored spin counts as
// the same shape. "Made the roof" is the youngest piece right above the spin.

import type { Guide } from "./guide";
import { hardDrop } from "./sources";

export const ALL_SPINS: Guide = {
  id: "all-spins",
  title: "Spins of the other pieces",
  summary: "Clear lines with an S, Z, J, L or I and keep Back-to-Back: the shapes real players use, and how to set them up.",
  skills: ["All-spins", "Board vision"],
  intro:
    "In TETRA LEAGUE every piece but the O can spin. The spin counts when a rotation was the last thing the piece did, " +
    "and it then cannot move left, right or up. It sends little, but the lines go and Back-to-Back stays.",
  practise: [
    { label: "Find one with the piece in hand", start: { kind: "spin", tier: "all-spin-1" } },
    { label: "Set one up yourself", start: { kind: "spin", tier: "all-spin-2" } },
  ],
  basics: {
    title: "What they are for",
    points: [
      [
        "Clearing lines without losing the chain.",
        "A plain single, double or triple ends Back-to-Back. The same lines by a spin raise it by one. At X+ rank the chain was running before 87 of 100 of these spins.",
      ],
      [
        "Not for the attack.",
        "A single sends nothing, a double 1 line and a triple 2, and each 1 more while Back-to-Back runs. A full T-spin double sends 4.",
      ],
      [
        "The T is usually away.",
        "At X+ rank the player had a T in hand or in hold in 23 of 100 of these spins, against 37 of 100 turns in general. With a T ready, look for the T-spin first.",
      ],
      [
        "The roof has to be there first.",
        "Something must lie over the slot, or the piece could move up again. At X+ rank the piece played right before made that roof in 39 of 100, and one of the last three did in 70.",
      ],
      [
        "Plan it one piece ahead.",
        "When a plain clear ended the chain, a spin with the piece in hand or in hold was there instead only 4 times in 100. The time to look is the turn before.",
      ],
    ],
  },
  table: {
    title: "Which ones real players make",
    columns: ["B to SS", "U and X", "X+"],
    rows: [
      { label: "S or Z lying flat", values: [55, 53, 52], unit: "%" },
      { label: "J or L with the short end up", values: [17, 18, 16], unit: "%" },
      { label: "J or L with the short end down", values: [11, 12, 15], unit: "%" },
      { label: "J or L standing", values: [12, 9, 8], unit: "%" },
      { label: "S or Z standing", values: [3, 4, 6], unit: "%" },
      { label: "I", values: [2, 3, 3], unit: "%" },
      { label: "Spins per 1,000 pieces", values: [6.7, 22.9, 38.4] },
    ],
    note:
      "Counted in 300 TETRA LEAGUE matches. Two of three clear one line. The gap between the ranks is large: " +
      "X+ players make nearly six times as many as players from B to SS.",
  },
  cards: [
    {
      id: "flat",
      name: "S or Z lying flat",
      also: "More than half of all these spins. The piece drops beside the roof standing, and one turn puts it under.",
      examples: [
        {
          id: "hook",
          title: "Lay the roof, then spin the S for a double",
          // Diagram 18.
          source: hardDrop("Hook"),
          steps: [
            {
              rows: [".......Z..", "......ZZT.", "IIII**ZTTT", "XXX**XXXXX"],
              order: "ITZS",
              text: "The I lies one cell over the slot. That is the roof. T and Z fill the row, then the S turns in.",
            },
          ],
          end: "Both rows are gone and Back-to-Back goes on. A plain S would have left a hole under the I.",
        },
        {
          id: "passage",
          title: "S/Z Passage: a Z-spin single opens a T-spin double",
          // Diagrams 1 to 5.
          source: hardDrop("S/Z Passage"),
          steps: [
            {
              rows: ["J.........", "JJJ.......", "XX**.XXXXX", "XXX**XXXXX"],
              order: "JZ",
              text: "The J is the roof. The Z turns in under it and clears one line.",
            },
            {
              rows: [".....S....", "X....SS..L", "XXX***SLLL", "XXXX*XXXXX"],
              order: "SLT",
              text: "The Z leaves a gap one wide, the bottom of a T slot. The S lies over it as the roof and the L fills the row. The T stands, drops and turns in.",
            },
          ],
          end: "Three lines and two spins. That is what to look for: a single that leaves the bottom of a slot for the T.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "A gap two wide on one row, and two wide one cell further to the side on the row below.",
            "Room beside the roof for the piece to come down standing.",
            "It never needs a 180: a turn left or a turn right does it.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "The S or Z has no flat place and would leave a hole. Covered by a roof, that hole is a spin.",
            "The clear leaves the bottom of a T slot, as in the passage.",
          ],
        },
        {
          title: "When to leave it",
          items: ["The T goes into the same slot and clears as much. Then keep the slot for the T."],
        },
      ],
    },
    {
      id: "up",
      name: "J or L with the short end up",
      also: "The three long cells lie at the bottom, two of them under the roof. It turns in from standing.",
      examples: [
        {
          id: "point-up",
          title: "Lay the I as a roof, then spin the L for a double",
          // Diagram 25.
          source: hardDrop("Glitter Brooch"),
          steps: [
            {
              rows: ["IIII*XXXXX", "XX***XXXXX"],
              order: "IL",
              text: "The I covers two cells of the gap. The L stands in the hole that is left and turns under it.",
            },
          ],
          end: "Two pieces, two lines, and the board below is untouched.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "A gap three wide with a one-wide opening over one of its ends.",
            "The opening is at the end where the short end of the J or L points up.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "Something slipped over a gap three wide. If the opening is at the right end, the J or L cleans it up at once.",
            "78 of 100 at X+ rank clear one line, so only the row of the long side has to be full.",
          ],
        },
        {
          title: "When to leave it",
          items: ["The opening is over the middle of the gap. That is a T slot, and a T-spin double sends four times as much."],
        },
      ],
    },
    {
      id: "down",
      name: "J or L with the short end down",
      also: "The long side lies on top and the short end reaches one row down. Mostly doubles.",
      examples: [
        {
          id: "point-down",
          title: "Put the O over the corner, then spin the L for a double",
          // Diagram 7.
          source: hardDrop("One-Piece Wonders"),
          steps: [
            {
              rows: ["..OO......", "..OO......", "***XXXXXXX", "*XXXXXXXXX"],
              order: "OL",
              text: "The O covers the third cell of the gap. The L drops in beside it and turns until it is flat.",
            },
          ],
          end: "One roof made a double. Without the O the same L would have been a plain double, and the end of the chain.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "The place where a J or L would fit perfectly for two lines, with nothing over it yet.",
            "A piece you want to put next to it anyway, which can hang one cell over that place.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "The cell for the short end is the hole of a garbage line. At X+ rank 28 of 100 of these cleared garbage, so you dig and keep the chain.",
          ],
        },
        {
          title: "When to leave it",
          items: ["The roof piece leaves a hole or a tower once the lines are gone. Look at the board after the clear, not before."],
        },
      ],
    },
    {
      id: "foot",
      name: "J or L standing, with its foot under the roof",
      also: "The one shape for the 180 key: 98 of 100 of these need it at X+ rank.",
      examples: [
        {
          id: "cave",
          title: "Three spins in one cave: J single, L double, J double",
          // Diagrams 0 and 6 to 8.
          source: hardDrop("J-den"),
          steps: [
            {
              rows: ["XXXX*.XXXX", "XXXX***XXX", "XXXXX..XXX", "XXXXXX.XXX", "XXXXX..XXX"],
              order: "J",
              text: "First a J with its short end up, the shape of its own card on this page. It clears one line and leaves a well with a foot.",
            },
            {
              rows: [".....*....", "XXXXX*XXXX", "XXXXX**XXX", "XXXXXX.XXX", "XXXXX..XXX"],
              order: "L",
              text: "The L comes down standing with its short end on top, and a 180 puts that end into the corner.",
            },
            {
              rows: [".....X*...", "XXXXXX*XXX", "XXXXX**XXX"],
              order: "J",
              text: "The next corner is on the other side, so it takes a J. Again standing, then a 180.",
            },
          ],
          end: "Five lines without a T, and Back-to-Back is three higher.",
        },
        {
          id: "j-den",
          title: "J-den: a J-spin double, then a T-spin double",
          // Diagrams 0, 2 and 3.
          source: hardDrop("J-den"),
          steps: [
            {
              rows: ["XXXX..XXXX", "XXXX...XXX", "XXXXX.*XXX", "XXXXXX*XXX", "XXXXX**XXX"],
              order: "J",
              text: "The same cave with the J deeper down. There is room for two turns to the right here, so it works without a 180.",
            },
            {
              rows: ["XXXX..XXXX", "XXXX***XXX", "XXXXX*XXXX"],
              order: "T",
              text: "What is left of the J is one side of a T slot. The T comes down standing and turns in.",
            },
          ],
          end: "Four lines, two spins and the chain two higher.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "A well one wide that is two wide at its foot.",
            "The J or L fits when its short end is at the bottom, on the side of that extra cell.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "The corner is there already. No other piece fills it without a hole.",
            "The well below or beside it is yours. Garbage has one hole a row, so it never makes this corner.",
          ],
        },
        {
          title: "When to leave it",
          items: ["You play without a 180 key. Then fill the corner before you cover it."],
        },
      ],
    },
    {
      id: "standing",
      name: "S or Z standing",
      also: "The only common one that clears three lines: 23 of 100 of them do at X+ rank.",
      examples: [
        {
          id: "standing",
          title: "Hang the T over the well, then spin the S for a triple",
          // Diagram 55.
          source: hardDrop("ZST/SST Stacking"),
          steps: [
            {
              rows: ["......T...", "XXXX*TTXXX", "XXXX**TXXX", "XXXXX*XXXX", "XXXXX.XXXX", "XXXXX.XXXX", "XXXXX.XXXX", "XXXXX.XXXX"],
              order: "TS",
              text: "The T stands at the side with its point over the well. The S turns in under the point.",
            },
          ],
          end: "Three lines are gone and the well is still open for a quad.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: [
            "A gap two wide that narrows to one, next to or right over your well.",
            "A piece whose end can hang one cell over the narrow side.",
          ],
        },
        {
          title: "When it is good",
          items: [
            "The rows over your well are full, but no I is in sight. The triple takes three of them and keeps the chain.",
            "The lowest cell can go into the hole of a garbage line. 32 of 100 of these cleared garbage at X+ rank.",
          ],
        },
        {
          title: "When to leave it",
          items: ["An I is near. A quad sends 4, this sends 2."],
        },
      ],
    },
    {
      id: "i",
      name: "I",
      also: "Rare at every rank. It is worth knowing for the one shape below: the I lies flat under a roof.",
      examples: [
        {
          id: "flat",
          title: "Cover a gap four wide, then spin the I in",
          // Diagram 9.
          source: hardDrop("Nuki"),
          steps: [
            {
              rows: ["X.........", "X....ZZ.XX", "XXX...ZZXX", "XXX****XXX", "XXXX.XXXXX", "XXXX.XXXXX", "XXXX.XXXXX"],
              order: "ZI",
              text: "The Z hangs over the right end of the gap. The I comes down standing and turns flat under it.",
            },
          ],
          end: "One line, and the well below is open again.",
        },
      ],
      lists: [
        {
          title: "How to spot it",
          items: ["A gap four wide on one row, with your I coming and nothing better to do with it."],
        },
        {
          title: "When to leave it",
          items: ["Nearly always, if a quad is close. An I is worth most down the well."],
        },
      ],
    },
  ],
};
