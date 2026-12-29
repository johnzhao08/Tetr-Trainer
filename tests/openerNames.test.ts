import { describe, expect, it } from "vitest";
import type { Point, Tetromino } from "../src/core/board";
import { OPENER_CARDS } from "../src/core/openerCards";
import { BAGS, nameStart, openerOf } from "../src/core/openerNames";
import type { StartPiece } from "../src/core/openerNames";
import { SWAP } from "../src/core/position";
import { playGame } from "../src/core/replayTurns";
import type { PlayedGame } from "../src/core/replayTurns";
import { MATCH } from "./support/replays";

/** The pieces of a picture in the order of `order`, those it does not have left out. */
function piecesOf(rows: readonly string[], order = "IJLOSZT"): StartPiece[] {
  return [...order].flatMap((letter) => {
    const cells = rows.flatMap((row, i) => [...row].flatMap((c, x): Point[] => (c === letter ? [[x, rows.length - 1 - i]] : [])));
    return cells.length ? [{ type: letter as Tetromino, cells, cleared: 0 }] : [];
  });
}
const mirror = (pieces: StartPiece[]): StartPiece[] =>
  pieces.map((p) => ({ ...p, type: SWAP[p.type], cells: p.cells.map(([x, y]): Point => [9 - x, y]) }));
const all = OPENER_CARDS.flatMap(({ id }) => BAGS[id].map((rows) => ({ id, rows })));

describe("the first bags an opener is known by", () => {
  it("has the picture of every card, and only whole pieces of one bag that stand on the floor", () => {
    expect(Object.keys(BAGS)).toEqual(OPENER_CARDS.map((c) => c.id));
    for (const { id, steps } of OPENER_CARDS) expect(BAGS[id][0]).toEqual(steps[0].rows.map((r) => r.replaceAll("*", "T")));
    for (const { id, rows } of all) {
      const pieces = piecesOf(rows);
      expect(pieces.every((p) => p.cells.length === 4), id).toBe(true);
      expect(pieces.length, id).toBeGreaterThanOrEqual(6);
      expect(rows.every((row) => /^[.IJLOSTZ]{10}$/.test(row)), id).toBe(true);
      expect(rows.at(-1), id).not.toBe("..........");
    }
  });

  it("names each, mirrored too and in any order", () => {
    for (const { id, rows } of all) {
      expect(nameStart(piecesOf(rows)), id).toBe(id);
      expect(nameStart(mirror(piecesOf(rows, "TZSOLJI"))), id).toBe(id);
    }
  });

  it("names a whole bag with the T elsewhere, or with one piece in hold where a page shows six", () => {
    const tki = OPENER_CARDS.find((c) => c.id === "tki")!.steps[0].rows.map((r) => r.replaceAll("*", "T"));
    const pieces = piecesOf(tki);
    const elsewhere = pieces.map((p) => (p.type === "T" ? { ...p, cells: p.cells.map(([x, y]): Point => [x, y + 9]) } : p));
    expect(nameStart(elsewhere)).toBe("tki");
    // Mountainous Stacking 2 is drawn without the J.
    const six = piecesOf(BAGS["mountainous-2"][0]);
    expect(six).toHaveLength(6);
    const j: StartPiece = { type: "J", cells: [[4, 0], [5, 9], [6, 9], [7, 9]], cleared: 0 };
    expect(nameStart([...six.slice(0, 3), j, ...six.slice(3)])).toBe("mountainous-2");
  });

  describe("with one piece in hold", () => {
    const whole = all.filter(({ rows }) => piecesOf(rows).length === 7);
    /** The bag without `type`, then three pieces of the next bag, high above it. */
    const holding = (pieces: StartPiece[], type: Tetromino) => {
      const six = pieces.filter((p) => p.type !== type);
      return [...six, ...six.slice(0, 3).map((p) => ({ ...p, cells: p.cells.map(([x, y]): Point => [x, y + 9]) }))];
    };

    it("names it, whichever piece it is", () => {
      for (const { id, rows } of whole)
        for (const { type } of piecesOf(rows)) {
          // Without the J, the flat top of LST is a basic shape of TKI: Hard Drop, TKI 3 Opening, diagram 162.
          const name = id === "lst" && type === "J" ? "tki" : id;
          expect(nameStart(holding(piecesOf(rows), type)), `${id} ${type}`).toBe(name);
          expect(nameStart(mirror(holding(piecesOf(rows), type))), `${id} ${type} mirrored`).toBe(name);
        }
    });

    it("does not when the piece went elsewhere, cannot go in any more, or is another than the picture lacks", () => {
      const pieces = piecesOf(BAGS.pco[0]);
      const elsewhere = pieces.map((p) => (p.type === "L" ? { ...p, cells: p.cells.map(([x, y]): Point => [x, y + 4]) } : p));
      expect(nameStart(elsewhere)).toBeNull();
      // What the first bag clears moves its place; what the next bag clears came after.
      const held = holding(pieces, "L");
      expect(nameStart(held.map((p, i) => (i === 5 ? { ...p, cleared: 1 } : p)))).toBeNull();
      expect(nameStart(held.map((p, i) => (i === 6 ? { ...p, cleared: 1 } : p)))).toBe("pco");
      expect(nameStart(held.map((p) => (p.type === "O" ? { ...p, type: "L" } : p)))).toBeNull();
    });
  });

  it("does not name another shape, a start too short, or what comes after a clear", () => {
    const pieces = piecesOf(BAGS.lst[0]);
    expect(nameStart([])).toBeNull();
    expect(nameStart(pieces.slice(0, 5))).toBeNull();
    const moved = pieces.map((p) => (p.type === "O" ? { ...p, cells: p.cells.map(([x, y]): Point => [x, y + 4]) } : p));
    expect(nameStart(moved)).toBeNull();
    expect(nameStart(pieces.map((p, i) => (i === 2 ? { ...p, cleared: 1 } : p)))).toBeNull();
    // The last of the bag may clear a line, like the T of SDPC.
    expect(nameStart(pieces.map((p, i) => (i === 6 ? { ...p, cleared: 2 } : p)))).toBe("lst");
  });
});

describe("in a real round", () => {
  const turnsOf = (who: number) => (playGame(MATCH.players[who].games[0], MATCH) as PlayedGame).turns;

  it("knows what both players started with", () => {
    // One built a Reliable TSD, a relative of TKI-3, the other a Stray Cannon without the Z.
    expect([0, 1].map((who) => openerOf(turnsOf(who)))).toEqual(["tki", "stray-cannon"]);
    expect(openerOf(turnsOf(1).slice(0, 5))).toBeNull();
  });

  it("goes by the floor of the stack when garbage came up during the first bag", () => {
    const row = Array.from({ length: 10 }, (_, x) => (x ? ("X" as const) : null));
    const risen = turnsOf(1).map((turn, i) => (i < 3 ? turn : {
      ...turn,
      view: { ...turn.view, board: [row, row, ...turn.view.board] },
      placement: { ...turn.placement, landing: { ...turn.placement.landing, y: turn.placement.landing.y + 2 } },
    }));
    expect(openerOf(risen)).toBe("stray-cannon");
  });
});
