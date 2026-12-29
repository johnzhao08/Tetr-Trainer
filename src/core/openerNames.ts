// Which opener a round starts with, by the shape of the first bag.
import { cells } from "./board";
import type { Point, Tetromino } from "./board";
import { OPENER_CARDS } from "./openerCards";
import { SWAP } from "./position";
import type { ReplayTurn } from "./replayTurns";

/**
 * Other first bags of the same openers, copied from diagrams that are numbered from 0 as they come on the page.
 * A few that no page of the wiki draws are from real TETRA LEAGUE matches.
 */
const OTHERS: Record<string, readonly (readonly string[])[]> = {
  "sdpc-c-spin": [
    // harddrop.com/wiki/Stickfin, diagram 3.
    ["........T.", "J......TTI", "JJJ....STI", "OOLLLZZSSI", "OOL...ZZSI"],
  ],
  pco: [
    // harddrop.com/wiki/Perfect_Clear_Opener, diagram 1.
    ["LLL.....SS", "LOO....SST", "JOO...ZZTT", "JJJ....ZZT"],
  ],
  tki: [
    // harddrop.com/wiki/TKI_3_Opening, diagram 6.
    [".........J", ".........J", "L..ZZ.S.JJ", "LTTTZZSSOO", "LLTIIIISOO"],
    // harddrop.com/wiki/Ajanba_TSD, diagram 1.
    ["S.........", "SS..ZZ.LLL", "JSTTTZZLOO", "JJJTIIIIOO"],
    // harddrop.com/wiki/TKI_3_Opening, diagram 179.
    ["...S......", "L..SSOOZZ.", "LTTTSOOJZZ", "LLTIIIIJJJ"],
    // harddrop.com/wiki/T-Spin_Triple_Setups, diagram 143.
    [".....S....", "L..ZZSS.OO", "LTTTZZSJOO", "LLTIIIIJJJ"],
    // harddrop.com/wiki/Glitter_Brooch, diagram 92.
    [".....S....", "L....SS...", "LZZTTTSJJJ", "LLZZTIIIIJ"],
    // harddrop.com/wiki/TKI_3_Opening, diagram 162.
    ["L..ZZ.S...", "LTTTZZSSOO", "LLTIIIISOO"],
    // harddrop.com/wiki/Reliable_TSD, diagram 0. The T goes in where it is open.
    ["S.........", "SS...Z....", "LS..ZZ....", "L...ZJJJOO", "LL.IIIIJOO"],
    // Eyevy's Comprehensive Opener Database, "[1st Bag TSD]-related", diagram 0, fourth picture.
    ["I..OO.....", "IL.OO....J", "ILZZ...SSJ", "ILLZZ.SSJJ"],
  ],
  gamushiro: [
    // Real matches: 4 of the starts counted in openerCards.ts, X+ rank, December 2026.
    [".....L....", ".....L....", "S....LLI..", "SS....TI..", "JS.ZZTTIOO", "JJJ.ZZTIOO"],
    // harddrop.com/wiki/Gamushiro_Stacking, diagram 8.
    ["S......I..", "SS....TI..", "JS.ZZTTIOO", "JJJ.ZZTIOO"],
  ],
  mko: [
    // Real matches: 13 of those starts, SS, X and X+ rank, December 2026.
    ["S.....ZI..", "SS...ZZI..", "JS...ZLIOO", "JJJ.LLLIOO"],
  ],
  "honey-cup": [
    // Eyevy's Comprehensive Opener Database, "Honey Cup", diagram 6.
    [".SS.......", "SSL....T..", "LLL.ZZTTOO", "IIII.ZZTOO"],
  ],
  "dt-cannon": [
    // Real matches: 2 of those starts, B and S rank, December 2026.
    ["....J.....", "....J.....", "...JJ....I", "....Z.SLLI", "OO.ZZTSSLI", "OO.ZTTTSLI"],
  ],
};

