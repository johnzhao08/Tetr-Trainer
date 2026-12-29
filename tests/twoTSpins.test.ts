import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { attackFor } from "../src/core/attack";
import { cells, lock } from "../src/core/board";
import type { Board, Piece } from "../src/core/board";
import { donationOf } from "../src/core/donation";
import { DONATION_CARDS } from "../src/core/donationCards";
import { before, examplePuzzle, GUIDES, guideExamples, playExample } from "../src/core/guides";
import { boardFromRows } from "../src/core/position";
import { emptyProgress, MAX_PER_DRILL, MAX_SPIN } from "../src/core/progress";
import { PuzzleSession } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { TIERS } from "../src/core/spinVision";
import { SpinMenu } from "../src/ui/SpinMenu";

const guide = GUIDES.find((g) => g.id === "two-t-spins")!;
const example = (id: string) => guideExamples(guide).find((e) => e.id === id)!;
const tier = TIERS.find((t) => t.id === "two-doubles")!;

type Way = { across: number; up: number; ready: boolean };

/**
 * From each T-spin to the next one: how many columns and rows its middle lies
 * away, in the rows as they were before the first of the two, and whether the
 * second came with nothing placed in between.
 */
function ways(start: Board, pieces: readonly Piece[]): Way[] {
  let board = start;
  let rows = board.map((_, y) => y);
  let last: { x: number; row: number; at: number } | null = null;
  const found: Way[] = [];
  pieces.forEach((piece, i) => {
    if (piece.type === "T") {
      if (last) found.push({ across: Math.abs(piece.x - last.x), up: rows[piece.y] - last.row, ready: i === last.at + 1 });
      rows = board.map((_, y) => y);
      last = { x: piece.x, row: piece.y, at: i };
    }
    const own = cells(piece);
    const full = board.map((row, y) => row.every((cell, x) => cell || own.some(([a, b]) => a === x && b === y)));
    rows = rows.filter((_, y) => !full[y]);
    board = lock(board, piece).board;
  });
  return found;
}
const played = (id: string) => playExample(example(id)).flatMap((step) => step.moves.map((move) => move.piece));
const waysOf = (id: string) => ways(boardFromRows(before(example(id).steps[0])), played(id));
const FIRST = { across: 1, up: 1 };
const SECOND = { across: 1, up: -2 };

describe("two T-spins from one build", () => {
  it("shows the first kind: the second slot one column aside and one row up", () => {
    for (const id of ["one-roof", "from-flat"]) expect(waysOf(id), id).toEqual([{ ...FIRST, ready: true }]);
  });
  it("shows the second kind: the second slot one column aside and all of it below", () => {
    for (const id of ["uncut", "cave"]) expect(waysOf(id), id).toEqual([{ ...SECOND, ready: true }]);
  });
  it("mixes both kinds for three in a row", () => {
    expect(waysOf("three")).toEqual([{ ...FIRST, ready: true }, { ...SECOND, ready: true }]);
  });
  it("shows a Cut Copy that is a donation, and the train two columns aside with a piece in between", () => {
    const { steps } = example("donation");
    expect(donationOf(boardFromRows(before(steps[0])), played("donation"))).toMatchObject({ column: 3, depth: 2, type: "flat" });
    expect(waysOf("train")).toEqual([{ across: 2, up: 1, ready: false }]);
  });
  it("asks for the doubles only, not for the way to them", () => {
    const { goal, pieceLimit } = examplePuzzle(example("from-flat"));
    const tsd = { kind: "tspin", lines: 2 };
    expect(goal).toEqual({ kind: "chain", steps: [tsd, tsd] });
    expect(pieceLimit).toBe(6);
  });
  it("says what two doubles send", () => {
    const double = (b2b: number, combo: number, garbageCleared = false) =>
      attackFor({ lines: 2, spin: "full", b2b, combo, garbageCleared, allClear: false }).total;
    // The first without a chain and with one, the second after a piece and at once.
    expect([double(-1, -1), double(0, -1), double(0, -1), double(0, 0)]).toEqual([4, 5, 5, 6]);
    const text = guide.basics.points.map(([, words]) => words).join(" ");
    expect(text).toContain("The first sends 4, or 5 with Back-to-Back running. The second sends 5, or 6 as the very next piece.");
    // What that leaves out: garbage in the rows, a combo before it, and any line clear between them. A plain one ends
    // the chain, and a quad keeps it but raises the combo.
    expect([double(-1, -1, true), double(0, -1, true)]).toEqual([5, 6]);
    expect(text).toContain("Garbage in the rows adds 1 to each.");
    expect(double(0, 1)).toBeGreaterThan(double(0, -1));
    expect(double(-1, 1)).toBeLessThan(double(0, 1));
    expect(double(1, 1)).toBe(7);
    expect(text).toContain("no combo before the first and no line clear between them");
  });
  it("adds up: every second slot has one shape", () => {
    for (const i of [0, 1, 2]) {
      const sum = guide.table!.rows.filter((r) => r.unit === "%").reduce((n, r) => n + r.values[i], 0);
      expect(Math.abs(sum - 100)).toBeLessThanOrEqual(1);
    }
  });
  it("leads to its puzzles, and can be opened from Spin vision", () => {
    expect(guide.practise.map((p) => p.start)).toEqual([{ kind: "spin", tier: "two-doubles" }]);
    const menu = renderToString(createElement(SpinMenu, { progress: emptyProgress(), onTier: () => {}, onRush: () => {}, onGuide: () => {} }));
    expect(menu).toContain("Two T-spins from one build");
  });
});

