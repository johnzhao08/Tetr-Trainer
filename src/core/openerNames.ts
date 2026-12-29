// Which opener a round starts with, by the shape of the first bag.
import { cells } from "./board";
import type { Point, Tetromino } from "./board";
import { OPENER_CARDS } from "./openerCards";
import { SWAP } from "./position";
import type { ReplayTurn } from "./replayTurns";
import { hardDrop, realMatch } from "./sources";
import type { BoardSource } from "./sources";

const EYEVY: BoardSource = { title: "Eyevy's Comprehensive Opener Database" };
export type FirstBag = { rows: readonly string[]; source: BoardSource };

/**
 * Other first bags of the same openers, copied from diagrams that are numbered from 0 as they come on the page.
 * A few that no page of the wiki draws are from real TETRA LEAGUE matches.
 */
const OTHERS: Record<string, readonly FirstBag[]> = {
  "sdpc-c-spin": [
    // Diagram 3.
    { source: hardDrop("Stickfin"), rows: ["........T.", "J......TTI", "JJJ....STI", "OOLLLZZSSI", "OOL...ZZSI"] },
  ],
  pco: [
    // Diagram 1.
    { source: hardDrop("Perfect Clear Opener"), rows: ["LLL.....SS", "LOO....SST", "JOO...ZZTT", "JJJ....ZZT"] },
  ],
  tki: [
    // Diagram 6.
    { source: hardDrop("TKI 3 Opening"), rows: [".........J", ".........J", "L..ZZ.S.JJ", "LTTTZZSSOO", "LLTIIIISOO"] },
    // Diagram 1.
    { source: hardDrop("Ajanba TSD"), rows: ["S.........", "SS..ZZ.LLL", "JSTTTZZLOO", "JJJTIIIIOO"] },
    // Diagram 179.
    { source: hardDrop("TKI 3 Opening"), rows: ["...S......", "L..SSOOZZ.", "LTTTSOOJZZ", "LLTIIIIJJJ"] },
    // Diagram 143.
    { source: hardDrop("T-Spin Triple Setups"), rows: [".....S....", "L..ZZSS.OO", "LTTTZZSJOO", "LLTIIIIJJJ"] },
    // Diagram 92.
    { source: hardDrop("Glitter Brooch"), rows: [".....S....", "L....SS...", "LZZTTTSJJJ", "LLZZTIIIIJ"] },
    // Diagram 162.
    { source: hardDrop("TKI 3 Opening"), rows: ["L..ZZ.S...", "LTTTZZSSOO", "LLTIIIISOO"] },
    // Diagram 0. The T goes in where it is open.
    { source: hardDrop("Reliable TSD"), rows: ["S.........", "SS...Z....", "LS..ZZ....", "L...ZJJJOO", "LL.IIIIJOO"] },
    // "[1st Bag TSD]-related", diagram 0, fourth picture.
    { source: EYEVY, rows: ["I..OO.....", "IL.OO....J", "ILZZ...SSJ", "ILLZZ.SSJJ"] },
  ],
  gamushiro: [
    // Real matches: 4 of the starts counted in openerCards.ts, X+ rank, December 2026.
    { source: realMatch("X+", "December 2026"), rows: [".....L....", ".....L....", "S....LLI..", "SS....TI..", "JS.ZZTTIOO", "JJJ.ZZTIOO"] },
    // Diagram 8.
    { source: hardDrop("Gamushiro Stacking"), rows: ["S......I..", "SS....TI..", "JS.ZZTTIOO", "JJJ.ZZTIOO"] },
  ],
  mko: [
    // Real matches: 13 of those starts, SS, X and X+ rank, December 2026.
    { source: realMatch("X+", "December 2026"), rows: ["S.....ZI..", "SS...ZZI..", "JS...ZLIOO", "JJJ.LLLIOO"] },
  ],
  "honey-cup": [
    // "Honey Cup", diagram 6.
    { source: EYEVY, rows: [".SS.......", "SSL....T..", "LLL.ZZTTOO", "IIII.ZZTOO"] },
  ],
  "dt-cannon": [
    // Real matches: 2 of those starts, B and S rank, December 2026.
    { source: realMatch("S", "December 2026"), rows: ["....J.....", "....J.....", "...JJ....I", "....Z.SLLI", "OO.ZZTSSLI", "OO.ZTTTSLI"] },
  ],
};

/** The first bags of each card: its picture with the T in place, then the others. */
export const FIRST_BAGS: Record<string, readonly FirstBag[]> = Object.fromEntries(
  OPENER_CARDS.map(({ id, steps, sources }) =>
    [id, [{ rows: steps[0].rows.map((row) => row.replaceAll("*", "T")), source: sources[0] }, ...(OTHERS[id] ?? [])]]),
);
export const BAGS: Record<string, readonly (readonly string[])[]> = Object.fromEntries(
  Object.entries(FIRST_BAGS).map(([id, bags]) => [id, bags.map(({ rows }) => rows)]),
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
