import { describe, expect, it } from "vitest";
import { HEIGHT, WIDTH, deserialize, emptyBoard } from "../src/core/board";
import type { Board } from "../src/core/board";
import { bestBatchMs } from "./support/timing";
import { analyzeBoard, findTsdSlots, newCovers, newHoles, quadReady } from "../src/core/boardFacts";
import { stackFaults, stackPenalty } from "../src/core/stackPenalty";

/** Top-down rows (10 wide, "#" filled), padded with empty rows up to 40. */
function grid(rows: string[]): Board {
  const pad = Array(HEIGHT - rows.length).fill(".".repeat(WIDTH));
  return deserialize(
    [...pad, ...rows.map((r) => r.replaceAll("#", "X"))].join("\n"),
  );
}

const kinds = (...args: Parameters<typeof stackFaults>) => stackFaults(...args).map(({ kind }) => kind);

// Slot at x=3: the T points down into (3,0) and enters over the open right side.
const tsd = ["..#.......", "##...#####", "###.######"];

describe("analyzeBoard", () => {
  it("counts holes and covered cells", () => {
    const s = analyzeBoard(grid(["#.........", ".#........", "#.#......."]));
    expect(s.heights.slice(0, 3)).toEqual([3, 2, 1]);
    expect(s.holes).toBe(2);
    expect(s.coveredCells).toBe(2);
    expect(s.maxHeight).toBe(3);
    expect(analyzeBoard(emptyBoard()).holes).toBe(0);
  });
  it("treats walls as infinitely high when finding wells", () => {
    const left = analyzeBoard(grid([".#########", ".#########", ".#########"]));
    expect(left.wells).toEqual([{ x: 0, depth: 3 }]);
    const right = analyzeBoard(grid(["#########.", "#########."]));
    expect(right.wells).toEqual([{ x: 9, depth: 2 }]);
    expect(analyzeBoard(grid(["##.#######"])).wells).toEqual([]);
    const mid = analyzeBoard(grid(["##.#######", "##.#######"]));
    expect(mid.wells).toEqual([{ x: 2, depth: 2 }]);
  });
});

