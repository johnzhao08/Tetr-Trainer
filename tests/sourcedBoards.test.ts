import { describe, expect, it } from "vitest";
import { cells } from "../src/core/board";
import { findLesson } from "../src/core/lessons";
import { boardFromRows } from "../src/core/position";
import { PUZZLES } from "../src/core/puzzles";
import { findSpins } from "../src/core/spins";
import { KAIDAN_QUAD, STRUCTURES } from "../src/core/structures";

// Source diagrams exactly as drawn (top row first, piece letters kept). Each
// lesson start must be the diagram with only the guided pieces taken off, and
// each non-T ghost must cover exactly that piece's cells in the diagram.
type Source = { url: string; diagram: string[]; place: string[] };

const strip = (s: Source) =>
  s.diagram.map((r) => [...r].map((ch) => (ch === "." || s.place.includes(ch) ? "." : "X")).join(""));

const cellsOf = (s: Source, letter: string) => {
  const out: string[] = [];
  s.diagram.forEach((r, i) =>
    [...r].forEach((ch, x) => {
      if (ch === letter) out.push(`${x},${s.diagram.length - 1 - i}`);
    }),
  );
  return out.sort();
};

const L_OVER_NOTCH = { url: "Hard Drop, T-Spin Triple Overhang Setups, diagram 8", diagram: ["LLL.......", "LX........", "XX.XXXXXXX", "XX..XXXXXX", "XX.XXXXXXX"], place: ["L"] };

// lesson step -> its source; Hard Drop's diagrams are numbered from 0 as they come on the page.
const SOURCES: Record<string, Source> = {
  "tst:build": L_OVER_NOTCH,
  "tst:practice": { url: "Hard Drop, T-Spin Triple Overhang Setups, diagram 2", diagram: ["J.........", "JJJ.......", "XX........", "XX.XXXXXXX", "XX..XXXXXX", "XX.XXXXXXX"], place: ["J"] },
  // The L of the diagram before it is drawn solid; the row it filled is gone.
  "triple-double:build": {
    url: "Hard Drop, Triple Double Attack Setups, diagram 23",
    diagram: ["....JJ..XX", "XXXXJ...XX", "XXXXJ.LXXX", "XXXXX..XXX", "XXXXX.XXXX", "XXXXXX.XXX"],
    place: ["J"],
  },
  "stsd:build": { url: "Hard Drop, Super T-Spin Double, diagram 26", diagram: ["..ZZ......", "...ZZXXXXX", "JJ.XXXXXXX", "J..XXXXXXX", "J..XXXXXXX"], place: ["J", "Z"] },
  "overhangs:piece-I": { url: "Hard Drop, T-Spin Double Overhang Setups, diagram 1", diagram: ["IIII......", "XXX...XXXX", "XXXX.XXXXX"], place: ["I"] },
  "overhangs:piece-Z": { url: "Hard Drop, T-Spin Double Overhang Setups, diagram 13", diagram: ["ZZ........", "XZZ.......", "XX...XXXXX", "XXX.XXXXXX"], place: ["Z"] },
  "overhangs:piece-S": { url: "Hard Drop, T-Spin Double Overhang Setups, diagram 11", diagram: ["S.........", "SS........", "XS........", "X...XXXXXX", "XX.XXXXXXX"], place: ["S"] },
  "overhangs:piece-J": { url: "Hard Drop, T-Spin Double Overhang Setups, diagram 3", diagram: [".J........", ".J........", "JJ........", "X...XXXXXX", "XX.XXXXXXX"], place: ["J"] },
  "overhangs:piece-L": L_OVER_NOTCH,
};

/** Each structure as Hard Drop draws it, letters included; a T that is only marked there is left open. */
const FIXTURES: Record<string, { url: string; diagram: string[] }> = {
  tsd: { url: "T-Spin Double Overhang Setups, diagram 1", diagram: ["IIII......", "XXX...XXXX", "XXXX.XXXXX"] },
  tst: { url: "T-Spin Triple Overhang Setups, diagram 1", diagram: ["IIII......", "XXX.......", "XXX.XXXXXX", "XXX..XXXXX", "XXX.XXXXXX"] },
  stsd: { url: "Super T-Spin Double, diagram 10", diagram: ["..XXXXXXXX", "...XXXXXXX", "JJ.XXXXXXX", "J..XXXXXXX", "Z..SXXXXXX"] },
  "triple-double": { url: "Triple Double Attack Setups, diagram 0", diagram: ["XXXX..XXXX", "XXX...XXXX", "XXX.XXXXXX", "XXX..XXXXX", "XXX.XXXXXX", "XXXX.XXXXX"] },
  fractal: { url: "Fractal, diagram 0", diagram: ["...XX.....", "XXXX...XXX", "XXXXX.XXXX", "XXXX...XXX", "XXXXX.XXXX"] },
  "imperial-cross": { url: "Imperial Cross Setups, diagram 0", diagram: ["..XX......", "...XXXXXXX", "XX.XXXXXXX", "X...XXXXXX", "XX.XXXXXXX"] },
  kaidan: { url: "Kaidan Setups, diagram 6", diagram: [".....OO...", ".....OO...", "XXXXXX...Z", "XXXXXXX.ZZ", "XXXXXXXXZ.", "XXXXXXXXX."] },
};

