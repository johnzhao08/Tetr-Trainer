import { describe, expect, it } from "vitest";
import { cells } from "../src/core/board";
import type { Tetromino } from "../src/core/board";
import { STAGES } from "../src/core/curriculum";
import { before, guideExamples, GUIDES, playExample } from "../src/core/guides";
import { MATCH_DRILLS } from "../src/core/matchDrills";
import { boardFromRows } from "../src/core/position";
import { findPlacements } from "../src/core/spins";

const guide = GUIDES.find((g) => g.id === "clean-up")!;
const examplesOf = (card: string) => guide.cards.find((c) => c.id === card)!.examples;

/** Empty cells with a block somewhere above them. */
const covered = (rows: readonly string[]) =>
  rows.reduce((n, row, y) => n + [...row].filter((c, x) => c === "." && rows.slice(0, y).some((r) => r[x] !== ".")).length, 0);

describe("cleaning up", () => {
  it("is the page of the drill on covered holes, and leads there", () => {
    expect([...MATCH_DRILLS, ...STAGES.flatMap((s) => s.drills)].filter((d) => d.guide === guide.id).map((d) => d.id)).toContain("match-repair");
    expect(guide.practise.map(({ start }) => start)).toContainEqual({ kind: "drill", id: "match-repair" });
  });
  it.each(guideExamples(guide).map((e) => [e.id, e] as const))("%s: starts with a covered cell and ends without one", (_, example) => {
    expect(covered(before(example.steps[0]))).toBeGreaterThan(0);
    expect(covered(playExample(example).at(-1)!.after)).toBe(0);
  });
  const clears = (card: string) =>
    examplesOf(card).map((e) => playExample(e).map(({ moves }) => moves.at(-1)!).map(({ spin, lines }) => Boolean(spin) || lines === 4));
  it("keeps the chain after a triple and under an overhang", () => {
    for (const card of ["triple", "overhang"]) expect(clears(card).flat().every(Boolean), card).toBe(true);
  });
  it("ends it on purpose on the last boards, and starts a new one on the first of them", () => {
    expect(clears("break")).toEqual([[false, true], [false]]);
  });
  it("says which pieces get under a misdrop", () => {
    const under = (id: string, x: number, y: number) => {
      const board = boardFromRows(before(examplesOf("misdrop").find((e) => e.id === id)!.steps[0]));
      const gets = (type: Tetromino) =>
        findPlacements(board, type, { instantSoftDrop: true }).some(({ piece }) => cells(piece).some((c) => c[0] === x && c[1] === y));
      return ([..."IJLOSTZ"] as Tetromino[]).filter(gets).join("");
    };
    expect(under("turn-under", 4, 3)).toBe("LZ");
    expect(under("row-above", 4, 3)).toBe("LZ");
    // The J fills columns 3 to 5, so nothing is left covered.
    expect(under("build-round", 4, 2)).toBe("J");
  });
  it("has the T turn an overhang into a full double", () => {
    const slot = examplesOf("overhang").find((e) => e.id === "into-slot")!;
    expect(playExample(slot)[0].moves.at(-1)).toMatchObject({ spin: "full", lines: 2 });
  });
  it("tells what became of all covered cells", () => {
    const ends = guide.table!.rows.filter(({ label }) => /^(Opened|Filled|Still)/.test(label));
    expect(ends).toHaveLength(5);
    for (const i of [0, 1, 2]) {
      const sum = ends.reduce((n, { values }) => n + values[i], 0);
      expect(sum).toBeGreaterThanOrEqual(98);
      expect(sum).toBeLessThanOrEqual(101);
    }
  });
});
