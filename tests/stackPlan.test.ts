import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cells } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import { before, guideExamples, GUIDES, playExample } from "../src/core/guides";
import type { GuideStep } from "../src/core/guides";
import { boardFromRows } from "../src/core/position";
import { emptyProgress } from "../src/core/progress";
import { findPlacements } from "../src/core/spins";
import { SpinMenu } from "../src/ui/SpinMenu";

const guide = GUIDES.find((g) => g.id === "stack-plan")!;
const examplesOf = (card: string) => guide.cards.find((c) => c.id === card)!.examples;
const pieces = [..."IJLOSTZ"] as Tetromino[];
const where = (piece: Piece) => cells(piece).map((c) => c.join()).sort().join(" ");
const dark = ([x, y]: readonly number[]) => (x + y) % 2 === 0;

describe("counting towards a quad", () => {
  const missing = ({ rows }: GuideStep) =>
    rows.filter((row) => row.includes("*")).join("").replace(/[X*]/g, "").length;
  it.each(examplesOf("count").map((e) => [e.id, e] as const))("%s: the rule gives the pieces before the I", (_, example) => {
    const [step] = example.steps;
    const cellsMissing = missing(step);
    const before = Math.ceil(cellsMissing / 4) + 1;
    expect(step.order.slice(0, -1)).toHaveLength(before);
    expect(step.order.slice(-1)).toBe("I");
    expect(step.text).toContain(`${cellsMissing} cells`);
    // Everything that is not in the four rows lies above them.
    expect(step.rows.filter((row) => !row.includes("*")).join("").replace(/[X.]/g, "")).toHaveLength(before * 4 - cellsMissing);
  });
});

describe("the colours of the checkerboard", () => {
  it("are even in every piece but the T", () => {
    for (const type of pieces)
      for (const rotation of [0, 1, 2, 3] as const) {
        const n = cells({ type, rotation, x: 4, y: 5 }).filter(dark).length;
        expect([n, 4 - n].sort(), type).toEqual(type === "T" ? [1, 3] : [2, 2]);
      }
  });
  it("are even in four rows of nine, wherever the well is", () => {
    for (let well = 0; well < 10; well++) {
      const filled = Array.from({ length: 40 }, (_, i) => [i % 10, Math.floor(i / 10)]).filter(([x]) => x !== well);
      expect(filled.filter(dark)).toHaveLength(18);
    }
  });
});

describe("the hole below the well", () => {
  it("is open to the sky at the end of both boards", () => {
    const open = examplesOf("well").map((example) => {
      const after = playExample(example).at(-1)!.after;
      const x = after.at(-1)!.indexOf(".");
      return [example.id, x + 1, after.every((row) => row[x] === ".")];
    });
    expect(open).toEqual([["tower", 3, true], ["foresight", 8, true]]);
  });
});

describe("LST stacking", () => {
  const steps = examplesOf("lst").flatMap((e) => e.steps);
  it("plays one bag a turn, and a turn adds eight cells", () => {
    const turns = examplesOf("lst").flatMap((e) => playExample(e).map(({ moves }) => moves));
    expect(turns).toHaveLength(3);
    turns.forEach((moves) => {
      expect(moves.map((m) => m.piece.type).sort()).toEqual(pieces);
      expect(moves.at(-1)).toMatchObject({ spin: "full", lines: 2 });
      expect(4 * moves.length - 10 * 2).toBe(8);
    });
  });
  it("has the T in columns 2 to 4 every time, under an S and then an L at the wall", () => {
    for (const { rows } of steps) expect(rows.find((row) => row.includes("***"))!.slice(1, 4)).toBe("***");
    const roof = ({ rows }: GuideStep) => rows[rows.findIndex((row) => row.includes("***")) - 1][1];
    expect(steps.slice(1).map(roof)).toEqual(["S", "L"]);
  });
  it("turns one piece in, the J under the Z, and says so", () => {
    let board = boardFromRows(before(examplesOf("lst")[1].steps[0]));
    const turned: string[] = [];
    for (const { piece } of playExample(examplesOf("lst")[1])[0].moves) {
      const at = findPlacements(board, piece.type, { instantSoftDrop: true }).find((p) => where(p.piece) === where(piece))!;
      if (!at.plain && piece.type !== "T") turned.push(piece.type);
      board = at.after;
    }
    expect(turned).toEqual(["J"]);
    expect(steps[1].text).toContain("the J turns in under the Z");
  });
  it("leaves column 3 open", () => {
    for (const example of examplesOf("lst"))
      for (const { after } of playExample(example)) expect(after.every((row) => row[2] === ".")).toBe(true);
  });
});

describe("a T-spin seen ahead", () => {
  it.each(examplesOf("ahead").map((e) => [e.id, e] as const))("%s: the roof is there two pieces or more before its T", (_, example) => {
    const all = example.steps.map(({ order }) => order).join("");
    const steps = example.steps.map((step, i) => ({ step, from: example.steps.slice(0, i).map((s) => s.order).join("").length }));
    const { step, from } = steps.find(({ step: s }) => s.order.endsWith("T"))!;
    const at = step.rows.findIndex((row) => row.includes("***"));
    const [left, right] = [step.rows[at].indexOf("*"), step.rows[at].lastIndexOf("*")];
    const roof = [step.rows[at - 1][left], step.rows[at - 1][right]].find((c) => c !== ".")!;
    // "X" is a piece of an earlier step.
    const placed = roof === "X" ? 0 : from + step.order.indexOf(roof);
    expect(all.indexOf("T") - placed).toBeGreaterThanOrEqual(2);
  });
});

describe("planning your stack", () => {
  it("can be opened from Spin vision", () => {
    const menu = renderToString(createElement(SpinMenu, { progress: emptyProgress(), onTier: () => {}, onRush: () => {}, onGuide: () => {} }));
    expect(menu).toContain("Planning your stack");
  });
  it("has the numbers of its table in every rank band", () => {
    for (const { values, label } of guide.table!.rows) expect(values, label).toHaveLength(3);
    expect(guideExamples(guide)).toHaveLength(10);
  });
});
