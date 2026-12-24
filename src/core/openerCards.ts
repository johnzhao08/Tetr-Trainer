// The T-spin openers a player meets most, as somebody facing them sees them: the
// board just before each spin, and when its attack comes.
//
// Boards are copied from diagrams. "X" is stacked in an earlier bag, "*" is
// where the T spins in. Hard Drop marks those cells itself; for LST they are the
// T of the next diagram on the page, or of the step the text describes.
// tests/openerCards.test.ts checks every spin and its attack in the engine.
//
// Every picture with a piece shows whole bags, so it is a multiple of 7. Real players
// spin at the same pieces, but for the double after the triple: that one comes at
// piece 25. Middle values of 300 TETRA LEAGUE matches, B to X+ (December 2026,
// 5,591 starts): 805 start with a T-spin single, double and triple, 543 with
// three doubles.

export type OpenerStep = {
  /** Pieces placed, the T of the picture included. Left out for a pattern that keeps coming back. */
  piece?: number;
  /** Top-down rows. */
  rows: readonly string[];
  /** Null for a bag that sends nothing. */
  spin: { lines: 1 | 2 | 3; attack: number } | null;
};
export type OpenerCard = {
  id: string;
  name: string;
  also: string;
  steps: readonly OpenerStep[];
  spot: readonly string[];
  answer: readonly string[];
  source: { title: string; url: string };
};

export const OPENER_CARDS: readonly OpenerCard[] = [
  {
    id: "sdpc-c-spin",
    name: "SDPC C-Spin",
    also: "Also called SDPC Spin. Stickspin attacks in the same order. 14 of 100 real rounds start with these three spins, more than with any other three.",
    steps: [
      {
        piece: 7, // Diagram 0.
        rows: ["........S.", "I.......SS", "ILJ...***S", "ILJJJZZ*OO", "ILL...ZZOO"],
        spin: { lines: 1, attack: 2 },
      },
      {
        piece: 14, // Diagram 3.
        rows: [".........I", ".J.....OOI", ".J....SOOI", "JJ.L..SSXI", "XLLL***SXX", "XXXZZ*XXXX", "XXX.ZZXXXX"],
        spin: { lines: 2, attack: 5 },
      },
      {
        piece: 21, // Diagram 5, the build that is always possible.
        rows: ["........S.", "..Z.....SS", "IZZ....OOS", "IZ.....OOX", "IX*LLJJXXX", "IX**LJXXXX", "XX*XLJXXXX", "XXX.XXXXXX"],
        spin: { lines: 3, attack: 7 },
      },
      {
        piece: 28, // Diagram 8, one way to go on.
        rows: [".......S.I", ".......SSI", "......LLSI", "OOZZ***LXI", "OOXZZ*JLXX", "XXX...JXXX", "XX...JJXXX", "XXX.XXXXXX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "The first T-spin clears one line and sends 2, so it does not look like much yet.",
      "After the double there is a narrow shaft near one side with a step in it. The triple goes there.",
    ],
    answer: [
      "Get ready for the triple at piece 21 or 22. The next double often comes before its bag is finished, around piece 25. Below U rank about 11 lines came between pieces 22 and 28. Keep your stack low until then, and hold back an attack to cancel with.",
      "Keep sending. In 65 such rounds below U rank, those who won had made 15 lines and cleared 5 garbage rows by the opponent's 35th piece, those who lost 12 and 2.",
    ],
    source: { title: "Hard Drop: SDPC Spin", url: "https://harddrop.com/wiki/SDPC_Spin" },
  },
  {
    id: "mechanical-tsd",
    name: "Mechanical T-spin doubles",
    also: "Also called T-spin factory. The same shape is built again in every bag, and SDPC can turn into it.",
    steps: [
      {
        piece: 7, // Version 2, diagram 7.
        rows: ["JJZ.......", "JZZ......I", "JZ...SSLLI", "TTT.SSOOLI", ".T....OOLI"],
        spin: null,
      },
      {
        piece: 14, // Diagram 8.
        rows: ["JJZ......I", "JZZ......I", "JZ***SSLLI", "XXX*SSOOLI", "XXX...OOLX", "XX...XXXXX", "XXX.XXXXXX", ".X....XXXX"],
        spin: { lines: 2, attack: 4 },
      },
      {
        piece: 21, // Diagram 9.
        rows: [".........I", "JJZ......I", "JZZ......I", "JZ***SSLLI", "XXX*SSOOLX", "XXX...OOLX", "XXX...XXXX", "XX...XXXXX", "XXX.XXXXXX", ".X....XXXX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "The T of the first bag is laid down without a spin, so the first 7 pieces send nothing.",
      "Then you see the same slot in every bag, over gaps shaped like hearts, with I pieces standing at the edge.",
    ],
    answer: [
      "Attack in the first 13 pieces, before theirs starts.",
      "The gaps rise by a row with every bag, the I pieces by two. Such a stack is tall and full of covered holes, so garbage under it is hard to dig out. Send yours early.",
      "It sends 4 or 5 lines a bag and has no spike. A T-spin double or a quad of your own in each bag keeps up with it.",
    ],
    source: { title: "Hard Drop: Mechanical TSD", url: "https://harddrop.com/wiki/Mechanical_TSD" },
  },
  {
    id: "lst",
    name: "LST stacking",
    also: "Often started from TKI, as here. 10 of 100 real rounds start with three T-spin doubles in a row, from this or another stack.",
    steps: [
      {
        piece: 7, // Diagram 11, "First and Second TSD".
        rows: ["...JJJ....", "L..ZZJS...", "L***ZZSSOO", "LL*IIIISOO"],
        spin: { lines: 2, attack: 4 },
      },
      {
        piece: 14, // Diagram 19, with the T of diagram 20.
        rows: ["......I...", "...ZZ.IJJJ", "S***ZZIOOJ", "SS*XXXIOOL", "XS.XXXXLLL"],
        spin: { lines: 2, attack: 5 },
      },
      {
        // Diagram 3, "Basics": the top 8 of its 16 rows, so no piece to go with it.
        rows: ["L.........", "L.........", "LL........", "S***ZXXXXX", "SS*ZZXXXXX", "LS.ZJXXXXX", "L...JXXXXX", "LL.JJXXXXX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "The third column from one side stays open from the first bag on.",
      "From the third bag on, L and S pieces take turns in the two columns beside it, or J and Z when it is mirrored.",
    ],
    answer: [
      "Do not wait for it to end. It has no spike and no pause: 4 or 5 lines every 7 pieces, as long as the T pieces come.",
      "Make attack from the start. In 42 rounds below U rank against three doubles in a row, those who won had made 18 lines by the opponent's 35th piece, those who lost 11.",
    ],
    source: { title: "four.lol: LST Stacking", url: "https://four.lol/stacking/lst" },
  },
];