describe("newHoles", () => {
  it("counts a newly created hole", () => {
    const before = grid(["#.#......."]);
    const after = grid(["###.......", "#.#......."]);
    expect(newHoles(before, after)).toBe(1);
    expect(stackFaults(before, after, { cleared: 0 })).toContainEqual({ kind: "hole", cost: 3 });
  });
  it("does not blame holes uncovered by a clear", () => {
    const before = grid(["#########.", "#.########"]);
    const after = grid(["#.########"]);
    expect(analyzeBoard(before).holes).toBe(1);
    expect(newHoles(before, after, 1)).toBe(0);
    expect(stackPenalty(before, after, { cleared: 1 })).toBe(0);
  });
  it("keeps a newly covered hole when a clear uncovers an old one", () => {
    const before = grid(["###...####", ".###.#####"]);
    const after = grid(["....#.....", ".###.#####"]);
    // T (rotation 0, pivot 4,1) fills row 1 and clears it; the nub covers (4,0).
    const cleared = grid(["....#.....", ".###.#####"]);
    expect(analyzeBoard(before).holes).toBe(analyzeBoard(cleared).holes);
    expect(newHoles(before, after, 1)).toBe(1);
  });
  it("infers the clear count when it is not passed", () => {
    const before = grid(["#.........", "###...####", ".###.#####"]);
    const after = grid(["#...#.....", ".###.#####"]);
    expect(newHoles(before, after)).toBe(1);
  });
  it("does not punish the roof of a T-spin setup", () => {
    // An L lays the overhang that turns (2,1) into a TSD slot cell.
    const before = grid(["##...#####", "###.######"]);
    const after = grid([
      "..#.......",
      "###.......",
      "##...#####",
      "###.######",
    ]);
    expect(findTsdSlots(after)).toHaveLength(1);
    expect(stackFaults(before, after, { cleared: 0 })).toEqual([]);
  });
  it("counts a T-slot under construction as a spin slot, not a hole", () => {
    // Slot rows are not complete yet (no line would clear), but a T can
    // still be spun into the covered cell.
    const before = grid(["##...###..", "###.####.."]);
    const after = grid([
      "..#.......",
      "###.......",
      "##...###..",
      "###.####..",
    ]);
    expect(newCovers(before, after, 0)).toEqual({ sealed: 0, overhang: 0, spinCols: new Set([2]) });
  });
  it("counts a tuck-only overhang apart from holes", () => {
    // A J roofs (1,0) and (2,0); an I can still slide in underneath.
    const before = grid(["#........."]);
    const after = grid(["#.........", "###.......", "#........."]);
    expect(newCovers(before, after, 0)).toMatchObject({ sealed: 0, overhang: 2 });
    expect(stackFaults(before, after, { cleared: 0 })).toEqual([{ kind: "overhang", cost: 1 }]);
  });
  it("still counts a sealed hole", () => {
    const before = grid(["#.########"]);
    const after = grid(["##........", "#.########"]);
    expect(newHoles(before, after, 0)).toBe(1);
  });
  it("blames the placement that seals an existing overhang", () => {
    const base = grid(["#........."]);
    const roofed = grid(["#.........", "###.......", "#........."]);
    expect(newCovers(base, roofed, 0)).toMatchObject({ sealed: 0, overhang: 2 });
    // A vertical I in column 3 closes the only way in.
    const sealed = grid([
      "...#......",
      "#..#......",
      "####......",
      "#..#......",
    ]);
    expect(newHoles(roofed, sealed, 0)).toBe(2);
  });
  it("blames sealing under a roof built above spawn height", () => {
    const at = (rows: Board, cells: [number, number][]) => {
      const out = rows.map((r) => [...r]);
      for (const [x, y] of cells) out[y][x] = "X";
      return out;
    };
    const roof: [number, number][] = [
      ...[0, 1, 2, 3, 4, 5].map((x) => [x, 23] as [number, number]),
      ...[5, 6, 7, 8, 9].map((x) => [x, 24] as [number, number]),
    ];
    const before = at(grid(["#.........", "###.......", "#........."]), roof);
    const after = at(
      grid(["...#......", "#..#......", "####......", "#..#......"]),
      roof,
    );
    expect(newHoles(before, after, 0)).toBe(2);
  });
  it("treats cells under a high open roof as fillable, not holes", () => {
    // Pieces can still get under the roof and stack up beneath it.
    const post = Array(10).fill("#.........");
    const roof = grid(["####......", ...post]);
    expect(newCovers(grid(post), roof, 0)).toMatchObject({ sealed: 0, overhang: 30 });
  });
  it("does not invent holes when a clear lowers the stack under a roof", () => {
    const before = grid([
      "####......",
      ...Array(14).fill("#........."),
      "#########.",
    ]);
    // A vertical I in the right column clears the bottom row only.
    const after = grid([
      "####......",
      ...Array(11).fill("#........."),
      ...Array(3).fill("#........#"),
    ]);
    expect(newHoles(before, after, 1)).toBe(0);
  });
});

