import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { attackFor } from "../src/core/attack";
import { cells } from "../src/core/board";
import type { Tetromino } from "../src/core/board";
import { STAGES } from "../src/core/curriculum";
import { before, examplePuzzle, guideExamples, GUIDES, playExample } from "../src/core/guides";
import type { GuideExample } from "../src/core/guides";
import { MATCH_DRILLS } from "../src/core/matchDrills";
import { boardFromRows } from "../src/core/position";
import { PuzzleSession } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { findPlacements } from "../src/core/spins";
import { PuzzlePanel } from "../src/ui/PuzzlePanel";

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
  /** Plays the example as its puzzle: the Back-to-Back counter at the start and after each clear, and the lines each sends. */
  const chain = (example: GuideExample) => {
    const { game } = new PuzzleSession(examplePuzzle(example), 1, defaultSettings());
    const all = [game.state.b2b];
    const sent: number[] = [];
    for (const { piece, spin, lines } of playExample(example).flatMap(({ moves }) => moves)) {
      const before = game.state.stats.attack;
      // A piece in the middle of a step may turn in without a clear.
      expect(game.placeAt(piece, false, spin) || game.placeAt(piece, false, "mini"), example.id).toBe(true);
      if (lines) {
        all.push(game.state.b2b);
        sent.push(game.state.stats.attack - before);
      }
    }
    return { b2b: all, sent };
  };
  const chains = (card: string) => Object.fromEntries(examplesOf(card).map((e) => [e.id, chain(e).b2b]));
  it("starts with a chain running, and keeps it after a triple and under an overhang", () => {
    expect(chains("triple")).toEqual({ "l-under": [1, 2], "t-under": [1, 2], "quad-after": [1, 2] });
    expect(chains("overhang")).toEqual({ "two-spins": [1, 2, 3], "one-block": [1, 2, 3], "into-slot": [1, 2] });
  });
  it("ends a chain of 8 on purpose on the last boards, and starts a new one on the first of them", () => {
    expect(chains("break")).toEqual({ restart: [8, -1, 0], "one-for-two": [8, -1] });
    // The Surge of 8 goes out with the first clear.
    for (const example of examplesOf("break")) expect(chain(example).sent[0], example.id).toBe(8 + 1);
  });
  it("does not say that a plain clear ends the chain when it empties the board", () => {
    const double = attackFor({ lines: 2, spin: null, b2b: 3, combo: -1, garbageCleared: false, allClear: true });
    expect(double.b2b).toBe(4);
    expect(guide.cards.find((c) => c.id === "break")!.also).toContain("unless it empties the board");
  });
  it("says what a mini single sends with a chain, with garbage in the row and without", () => {
    const mini = (garbageCleared: boolean) => attackFor({ lines: 1, spin: "mini", b2b: 1, combo: -1, garbageCleared, allClear: false }).total;
    expect([mini(false), mini(true)]).toEqual([1, 2]);
    const under = examplesOf("triple").find((e) => e.id === "t-under")!;
    // To play, the grey blocks count as garbage.
    expect(chain(under).sent).toEqual([2]);
    expect(under.steps[0].text).toContain("sends 1 with Back-to-Back running, or 2 with garbage in the row");
  });
  it("says in the puzzle which chain is running", () => {
    const panel = (example: GuideExample) => {
      const def = examplePuzzle(example);
      const { progress } = new PuzzleSession(def, 1, defaultSettings());
      return renderToString(createElement(PuzzlePanel, { def, progress, pieces: 0, seconds: 0, hintShown: false, onHint: () => {}, settings: defaultSettings() }));
    };
    for (const example of guideExamples(guide))
      if (example.b2b === undefined) expect(panel(example), example.id).not.toContain("Back-to-Back");
      else expect(panel(example), example.id).toContain(`A Back-to-Back chain of ${example.b2b} is running at the start.`);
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
