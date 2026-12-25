// The openers a player meets most, as somebody facing them sees them: the board
// just before each attack, and when it comes.
//
// Boards are copied from diagrams, numbered from 0 as they come on the page. "X"
// is stacked in an earlier bag, "*" is where the T spins in: marked in the
// diagram, or the T of the next one, or of the step the text describes. Where a
// page has no board for a step, it is the one most real players of that opener
// had. tests/openerCards.test.ts checks every spin and its attack in the engine,
// and that the pieces named can make the picture.
//
// The numbers come from the 5,591 starts in 300 real TETRA LEAGUE matches,
// November and December 2026. A start counts for an opener when `openerOf` in
// openerNames.ts names it: the pieces of the first bag, one in hold at most, lie
// as in one of its diagrams, mirrored or not.
// Pieces and lines are middle values, and lines per bag averages.

export type OpenerStep = {
  /** Pieces placed, the T of the picture included. Left out for a pattern that keeps coming back. */
  piece?: number;
  /** Top-down rows. */
  rows: readonly string[];
  /** Null for a bag that sends nothing, and for an all clear. */
  spin: { lines: 1 | 2 | 3; attack: number } | null;
  /** The least and the most lines it sends when the board is empty after this. */
  allClear?: readonly [least: number, most: number];
  /** The way on when the all clear of the last picture does not happen. */
  otherwise?: true;
  /** Lines they cleared with a T-spin since the last picture they had, when none shows it. */
  between?: 1 | 2;
};
export type OpenerCard = {
  id: string;
  name: string;
  also: string;
  /** In how many of 100 starts: from B to SS rank (929), at U and X (887) and at X+ (3,775). */
  share: readonly [low: number, middle: number, top: number];
  /** Lines of attack in each of the first four bags; left out when too few were seen. */
  bags?: readonly [number, number, number, number];
  steps: readonly OpenerStep[];
  spot: readonly string[];
  answer: readonly string[];
  sources: readonly { title: string; url?: string }[];
};

const REAL_MATCH = { title: "a real TETRA LEAGUE match, X+ rank, December 2026" };
const MOUNTAINOUS = { title: "Hard Drop: Mountainous Stacking", url: "https://harddrop.com/wiki/Mountainous_Stacking" };