describe("stackFaults", () => {
  it("still flags roof growth over an existing slot as a spike", () => {
    const grown = grid([
      "..#.......",
      "..#.......",
      "..#.......",
      "..#.......",
      ...tsd,
    ]);
    expect(findTsdSlots(grid(tsd))).toHaveLength(1);
    expect(kinds(grid(tsd), grown, { cleared: 0 })).toContain("spike");
  });
  it("flags a new spike even when an older, larger one exists", () => {
    const old = Array(6).fill("#.........");
    const after = grid([
      ...old.slice(0, 2),
      ...old.slice(2).map((r, i) => (i < 4 ? "#....#...." : r)),
    ]);
    expect(stackFaults(grid(old), after, { cleared: 0 })).toContainEqual({ kind: "spike", cost: 2 });
  });
  it("flags a spike but not next to the main well", () => {
    expect(kinds(emptyBoard(), grid(Array(5).fill("....#.....")), { cleared: 0 })).toContain("spike");
    const wall = Array(4).fill("#########.");
    const grown = grid(["#.........", ...wall]);
    expect(kinds(grid(wall), grown, { cleared: 0 })).not.toContain("spike");
  });
  it("flags a new 2-wide gap", () => {
    expect(stackFaults(emptyBoard(), grid(Array(3).fill("####..####")), { cleared: 0 })).toEqual([
      { kind: "two-wide", cost: 2 },
    ]);
  });
  it("flags two I-only wells", () => {
    const after = grid(Array(4).fill("#.#####.##"));
    expect(stackFaults(emptyBoard(), after, { cleared: 0 })).toContainEqual({ kind: "i-dependency", cost: 1 });
  });
  it("penalises only the increase in I-only wells", () => {
    const two = Array(3).fill("#.#####.##");
    const three = Array(3).fill("#.###.#.##");
    expect(stackFaults(grid(two), grid(three), { cleared: 0 })).toEqual([{ kind: "i-dependency", cost: 1 }]);
    expect(kinds(grid(two), grid(two), { cleared: 0 })).not.toContain("i-dependency");
  });
  it("does not flag height raised below the danger line or beside a tall column", () => {
    const tall = Array(15).fill("#.........");
    const beside = grid(["..#......."].concat(tall.slice(1)));
    expect(kinds(grid(tall), beside, { cleared: 0 })).not.toContain("high");
    expect(kinds(grid(tall), grid(["#........."].concat(tall)), { cleared: 0 })).toContain("high");
  });
  it("flags tall stacks", () => {
    const at = (height: number) => kinds(emptyBoard(), grid(Array(height).fill("#.........")), { cleared: 0 });
    expect(at(14)).toContain("high");
    expect(at(13)).not.toContain("high");
  });
  it("flags a lost TSD slot unless a T-spin cleared lines", () => {
    const before = grid(tsd);
    const after = grid(["..#.......", "##.#.#####", "###.######"]);
    expect(stackFaults(before, after, { cleared: 0 })).toContainEqual({ kind: "lost-tsd", cost: 2 });
    expect(kinds(before, after, { cleared: 2, spin: true })).not.toContain("lost-tsd");
  });
});

describe("T-spin double and quad detection", () => {
  it("finds a classic reachable slot", () => {
    expect(findTsdSlots(grid(tsd))).toEqual([
      { type: "T", x: 3, y: 1, rotation: 2 },
    ]);
  });
  it("ignores a slot sealed off from spawn", () => {
    expect(findTsdSlots(grid(["..#####...", ...tsd]))).toEqual([]);
  });
  it("returns nothing when the spawn position is blocked", () => {
    const board = grid(tsd);
    board[22][4] = "X";
    expect(findTsdSlots(board)).toEqual([]);
  });
  it("finds a slot at spawn height", () => {
    const base = Array(20).fill("#########.");
    const high = grid(["...#......", "###...####", "####.#####", ...base]);
    expect(findTsdSlots(high)).toEqual([
      { type: "T", x: 4, y: 21, rotation: 2 },
    ]);
  });
  it("ignores a slot a plain drop can reach", () => {
    const open = grid(["##...#####", "###.######"]);
    expect(findTsdSlots(open)).toEqual([]);
  });
  it("detects quad readiness", () => {
    expect(quadReady(grid(Array(4).fill("#########.")))).toBe(true);
    expect(quadReady(grid(Array(4).fill("####.#####")))).toBe(true);
    const gap = ["#########.", "#########.", "######.##.", "#########."];
    expect(quadReady(grid(gap))).toBe(false);
    expect(quadReady(grid(Array(3).fill("#########.")))).toBe(false);
  });
});