const step = (lessonId: string, stepId: string) => {
  const s = findLesson(lessonId)!.steps.find((x) => x.id === stepId)!;
  if (s.kind === "guided") return { rows: s.puzzle.position.rows, guides: s.guides };
  if (s.kind === "practice") return { rows: s.puzzles[0].position.rows, guides: s.puzzles[0].guide ?? [] };
  throw new Error("shape");
};

describe("sourced lesson boards", () => {
  it.each(Object.entries(SOURCES))("%s equals its diagram minus the guided pieces", (id, src) => {
    const [lessonId, stepId] = id.split(":");
    const { rows, guides } = step(lessonId, stepId);
    expect(rows, src.url).toEqual(strip(src));
    for (const letter of src.place) {
      const ghost = guides.find((g) => g.type === letter)!;
      expect(cells(ghost).map(([x, y]) => `${x},${y}`).sort(), `${src.url} ${letter}`).toEqual(cellsOf(src, letter));
    }
  });

  const solid = (rows: string[]) => rows.map((row) => row.replace(/[^.]/g, "X"));
  it("draws every structure as its page does, and names that page", () => {
    expect(STRUCTURES.map((s) => s.id).sort()).toEqual(Object.keys(FIXTURES).sort());
    for (const { id, fixture, source } of STRUCTURES) {
      expect(fixture, id).toEqual(solid(FIXTURES[id].diagram));
      expect(`${source.title}, diagram`, id).toBe(`Hard Drop: ${FIXTURES[id].url.replace(/ \d+$/, "")}`);
    }
    // Hard Drop, Donation, diagram 5: an S and an L make the overhang, a Z covers the column.
    expect(KAIDAN_QUAD).toEqual(solid([".....S....", ".....SS...", ".....LS...", "XXXXXL...Z", "XXXXXLL.ZZ", "XXXXXXXXZ.", ...Array(3).fill("XXXXXXXXX.")]));
  });

  it("starts the ready-board lessons from the sourced fixtures", () => {
    for (const [lesson, id] of [["stsd", "practice"], ["triple-double", "practice"], ["fractal", "build"], ["imperial-cross", "build"]])
      expect(step(lesson, id).rows).toEqual(solid(FIXTURES[lesson].diagram));
  });

  it("offers an overhang for the five pieces that have a diagram", () => {
    expect(findLesson("overhangs")!.steps.filter((s) => s.kind === "guided").map((s) => s.id)).toEqual([
      "piece-I", "piece-J", "piece-L", "piece-S", "piece-Z",
    ]);
  });

  it("starts every structure puzzle from its structure's sourced fixture", () => {
    const ids = ["tsd", "tst", "stsd", "fractal", "imperial-cross", "triple-double"];
    for (const id of ids) {
      const puzzle = PUZZLES.find((p) => p.id === id);
      const structure = STRUCTURES.find((x) => x.id === id);
      expect(puzzle, `puzzle ${id}`).toBeDefined();
      expect(structure, `structure ${id}`).toBeDefined();
      expect(puzzle!.position.rows, id).toEqual(structure!.fixture);
    }
  });

  it("starts every mini puzzle from its diagram without the piece that spins", () => {
    const minis = {
      "mini-s-double": { url: "Perfect Clear Opener, diagram 3", diagram: ["XXXXSSXXXX", "XXXSSXXXXX"], place: ["S"] },
      "mini-z-double": { url: "Perfect Clear Opener, diagram 5", diagram: ["XXXZZXXXXX", "XXXXZZXXXX"], place: ["Z"] },
      "mini-l-double": { url: "List of twists, diagram 67", diagram: ["XXXXXLXXXX", "XXXLLLXXXX"], place: ["L"] },
      "mini-j-double": { url: "List of twists, diagram 65", diagram: ["XXXJXXXXXX", "XXXJJJXXXX"], place: ["J"] },
    };
    const structures = new Set(STRUCTURES.map((s) => s.id));
    const rest = PUZZLES.filter((p) => !structures.has(p.id));
    expect(rest.map((p) => p.id)).toEqual(Object.keys(minis));
    for (const p of rest) {
      const src = minis[p.id as keyof typeof minis];
      const [piece] = p.position.queue;
      expect(p.position.rows, src.url).toEqual(strip(src));
      expect(`${p.from!.title}, diagram`, p.id).toBe(`Hard Drop: ${src.url.replace(/ \d+$/, "")}`);
      const spins = findSpins(boardFromRows(p.position.rows), piece).filter((s) => s.lines === 2);
      expect(spins.map((s) => cells(s.piece).map(([x, y]) => `${x},${y}`).sort()), src.url).toContainEqual(cellsOf(src, piece));
    }
  });
});
