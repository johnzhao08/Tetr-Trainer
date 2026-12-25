// Which opener a round starts with, by the shape of the first bag.
import { cells } from "./board";
import type { Point, Tetromino } from "./board";
import { OPENER_CARDS } from "./openerCards";
import type { ReplayTurn } from "./replayTurns";

/** Other first bags of the same openers, copied from diagrams that are numbered from 0 as they come on the page. */
const OTHERS: Record<string, readonly (readonly string[])[]> = {
  "sdpc-c-spin": [
    // harddrop.com/wiki/Stickfin, diagram 3.
    ["........T.", "J......TTI", "JJJ....STI", "OOLLLZZSSI", "OOL...ZZSI"],
  ],
  pco: [
    // four.lol/perfect-clears/opener, diagram 0.
    ["LLL.....SS", "LOO....SST", "JOO...ZZTT", "JJJ....ZZT"],
  ],
  tki: [
    // four.lol/openers/tki, diagrams 8 to 12.
    [".........J", ".........J", "L..ZZ.S.JJ", "LTTTZZSSOO", "LLTIIIISOO"],
    ["S.........", "SS..ZZ.LLL", "JSTTTZZLOO", "JJJTIIIIOO"],
    ["...S......", "L..SSOOZZ.", "LTTTSOOJZZ", "LLTIIIIJJJ"],
    [".....S....", "L..ZZSS.OO", "LTTTZZSJOO", "LLTIIIIJJJ"],
    [".....S....", "L....SS...", "LZZTTTSJJJ", "LLZZTIIIIJ"],
    // The same page, diagram 1, second picture.
    ["L..ZZ.S...", "LTTTZZSSOO", "LLTIIIISOO"],
    // harddrop.com/wiki/Reliable_TSD, diagram 0. The T goes in where it is open.
    ["S.........", "SS...Z....", "LS..ZZ....", "L...ZJJJOO", "LL.IIIIJOO"],
    // Eyevy's Comprehensive Opener Database, "[1st Bag TSD]-related", diagram 0, fourth picture.
    ["I..OO.....", "IL.OO....J", "ILZZ...SSJ", "ILLZZ.SSJJ"],
  ],
  gamushiro: [
    // four.lol/openers/gamushiro, diagram 8.
    [".....L....", ".....L....", "S....LLI..", "SS....TI..", "JS.ZZTTIOO", "JJJ.ZZTIOO"],
    // harddrop.com/wiki/Gamushiro_Stacking, diagram 8.
    ["S......I..", "SS....TI..", "JS.ZZTTIOO", "JJJ.ZZTIOO"],
  ],
  mko: [
    // four.lol/openers/mko, diagrams 1 and 14.
    ["S.....ZI..", "SS...ZZI..", "JS...ZLIOO", "JJJ.LLLIOO"],
    ["..T.......", "STT...Z..I", "SST..ZZ..I", "JS...ZLOOI", "JJJ.LLLOOI"],
  ],
  "honey-cup": [
    // Eyevy's Comprehensive Opener Database, "Honey Cup", diagram 6.
    [".SS.......", "SSL....T..", "LLL.ZZTTOO", "IIII.ZZTOO"],
  ],
  "dt-cannon": [
    // four.lol/methods/dt-cannon, diagram 7.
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
/** The same for a shape and its mirror image. */
function keyOf(shape: readonly Point[]): string {
  const text = (points: readonly Point[]) => points.map(([x, y]) => y * 10 + x).sort((a, b) => a - b).join();
  const [a, b] = [text(shape), text(shape.map(([x, y]) => [9 - x, y]))];
  return a < b ? a : b;
}

/** Shape to card. A whole bag is also known without its T, as that can go anywhere. */
const KNOWN = new Map<string, string>();
for (const [id, bags] of Object.entries(BAGS))
  for (const rows of bags) {
    const filled = rows.flatMap((row, i) => [...row].flatMap((type, x) => (type === "." ? [] : [{ type, at: [x, rows.length - 1 - i] as Point }])));
    const others = filled.filter(({ type }) => type !== "T");
    for (const shape of [filled, others]) if (shape.length >= SIX) KNOWN.set(keyOf(shape.map(({ at }) => at)), id);
  }

/** Pieces among which the first bag is looked for: one can wait in hold, and come after some of the next. */
const LOOK = 9;

/** The card of the opener these first pieces build, or null. */
export function nameStart(pieces: readonly StartPiece[]): string | null {
  const bag = new Map<Tetromino, readonly Point[]>();
  for (const { type, cells: at, cleared } of pieces.slice(0, LOOK)) {
    if (!bag.has(type)) bag.set(type, at);
    // Nothing lies where it went down any more.
    if (cleared) break;
  }
  const without = (left?: Tetromino) => [...bag].flatMap(([type, at]) => (type === left ? [] : at));
  // The whole bag says most, then all but the T, then all but the piece in hold.
  for (const left of [undefined, "T", ...bag.keys()] as (Tetromino | undefined)[]) {
    const shape = without(left);
    const id = shape.length >= SIX ? KNOWN.get(keyOf(shape)) : undefined;
    if (id) return id;
  }
  return null;
}

/** The same for a round played again. */
export const openerOf = (turns: readonly Pick<ReplayTurn, "view" | "placement">[]): string | null =>
  nameStart(turns.slice(0, LOOK).map(({ view, placement }) => {
    const garbage = view.board.filter((row) => row.includes("X")).length;
    return { type: placement.type, cells: cells(placement.landing).map(([x, y]): Point => [x, y - garbage]), cleared: placement.cleared };
  }));