/** The first bags of each card: its picture with the T in place, then the others. */
export const BAGS: Record<string, readonly (readonly string[])[]> = Object.fromEntries(
  OPENER_CARDS.map(({ id, steps }) => [id, [steps[0].rows.map((row) => row.replaceAll("*", "T")), ...(OTHERS[id] ?? [])]]),
);

export type StartPiece = {
  type: Tetromino;
  /** Counted from the floor of the stack, so without garbage below it. */
  cells: readonly Point[];
  /** Lines it cleared. */
  cleared: number;
};

const SIX = 24;
/** The same for a shape and its mirror image, and for the piece it still `lacks`. */
function keyOf(shape: readonly Point[], lacks?: Tetromino): string {
  const text = (points: readonly Point[], piece = "") => points.map(([x, y]) => y * 10 + x).sort((a, b) => a - b).join() + piece;
  const [a, b] = [text(shape, lacks), text(shape.map(([x, y]) => [9 - x, y]), lacks && SWAP[lacks])];
  return a < b ? a : b;
}

type Bag = ReadonlyMap<Tetromino, readonly Point[]>;
const cellsOf = (bag: Bag, without?: Tetromino) => [...bag].flatMap(([type, at]) => (type === without ? [] : at));

/** Shape to card. A whole bag is also known without its T, as that can go anywhere. */
const KNOWN = new Map<string, string>();
/** Whole bags less one piece, to card. */
const LACKING = new Map<string, string>();
for (const [id, bags] of Object.entries(BAGS))
  for (const rows of bags) {
    const bag = new Map<Tetromino, Point[]>();
    rows.forEach((row, i) => [...row].forEach((type, x) => {
      if (type !== ".") bag.set(type as Tetromino, [...(bag.get(type as Tetromino) ?? []), [x, rows.length - 1 - i]]);
    }));
    for (const shape of [cellsOf(bag), cellsOf(bag, "T")]) if (shape.length >= SIX) KNOWN.set(keyOf(shape), id);
    if (bag.size === 7) for (const type of bag.keys()) LACKING.set(keyOf(cellsOf(bag, type), type), id);
  }

/** Pieces among which the first bag is looked for: one can wait in hold, and come after some of the next. */
const LOOK = 9;

/** The card of the opener these first pieces build, or null. */
export function nameStart(pieces: readonly StartPiece[]): string | null {
  const bag = new Map<Tetromino, readonly Point[]>();
  let whole = true;
  for (const { type, cells: at, cleared } of pieces.slice(0, LOOK)) {
    const first = !bag.has(type);
    if (first) bag.set(type, at);
    // Nothing lies where it went down any more.
    if (cleared) {
      whole = !first;
      break;
    }
  }
  // The whole bag says most, then all but the T, then all but one where a page shows six.
  for (const left of [undefined, "T", ...bag.keys()] as (Tetromino | undefined)[]) {
    const shape = cellsOf(bag, left);
    const id = shape.length >= SIX ? KNOWN.get(keyOf(shape)) : undefined;
    if (id) return id;
  }
  // The last piece is in hold and its place still open. Had the others cleared a line it would be gone: a TKI whose T
  // clears a single before the S is there is another plan. Nor is it the same opener with that piece elsewhere.
  const [held, ...more] = (Object.keys(SWAP) as Tetromino[]).filter((type) => !bag.has(type));
  return whole && held && !more.length ? (LACKING.get(keyOf(cellsOf(bag), held)) ?? null) : null;
}

/** The same for a round played again. */
export const openerOf = (turns: readonly Pick<ReplayTurn, "view" | "placement">[]): string | null =>
  nameStart(turns.slice(0, LOOK).map(({ view, placement }) => {
    const garbage = view.board.filter((row) => row.includes("X")).length;
    return { type: placement.type, cells: cells(placement.landing).map(([x, y]): Point => [x, y - garbage]), cleared: placement.cleared };
  }));
