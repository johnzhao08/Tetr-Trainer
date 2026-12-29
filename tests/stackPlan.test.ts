import { describe, expect, it } from "vitest";
import { attackFor } from "../src/core/attack";
import { cells } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import { before, guideExamples, GUIDES, playExample } from "../src/core/guides";
import type { GuideExample, GuideStep } from "../src/core/guides";
import { boardFromRows } from "../src/core/position";
import { emptyProgress } from "../src/core/progress";
import { findPlacements } from "../src/core/spins";
import { SpinMenu } from "../src/ui/SpinMenu";
import { press } from "./support/press";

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
  /** How many pieces before each T-spin the block over one side of its T was placed. */
  const lead = (example: GuideExample) => {
    // Every cell holds the number of its piece, or -1 for what was there before, and falls with its row.
    let grid = boardFromRows(before(example.steps[0])).map((row) => row.map((cell): number | null => (cell ? -1 : null)));
    return playExample(example).flatMap(({ moves }) => moves).flatMap(({ piece, spin, lines }, i) => {
      const at = cells(piece);
      const wide = at.filter(([, y]) => at.filter((c) => c[1] === y).length === 3);
      const over = wide.map(([x, y]) => grid[y + 1][x]).filter((n) => n !== null);
      for (const [x, y] of at) grid[y][x] = i;
      grid = grid.filter((row) => row.includes(null));
      while (grid.length < 40) grid.push(Array(10).fill(null));
      return piece.type === "T" && spin === "full" && lines === 2 ? [i - Math.max(...over)] : [];
    });
  };
  it("has the roof there two pieces or more before every T", () => {
    expect(examplesOf("ahead").map((e) => [e.id, lead(e)])).toEqual([
      ["filling", [2]], ["skimming", [2]], ["next-roof", [2, 3]], ["roof-below", [3, 2]],
    ]);
  });
  it("breaks the chain with the triple in the middle, which is worth it with a Surge", () => {
    const skimming = examplesOf("ahead").find((e) => e.id === "skimming")!;
    const triple = (b2b: number) => attackFor({ lines: 3, spin: null, b2b, combo: -1, garbageCleared: false, allClear: false });
    expect([triple(3).surge, triple(4).surge, triple(4).b2b]).toEqual([0, 4, -1]);
    expect(skimming.end).toContain("no chain is running or the chain is 4 or longer");
  });
  it("needs the I under the J before the J can be the next roof", () => {
    const { steps } = examplesOf("ahead").find((e) => e.id === "roof-below")!;
    const board = boardFromRows(before(steps[0]));
    const j = playExample(examplesOf("ahead").find((e) => e.id === "roof-below")!)[0].moves[2].piece;
    expect(findPlacements(board, "J", { instantSoftDrop: true }).some(({ piece }) => where(piece) === where(j))).toBe(false);
    expect(guide.cards.find((c) => c.id === "ahead")!.lists[1].items[1]).toContain("as long as each piece has something to lie on");
  });
});

describe("planning your stack", () => {
  it("can be opened from Spin vision", () => {
    const opened: string[] = [];
    press(() => SpinMenu({ progress: emptyProgress(), onTier: () => {}, onRush: () => {}, onGuide: (id) => opened.push(id) }), "Planning your stack");
    expect(opened).toEqual(["stack-plan"]);
  });
  it("has the numbers of its table in every rank band", () => {
    for (const { values, label } of guide.table!.rows) expect(values, label).toHaveLength(3);
    expect(guideExamples(guide)).toHaveLength(10);
  });
});