describe("performance", () => {
  it("weighs 400 placements on messy boards within the 2 ms budget", { tags: "speed" }, () => {
    let seed = 7;
    const rnd = () =>
      (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const rows = Array.from({ length: 15 }, () =>
      [...Array(WIDTH)].map(() => (rnd() < 0.6 ? "#" : ".")).join(""),
    );
    // A reachable slot (before) and a sealed but geometrically valid one
    // (after) force the reachability search to run on both boards.
    const before = grid([
      ...Array(15 - tsd.length).fill(".".repeat(WIDTH)),
      ...tsd,
    ]);
    const after = grid(["..#####...", ...tsd]);
    expect(findTsdSlots(before)).toHaveLength(1);
    expect(findTsdSlots(after)).toHaveLength(0);
    const messy = grid(rows);
    // Warm up the JIT so the budget measures steady-state cost.
    for (let i = 0; i < 20; i++) stackPenalty(before, after, { cleared: 0 });
    const ms = bestBatchMs(() => {
      for (let i = 0; i < 200; i++) {
        stackPenalty(before, after, { cleared: 0 });
        stackPenalty(messy, messy, { cleared: 0 });
      }
    });
    // 400 of them at the 2 ms per-placement budget.
    expect(ms).toBeLessThan(800);
  });
  it("stays in budget with a persistent roof just below the search cutoff", { tags: "speed" }, () => {
    const post = Array(14).fill("#.........");
    const before = grid(["####......", ...post]);
    // A vertical I far right; the roof and its covered cells persist.
    const after = grid([
      "####......",
      ...post.slice(0, 10),
      ...post.slice(10).map((r) => r.slice(0, 9) + "#"),
    ]);
    for (let i = 0; i < 20; i++) stackPenalty(before, after, { cleared: 0 });
    const ms = bestBatchMs(() => {
      for (let i = 0; i < 200; i++) stackPenalty(before, after, { cleared: 0 });
    });
    expect(ms).toBeLessThan(400);
  });
  it("stays in budget when the stack nears spawn height", { tags: "speed" }, () => {
    const tall = (rows: string[]) =>
      grid([
        ...Array(19 - rows.length).fill(".........#"),
        ...rows.map((r) => r.slice(0, 9) + "#"),
      ]);
    const before = tall(["#........."]);
    const after = tall(["#.........", "###.......", "#........."]);
    for (let i = 0; i < 20; i++) stackPenalty(before, after, { cleared: 0 });
    const ms = bestBatchMs(() => {
      for (let i = 0; i < 200; i++) stackPenalty(before, after, { cleared: 0 });
    });
    expect(ms).toBeLessThan(400);
  });
});

describe("donation cover", () => {
  // Kaidan: a vertical S over the well in column 9 is the donation cover; the
  // T-spin double that follows clears the cover rows and reopens the well.
  const kaidan = [
    "......#...",
    "######...#",
    "#######.##",
    "#########.",
    "#########.",
    "#########.",
    "#########.",
  ];
  const before = grid([
    "......#...",
    "######....",
    "#######...",
    "#######...",
    "#########.",
    "#########.",
    "#########.",
  ]);
  it("makes no hole of a cover that a reachable T-spin clears", () => {
    expect(newCovers(before, grid(kaidan), 0)).toEqual({ sealed: 0, overhang: 0, spinCols: new Set() });
    expect(stackPenalty(before, grid(kaidan), { cleared: 0 })).toBe(0);
  });
  it("nor of an older cover whose last entrance this placement closes", () => {
    const stack = ["#########.", "#########.", "#########."];
    const roofed = grid(["......#...", "######...#", "#######...", ...stack, "#########."]);
    expect(analyzeBoard(roofed).holes).toBeGreaterThan(0);
    expect(newHoles(roofed, grid(kaidan), 0)).toBe(0);
  });
  it("still flags a sealed hole when no spin clears the cover", () => {
    const well = ["#########.", "#########.", "#########."];
    expect(newHoles(grid(well), grid(["........##", "........##", ...well]), 0)).toBeGreaterThan(0);
  });
  it("weighs a donation in under 2 ms", { tags: "speed" }, () => {
    const after = grid(kaidan);
    for (let i = 0; i < 20; i++) stackPenalty(before, after, { cleared: 0 });
    const ms = bestBatchMs(() => {
      for (let i = 0; i < 100; i++) stackPenalty(before, after, { cleared: 0 });
    });
    expect(ms / 100).toBeLessThan(2);
  });
});
