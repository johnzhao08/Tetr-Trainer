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

// https://four.lol/methods/kaidan, diagram 2, with the T and the row it clears filled.
const KAIDAN = [".....SS...", "XXXXSS***Z", "XXXXXXX*ZZ", "XXXXXXXXZ.", "XXXXXXXXX."];
// https://four.lol/methods/stmb, diagram 0, with the T.
const CAVE = [
  "........S.", "........SS", "XXXXZZ***S", "XXXXXZZ*XX", "XXXXX...XX", "XXXXX...XX", "XXXXX...XX",
];
// https://four.lol/methods/parapet, diagram 0, with the T.
const PARAPET = [
  "....SS..J.", "XXXSS***JX", "XXXXXX*JJX", "XXXXXXX.XX", "XXXXXXX.XX", "XXXXXXX.XX", "XXXXXXX.XX",
];
// An O over a gap two wide.
const OVER = ["....SS....", "XXXSS***OO", "XXXXXX*XOO", "XXXXXXXX..", "XXXXXXXX.."];

describe("donationOf", () => {
  it("names the kind of cover, its column and how deep it goes", () => {
    expect(play(KAIDAN, "ZS*")).toEqual({ column: 9, depth: 2, cover: 0, type: "upright" });
    expect(play(CAVE, "ZS*")).toEqual({ column: 5, depth: 3, cover: 0, type: "flat" });
    expect(play(PARAPET, "JS*")).toEqual({ column: 7, depth: 4, cover: 0, type: "jl" });
    expect(play(OVER, "OS*")).toEqual({ column: 8, depth: 2, cover: 0, type: "other" });
  });
  it("finds the cover wherever it comes in the order", () => {
    expect(play(PARAPET, "SJ*")).toEqual({ column: 7, depth: 4, cover: 1, type: "jl" });
  });
  it("follows the rows down when a line clears in between", () => {
    // An I fills the lowest row, so the S and the T come in one row lower than drawn.
    const rows = [...PARAPET, "XXXXXXIIII"];
    const board = boardFromRows(rows.map((row) => row.replace(/[^X]/g, ".")));
    const [cover, line, ...later] = [..."JIS*"].map((letter) => pieceIn(rows, letter));
    const [s, t] = later.map((piece) => ({ ...piece, y: piece.y - 1 }));
    const open = { column: 7, depth: 4, cover: 0 };
    expect(donationOf(board, [cover, line, s, t])).toMatchObject(open);
    // The line right before the T.
    expect(donationOf(board, [cover, later[0], line, t])).toMatchObject(open);
  });
  it("wants the whole cover gone", () => {
    // Only the lower row of the Z is full, so its upper cell drops onto the well.
    expect(play(KAIDAN.map((row) => row.replace("XXXXSS", "...XSS")), "ZS*")).toBeNull();
    // A J on top of the O stays behind.
    expect(play([".........J", ".........J", "....SS..JJ", ...OVER.slice(1)], "OSJ*")).toBeNull();
  });
  it("wants the player's own piece over an open column at least two deep", () => {
    // The J was there before.
    expect(play(PARAPET.map((row) => row.replace(/J/g, "X")), "S*")).toBeNull();
    expect(play(PARAPET.slice(0, 4), "JS*")).toBeNull();
    // Nothing is covered but the slot itself.
    expect(play([...PARAPET.slice(0, 2), "XXXXXX*JJX"], "JS*")).toBeNull();
  });
  it("wants a T that clears lines at the end", () => {
    expect(play(PARAPET, "JS")).toBeNull();
    expect(play(PARAPET.map((row) => row.replace("XXXSS", "..XSS").replace("XXXXXX*", ".XXXXX*")), "JS*")).toBeNull();
    expect(donationOf(boardFromRows([".........."]), [])).toBeNull();
  });
});
