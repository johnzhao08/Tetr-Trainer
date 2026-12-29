import { describe, expect, it } from "vitest";
import { donationOf } from "../src/core/donation";
import { boardFromRows } from "../src/core/position";
import { pieceIn } from "./support/pictures";

/** Places the letters of `order` one by one on the X cells of a picture; "*" is the T that spins. */
const play = (rows: readonly string[], order: string) =>
  donationOf(
    boardFromRows(rows.map((row) => row.replace(/[^X]/g, "."))),
    [...order].map((letter) => pieceIn(rows, letter)),
  );

// Hard Drop, Kaidan Setups, diagram 59, with the Z of the page's other diagrams and the T.
const KAIDAN = [".....SS...", "XXXXSS***Z", "XXXXXXX*ZZ", "XXXXXXXXZ.", "XXXXXXXXX."];
// Hard Drop, Conq Deux Stacking, diagram 2.
const CAVE = [
  "........S.", "........SS", "XXXXZZ***S", "XXXXXZZ*XX", "XXXXX...XX", "XXXXX...XX", "XXXXX...XX",
];
// Hard Drop, Parapet: the L covers the column, the Z is the overhang and the S fills the row.
const PARAPET = [
  "..X.....S.", "XXXL..ZZSS", "XXXL***ZZS", "XXXLL*XXXX", "XXXX.XXXXX", "XXXX.XXXXX", "XXXX.XXXXX", "XXXX.XXXXX",
];
// An O over a gap two wide.
const OVER = ["....SS....", "XXXSS***OO", "XXXXXX*XOO", "XXXXXXXX..", "XXXXXXXX.."];

describe("donationOf", () => {
  it("names the kind of cover, its column and how deep it goes", () => {
    expect(play(KAIDAN, "ZS*")).toEqual({ column: 9, depth: 2, cover: 0, type: "upright" });
    expect(play(CAVE, "ZS*")).toEqual({ column: 5, depth: 3, cover: 0, type: "flat" });
    expect(play(PARAPET, "LZS*")).toEqual({ column: 4, depth: 4, cover: 0, type: "jl" });
    expect(play(OVER, "OS*")).toEqual({ column: 8, depth: 2, cover: 0, type: "other" });
  });
  it("finds the cover wherever it comes in the order", () => {
    expect(play(PARAPET, "ZSL*")).toEqual({ column: 4, depth: 4, cover: 2, type: "jl" });
  });
  it("follows the rows down when a line clears in between", () => {
    // An I fills the lowest row, so the pieces after it come in one row lower than drawn.
    const rows = [...PARAPET, "XXXXXXIIII"];
    const board = boardFromRows(rows.map((row) => row.replace(/[^X]/g, ".")));
    const [cover, line, ...later] = [..."LIZS*"].map((letter) => pieceIn(rows, letter));
    const [z, s, t] = later.map((piece) => ({ ...piece, y: piece.y - 1 }));
    const open = { column: 4, depth: 4, cover: 0 };
    expect(donationOf(board, [cover, line, z, s, t])).toMatchObject(open);
    // The line right before the T.
    expect(donationOf(board, [cover, later[0], later[1], line, t])).toMatchObject(open);
  });
  it("wants the whole cover gone", () => {
    // Only the lower row of the Z is full, so its upper cell drops onto the well.
    expect(play(KAIDAN.map((row) => row.replace("XXXXSS", "...XSS")), "ZS*")).toBeNull();
    // A J on top of the O stays behind.
    expect(play([".........J", ".........J", "....SS..JJ", ...OVER.slice(1)], "OSJ*")).toBeNull();
  });
  it("wants the player's own piece over an open column at least two deep", () => {
    // The L was there before.
    expect(play(PARAPET.map((row) => row.replace(/L/g, "X")), "ZS*")).toBeNull();
    expect(play(PARAPET.slice(0, 5), "LZS*")).toBeNull();
    // Nothing is covered but the slot itself.
    expect(play(PARAPET.slice(0, 4), "LZS*")).toBeNull();
  });
  it("wants a T that clears lines at the end", () => {
    expect(play(PARAPET, "LZS")).toBeNull();
    expect(play(PARAPET.map((row) => row.replace("XXXL*", "..XL*").replace("XXXLL*", ".XXLL*")), "LZS*")).toBeNull();
    expect(donationOf(boardFromRows([".........."]), [])).toBeNull();
  });
});