describe("the puzzles with two doubles in a row", () => {
  it("are 24 to 40, the last tier, and have room in the saved results", () => {
    expect(TIERS.at(-1)).toBe(tier);
    expect(tier.title).toBe("Two doubles in a row");
    expect(tier.puzzles.length).toBeGreaterThanOrEqual(24);
    expect(tier.puzzles.length).toBeLessThanOrEqual(40);
    // Every tier, the rush and the donation quiz.
    expect(MAX_SPIN).toBeGreaterThanOrEqual(MAX_PER_DRILL * (TIERS.length + 2));
  });
  it("start with two Ts in sight and end with the second of two full doubles, in 2 to 6 pieces", () => {
    for (const { id, position, moves, pieces, goal } of tier.puzzles) {
      const { queue, hold } = position;
      expect([hold, ...queue].filter((t) => t === "T").length, id).toBeGreaterThanOrEqual(2);
      expect(queue, id).toHaveLength(6);
      expect(pieces, id).toBeGreaterThanOrEqual(2);
      expect(pieces, id).toBeLessThanOrEqual(6);
      expect(goal).toEqual({ kind: "chain", steps: [{ kind: "tspin", lines: 2 }, { kind: "tspin", lines: 2 }] });
      const spins = moves.filter((m) => m.piece.type === "T");
      expect(spins.map((m) => m.spin), id).toEqual(["full", "full"]);
      expect(moves.at(-1)).toBe(spins[1]);
    }
    expect(new Set(tier.puzzles.map((p) => p.pieces)).size).toBe(5);
  });
  it("say what to do and what the pro did", () => {
    const p = tier.puzzles.find((q) => q.pieces === 3)!;
    expect(p.title).toBe("Two T-spin doubles in 3 pieces");
    expect(p.prompt).toBe("Make two T-spin doubles with 3 pieces.");
    expect(p.explanation).toMatch(/^The pro played .+, then T in columns \d+ to \d+ for two T-spin doubles\./);
  });
  it("go on after the first double, and end at once when a T is lost", () => {
    const p = tier.puzzles.find((q) => q.pieces === 2)!;
    const start = () => new PuzzleSession(p, 1, defaultSettings());
    const good = start();
    const place = (n: number) => good.game.placeAt(p.moves[n].piece, p.moves[n].held, p.moves[n].spin) && good.tick(0);
    place(0);
    expect([good.status, good.progress.met]).toEqual(["playing", 1]);
    place(1);
    expect(good.status).toBe("solved");
    expect(good.explainResult()).toBe("T-spin Double, then T-spin Double in 2 pieces.");
    // Two Ts and other pieces to spare, with a T first: dropping it leaves enough pieces, but one T too few.
    const spare = tier.puzzles.find(({ pieces, position: { queue, hold } }) =>
      pieces >= 4 && queue[0] === "T" && [...queue.slice(0, pieces), hold].filter((t) => t === "T").length === 2)!;
    const lost = new PuzzleSession(spare, 1, defaultSettings());
    expect(lost.game.state.active?.type).toBe("T");
    lost.keyDown("hardDrop");
    lost.keyUp("hardDrop");
    expect([lost.status, lost.failReason]).toEqual(["failed", "impossible"]);
  });
  it("hold as many trains as the page on donations says", () => {
    const trains = tier.puzzles.filter((p) => {
      const pieces = p.moves.map((m) => m.piece);
      const [way] = ways(boardFromRows(p.position.rows), pieces);
      if (way.across !== 2 || way.up !== 1) return false;
      // The hole of the second T is empty under two blocks when the first goes in, and those go with its rows.
      const [first, second] = pieces.filter((piece) => piece.type === "T");
      const board = pieces.slice(0, pieces.indexOf(first)).reduce((b, piece) => lock(b, piece).board, boardFromRows(p.position.rows));
      const hole = [first.y - 2, first.y - 1, first.y].map((y) => Boolean(board[y][second.x]));
      expect(hole, p.id).toEqual([false, true, true]);
      return true;
    });
    const card = DONATION_CARDS.find((c) => c.id === "train")!;
    expect(card.tier).toBe("two-doubles");
    expect(card.also).toMatch(/opens the hole of the second/);
    expect(card.mixed).toContain(`In ${trains.length} of the ${tier.puzzles.length} the second hole is two columns from the first and covered`);
  });
});