export const OPENER_CARDS: readonly OpenerCard[] = [
  {
    id: "sdpc-c-spin",
    name: "SDPC C-Spin",
    also: "Also called SDPC Spin. Stickspin attacks in the same order. 54 of 100 who build this first bag go on with these three spins, 14 of 100 of all starts. No other three attacks are as common.",
    share: [14.1, 24.4, 29.9],
    bags: [2, 4, 5, 7],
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
    sources: [{ title: "Hard Drop: SDPC Spin", url: "https://harddrop.com/wiki/SDPC_Spin" }],
  },
  {
    id: "pco",
    name: "Perfect clear opener",
    also: "Also called PCO. It is built to empty the board with the 10th piece, but only 6 of 100 had done so by piece 11. The others stack on and go for T-spins.",
    share: [3.8, 21.6, 16.6],
    bags: [0, 3, 5, 6],
    steps: [
      {
        piece: 7, // four.lol, diagram 1.
        rows: ["LLLI....SS", "LOOI...SST", "JOOI..ZZTT", "JJJI...ZZT"],
        spin: null,
      },
      {
        piece: 10, // four.lol, diagram 4: one of many ways to fill it.
        rows: ["XXXIITTTXX", "XXXIILTXXX", "XXXIILXXXX", "XXXIILLXXX"],
        spin: null,
        allClear: [6, 9],
      },
      {
        // The most common way on without an all clear, in 23 real rounds.
        piece: 14,
        rows: ["S........I", "SS.......I", "JS....ZOOI", "JJJ..ZZOOI", "XX...ZXXXX", "XXX***XXXX", "XXXX*LXXXX"],
        spin: { lines: 2, attack: 5 },
        otherwise: true,
        between: 1,
      },
    ],
    spot: [
      "Two blocks of four rows with a gap between them. L, J, O and I fill one side, S, T and Z make a slope on the other.",
      "The first T is laid down without a spin, so the first 7 pieces send nothing.",
    ],
    answer: [
      "Send something early. Garbage that lands before their 10th piece spoils the all clear.",
      "Have an attack ready at their 10th piece. An all clear sends 5 lines on top of the clear itself.",
      "If they stack on, the first big attack comes around piece 16, and another about every 7 pieces.",
    ],
    sources: [{ title: "four.lol: Perfect Clear Opener", url: "https://four.lol/perfect-clears/opener" }, REAL_MATCH],
  },
  {
    id: "tki",
    name: "TKI-3 and its relatives",
    also: "A T-spin double with the very first T. Relatives with the same plan are Reliable TSD, Trustworthy DT and Ajanba TSD.",
    share: [2.8, 9.6, 11.7],
    bags: [3, 5, 4, 6],
    steps: [
      {
        piece: 7, // four.lol, diagram 0, with the T of diagram 13.
        rows: [".......J..", "L..ZZ.SJJJ", "L***ZZSSOO", "LL*IIIISOO"],
        spin: { lines: 2, attack: 4 },
      },
      {
        // The most common second double, in 20 real rounds.
        piece: 13,
        rows: ["I.........", "I......OOJ", "IL.SS..OOJ", "ILSS***XJJ", "XLLXX*XXXX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "An I piece lies flat on the floor, with the slot for the T right beside it.",
      "4 lines with the 7th piece. Besides LST, which starts the same way, no other common opener sends that much so early.",
    ],
    answer: [
      "Do not stack high in the first bag, since 4 lines come at piece 7 and 5 more by piece 14.",
      "Answer at once, even with a small attack. In your first 14 pieces every line you make cancels 2 when you are behind.",
      "After that it has no spike, about 5 lines a bag. A T-spin double or a quad of your own in each bag keeps up with it.",
    ],
    sources: [{ title: "four.lol: TKI-3", url: "https://four.lol/openers/tki" }, REAL_MATCH],
  },
  {
    id: "lst",
    name: "LST stacking",
    also: "Started from a TKI with a flat top, as here. 65 of 100 who start like this make their first three attacks with T-spin doubles.",
    share: [5.9, 9.9, 6.9],
    bags: [3, 4, 4, 5],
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
    sources: [{ title: "four.lol: LST Stacking", url: "https://four.lol/stacking/lst" }],
  },
  {
    id: "mountainous-2",
    name: "Mountainous Stacking 2",
    also: "A T-spin triple with the second T and a double right after it. The older Mountainous Stacking, or ITO Cannon, has the same outline.",
    share: [1.6, 5.2, 5.5],
    bags: [0, 3, 9, 5],
    steps: [
      {
        piece: 6, // Diagram 53, with the L in hold.
        rows: ["IS........", "ISS....T..", "IJS.ZZTTOO", "IJJJ.ZZTOO"],
        spin: null,
      },
      {
        piece: 14, // Diagram 65, setup C. A quarter of them had this board.
        rows: ["JJOO......", "JSOO..L..I", "JSS...LLLI", "XXS*ZZLLLI", "XXX**ZZXLI", "XXX*XXXXXX", "XXXX.XXXXX"],
        spin: { lines: 3, attack: 6 },
      },
      {
        piece: 15, // Diagram 66, with the T of diagram 67.
        rows: ["JJOO......", "JSOO..L..I", "JSS***LLLI", "XXXX*XXXXX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "The first T stands on the floor next to the O and sends nothing.",
      "After the second bag there is a shaft three rows deep with a step in it. The triple goes there, and the next double sits right on top.",
    ],
    answer: [
      "Attack in the first 13 pieces, before theirs starts.",
      "Then keep your stack low and save an attack to cancel with. 6 and 5 lines come within a few pieces, 9 on average in the third bag.",
      "In 61 rounds below U rank against openers with this plan, those who won had made 18 lines by the opponent's 35th piece, those who lost 14.",
      "14 of 100 also clear the whole board, nearly always with piece 20.",
    ],
    sources: [MOUNTAINOUS],
  },
  {
    id: "gamushiro",
    name: "Gamushiro",
    also: "Also called Gamushiro Stacking. The plan of Mountainous Stacking 2 with another first bag. Nobody below U rank used it.",
    share: [0, 1.6, 2.7],
    bags: [0, 4, 7, 4],
    steps: [
      {
        piece: 7, // four.lol, diagram 0.
        rows: ["........L.", "S......IL.", "SS....TILL", "JS.ZZTTIOO", "JJJ.ZZTIOO"],
        spin: null,
      },
      {
        piece: 14, // four.lol, diagram 4, with the T that Hard Drop marks in its diagram 2.
        rows: ["I.......LL", "I.......LL", "IJJ.....LL", "IJ....SSLL", "XJ*ZZSSXOO", "XX**ZZXXOO", "XX*XXXXXXX", "XXX.XXXXXX"],
        spin: { lines: 3, attack: 6 },
      },
      {
        // The most common next double, in 4 real rounds; these differ a lot.
        piece: 20,
        rows: [".........J", "......LLLJ", "......LXJJ", "XOO....XXX", "XOO...ZXXX", "XXX..ZZXXX", "XX***ZXXXX", "XXX*XXXXXX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "An I stands between the T and the O, with the L on top of the O.",
      "The first T is laid down without a spin, so the first 7 pieces send nothing.",
    ],
    answer: [
      "Attack in the first 13 pieces, before theirs starts, and be ready for 6 lines at piece 14.",
      "The next double takes longer than after Mountainous Stacking 2, about 6 pieces. Use that gap to send back.",
    ],
    sources: [
      { title: "four.lol: Gamushiro", url: "https://four.lol/openers/gamushiro" },
      { title: "Hard Drop: Gamushiro Stacking", url: "https://harddrop.com/wiki/Gamushiro_Stacking" },
      REAL_MATCH,
    ],
  },
  {
    id: "stray-cannon",
    name: "Stray Cannon",
    also: "The plan of Mountainous Stacking 2 again. The second bag often ends in the very same shape.",
    share: [1.7, 0.2, 2.5],
    bags: [0, 3, 8, 5],
    steps: [
      {
        piece: 6, // Diagram 0, with the S or Z in hold.
        rows: ["I.........", "ILS.T..J..", "ILSSTT.JOO", "ILLST.JJOO"],
        spin: null,
      },
      {
        piece: 14, // Diagram 2.
        rows: ["......OOJI", "S..Z..OOJI", "SSZZ...JJI", "XSZLLL*ZZI", "XXXLX**XZZ", "XXXXXX*XXX", "XXXXX.XXXX"],
        spin: { lines: 3, attack: 6 },
      },
      {
        piece: 15, // Diagram 3, with the T of diagram 4.
        rows: ["......XXXX", "X..X..XXXX", "XXXX***XXX", "XXXXX*XXXX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "The first T stands in the middle, leaning on an S, with an open gap beside it.",
      "It sends nothing until the triple at piece 14.",
    ],
    answer: [
      "Attack in the first 13 pieces, before theirs starts.",
      "Then keep your stack low and save an attack to cancel with. The double often follows the triple at once, and 8 lines come in the third bag on average.",
    ],
    sources: [{ title: "Hard Drop: Stray Cannon", url: "https://harddrop.com/wiki/Stray_Cannon" }],
  },
  {
    id: "mko",
    name: "MKO",
    also: "Also called MKO Stacking. Quick to build, and it goes straight on into T-spin doubles.",
    share: [0.4, 2.1, 1.9],
    bags: [0, 6, 5, 6],
    steps: [
      {
        piece: 6, // four.lol, diagram 0. The slot is there, the T comes later.
        rows: ["S.....Z..I", "SS...ZZ..I", "JS...ZLOOI", "JJJ.LLLOOI"],
        spin: null,
      },
      {
        piece: 8, // Hard Drop, diagram 20.
        rows: [".S........", "XSS...X..X", "XXS..XX..X", "XX***XXXXX", "XXX*XXXXXX"],
        spin: { lines: 2, attack: 4 },
      },
      {
        piece: 14, // Hard Drop, diagram 23.
        rows: ["I.........", "IOO.......", "IOO.......", "IS***ZLLJJ", "XSS*ZZXLJX", "XXS.ZXXLJX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "An open bowl in the middle: S on J at one side, Z on L beside the O and I at the other.",
      "The first double comes between pieces 8 and 11, not in the first bag.",
    ],
    answer: [
      "Do not wait for a spike or a pause. After the first bag it makes 5 or 6 lines in every bag.",
      "Make attack from the start, as against LST.",
    ],
    sources: [
      { title: "four.lol: MKO Stacking", url: "https://four.lol/openers/mko" },
      { title: "Hard Drop: MKO Stacking", url: "https://harddrop.com/wiki/MKO_Stacking" },
    ],
  },
  {
    id: "honey-cup",
    name: "Honey Cup",
    also: "A T-spin triple and then a double, like Mountainous Stacking 2.",
    share: [0.5, 0.1, 2],
    bags: [0, 4, 8, 6],
    steps: [
      {
        piece: 7, // Diagram 0.
        rows: [".........J", ".SS......J", "SSL....TJJ", "LLL.ZZTTOO", "IIII.ZZTOO"],
        spin: null,
      },
      {
        piece: 14, // Diagram 5. A third of them had this board.
        rows: ["IIII......", "JJSS..OO..", "JSS...OOLX", "JXX*ZZLLLX", "XXX**ZZXXX", "XXX*XXXXXX", "XXXX.XXXXX"],
        spin: { lines: 3, attack: 6 },
      },
      {
        piece: 15, // Diagram 3, where the T has to go in for the double.
        rows: ["IIII......", "JJSS..OO..", "JSS***OOLX", "XXXX*XXXXX"],
        spin: { lines: 2, attack: 5 },
      },
    ],
    spot: [
      "The I lies flat in one corner with L and S on it. T, O and J fill the other corner.",
      "It sends nothing until the triple at piece 14.",
    ],
    answer: [
      "Attack in the first 13 pieces, before theirs starts.",
      "Then keep your stack low and save an attack to cancel with. 8 lines come in the third bag on average, and 6 in the next.",
    ],
    sources: [{ title: "Hard Drop: Honey Cup", url: "https://harddrop.com/wiki/Honey_Cup" }],
  },
  {
    id: "dt-cannon",
    name: "DT Cannon",
    also: "Short for double triple cannon. Below U rank only SDPC is more common, and at X+ hardly anybody uses it.",
    share: [6.2, 0.9, 0.2],
    bags: [0, 2, 8, 5],
    steps: [
      {
        piece: 7, // four.lol, New DT Cannon, diagram 0.
        rows: ["....T.....", "...TTTI...", "....SSIZZ.", "OO.SSLIJZZ", "OO.LLLIJJJ"],
        spin: null,
      },
      {
        piece: 14, // four.lol, DT Cannon, diagram 21.
        rows: ["..LLS..Z..", "...LSSZZ.I", "JJ.LXSZOOI", "J..XXXXOOI", "J***XXXXXI", "XX*XXXXXXX", "XX.XXXXXXX"],
        spin: { lines: 2, attack: 4 },
      },
      {
        piece: 21, // four.lol, New DT Cannon, diagram 2.
        rows: ["...LLI....", "..OOLIJJSS", "..OOLIJSSZ", "..XXXIJXZZ", "...XXXXXZX", "XX*XXXXXXX", "X**XXXXXXX", "XX*XXXXXXX"],
        spin: { lines: 3, attack: 7 },
      },
    ],
    spot: [
      "The first T sits on top of the stack instead of in a slot.",
      "Beside it is an open shaft, in the third column from one wall. The double goes into it, and the triple into the same place after that.",
    ],
    answer: [
      "The double comes around piece 15 and the triple around piece 19, 11 lines in all. Attack before that, while it sends nothing.",
      "Keep sending. In 57 rounds below U rank, those who beat it had made 16 lines by the opponent's 35th piece, those who lost 10.",
    ],
    sources: [
      { title: "four.lol: DT Cannon", url: "https://four.lol/methods/dt-cannon" },
      { title: "four.lol: New DT Cannon", url: "https://four.lol/openers/new-dt-cannon" },
    ],
  },
  {
    id: "mechanical-tsd",
    name: "Mechanical T-spin doubles",
    also: "Also called T-spin factory. The same shape is built again in every bag. Rare as a start, 4 of 5,591, but SDPC can turn into it.",
    share: [0.3, 0.1, 0],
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
    sources: [{ title: "Hard Drop: Mechanical TSD", url: "https://harddrop.com/wiki/Mechanical_TSD" }],
  },
];
