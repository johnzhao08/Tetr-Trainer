import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ATTACK_RULES, attackFor } from "../src/core/attack";
import { cells, lock } from "../src/core/board";
import type { Board, Tetromino } from "../src/core/board";
import { STAGES } from "../src/core/curriculum";
import type { DrillDef } from "../src/core/drill";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { hasGarbage } from "../src/core/garbage";
import { before, examplePuzzle, GUIDES, guideExamples, leftOver, playExample } from "../src/core/guides";
import { MATCH_DRILLS } from "../src/core/matchDrills";
import { boardFromRows } from "../src/core/position";
import { emptyProgress } from "../src/core/progress";
import { PuzzleSession } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { findPlacements } from "../src/core/spins";
import { DrillIntro } from "../src/ui/DrillIntro";
import { DrillResults } from "../src/ui/DrillResults";
import { GuideScreen } from "../src/ui/GuideScreen";
import { MiniBoard } from "../src/ui/MiniBoard";

const guide = GUIDES.find((g) => g.id === "digging")!;
const example = (id: string) => guideExamples(guide).find((e) => e.id === id)!;
const settings = { ...defaultSettings(), instantSoftDrop: true };
const start = (id: string) => boardFromRows(examplePuzzle(example(id)).position.rows);

/** How many blocks lie over the hole of the `n`th garbage row from the top. */
function overHole(board: Board, n = 0) {
  const y = board.flatMap((row, at) => (hasGarbage(row) ? [at] : [])).reverse()[n];
  return board.slice(y + 1).filter((row) => row[board[y].indexOf(null)]).length;
}
/** The boards a piece can leave, with the rows it cleared. */
const landings = (board: Board, type: Tetromino) =>
  findPlacements(board, type, { instantSoftDrop: true }).map(({ piece }) => ({ piece, ...lock(board, piece) }));
/** The example played with the pieces as they are drawn. */
function played(id: string) {
  const session = new PuzzleSession(examplePuzzle(example(id)), 1, settings);
  for (const { piece, spin } of playExample(example(id)).flatMap((step) => step.moves)) session.game.placeAt(piece, false, spin);
  return session;
}

describe("a guide that tells your own blocks from garbage", () => {
  it("writes them small, plays them as blocks and never counts their rows as garbage", () => {
    expect(before(example("count").steps[0])[2]).toBe("X...XXXXXX");
    expect(examplePuzzle(example("count")).position.rows[2]).toBe("S...SSSSSS");
    // Four rows go in the first example, and one of them is garbage.
    const { log } = played("count").game;
    expect(log.map((p) => [p.cleared, p.garbageCleared])).toEqual([[0, 0], [0, 0], [4, 1]]);
  });
  it("draws them pale, also in the board that is left", () => {
    const draw = (row: string) => renderToString(createElement(MiniBoard, { rows: [row] }));
    expect(draw("s.........")).toContain("opacity");
    expect(draw("SX*.......")).not.toContain("opacity");
    expect(leftOver(example("flat"))).toContain("ssTT.....s");
  });
});

describe("the digging guide", () => {
  it("always leaves the next hole open", () => {
    for (const { id } of guideExamples(guide)) {
      const { board } = played(id).game.state;
      if (board.some(hasGarbage)) expect(overHole(board), id).toBe(0);
    }
  });
  it("asks for the garbage lines when the clears are plain, so another good way counts", () => {
    for (const id of ["flat", "run", "three"]) expect(examplePuzzle(example(id)).goal.kind, id).toBe("dig");
    // The three rows in a row, with the T first.
    const session = new PuzzleSession(examplePuzzle(example("run")), 1, settings);
    const dig = (type: Tetromino, held: boolean, column: number) => {
      const { board } = session.game.state;
      const at = landings(board, type).find(({ piece, garbage }) => garbage && Math.min(...cells(piece).map(([x]) => x)) === column)!;
      expect(session.game.placeAt(at.piece, held, null)).toBe(true);
    };
    dig("T", true, 4);
    dig("Z", true, 2);
    dig("J", false, 0);
    expect(session.progress.solved).toBe(true);
  });
  it("says what is true for each board", () => {
    // Four blocks over the second hole, and none when the quad is done.
    expect(overHole(start("count"), 1)).toBe(4);
    // Five pieces fit over a flat stack, three with a block right beside the hole (page 8 of the same diagram).
    const fits = (rows: string[]) => [..."IJLOSTZ"].filter((t) => landings(boardFromRows(rows), t as Tetromino).some((l) => l.garbage)).join("");
    expect(fits(before(example("flat").steps[1]))).toBe("IJLTZ");
    expect(fits(["SS.S.....S", "XX.XXXXXXX", "XXXX.XXXXX", "XXXXXXXX.X"])).toBe("IJL");
    // The Z takes the same two rows as the T, and leaves a block over the hole.
    const doubles = (t: Tetromino) => landings(start("turn"), t).filter((l) => l.cleared === 2).map((l) => overHole(l.board));
    expect([doubles("T"), doubles("Z")]).toEqual([[0], [1]]);
    // No L and no J does. With one more cell open above, the L fits and leaves nothing, and mirrored the J.
    expect([doubles("L"), doubles("J")]).toEqual([[], []]);
    const flip = (row: string) => [...row].reverse().join("");
    const three = ["sssss...ss", "sssss.ssss", "XXXXXX.XXX", "XXXXXXXX.X"].map((row) => row.toUpperCase());
    const clean = (rows: string[], t: Tetromino) =>
      landings(boardFromRows(rows), t).some((l) => l.cleared === 2 && l.board.flat().filter(Boolean).length === 18);
    expect([clean(three, "L"), clean(three.map(flip), "J")]).toEqual([true, true]);
    // Without the T the I takes two rows.
    expect(Math.max(...landings(start("ahead"), "I").map((l) => l.cleared))).toBe(2);
    // Each piece takes one row of yours and one of garbage.
    expect(played("three").game.log.map((p) => [p.cleared, p.garbageCleared])).toEqual([[2, 1], [2, 1], [2, 1]]);
    // Five rows of garbage with two or three pieces, and every clear keeps the chain.
    for (const id of ["open-well", "fifth-row"]) {
      const { log, state } = played(id).game;
      expect(log.reduce((n, p) => n + p.garbageCleared, 0), id).toBe(5);
      expect(state.b2b, id).toBe(1);
    }
    const quad = { lines: 4, spin: null, b2b: -1, combo: -1, allClear: false };
    expect(attackFor({ ...quad, garbageCleared: true }).total - attackFor({ ...quad, garbageCleared: false }).total).toBe(1);
    expect(ATTACK_RULES.garbageBonus).toBe(1);
  });
  it("has shares of the cleared rows that add up to 100", () => {
    const rows = guide.table!.rows.filter((r) => r.label.startsWith("Rows cleared"));
    for (const i of [0, 1, 2]) expect(rows.reduce((n, r) => n + r.values[i], 0)).toBe(100);
  });
  it("leads to drills that exist, and those lead back", () => {
    for (const { start } of guide.practise) expect(start.kind === "drill" && findDrill(start.id)).toBeTruthy();
    const drills = [...new Set([...MATCH_DRILLS, ...STAGES.flatMap((s) => s.drills)])];
    const link = `${guide.title}: how to do it`;
    /** The drills whose screen has the link. */
    const linked = (screen: (def: DrillDef) => string) => drills.filter((def) => screen(def).replace(/<!-- -->/g, "").includes(link)).map((d) => d.id).sort();
    const ids = ["cheese-10", "cheese-100", "cheese-clean", "cheese-messy", "match-dig", "match-repair"];
    const noop = () => {};
    expect(linked((def) => renderToString(createElement(DrillIntro, {
      def, stage: null, progress: emptyProgress(), active: false, onStart: noop, onGuide: noop,
    })))).toEqual(ids);
    expect(linked((def) => renderToString(createElement(DrillResults, {
      session: new DrillSession(def, 1, settings), stage: null, before: [], onRetry: noop, onRetryFrom: noop, onHome: noop, onGuide: noop,
      onPractise: () => "failed" as const, outcome: { progress: emptyProgress(), priorBest: null, newBest: false, assisted: false, saved: true },
    })))).toEqual(ids);
    for (const { start } of guide.practise) expect(start.kind === "drill" && ids.includes(start.id)).toBe(true);
  });
  it("has a way back to the drill it was opened from", () => {
    const page = (from?: string) =>
      renderToString(createElement(GuideScreen, { guide, settings, from, onHome: () => {}, onStart: () => {} })).replace(/<!-- -->/g, "");
    expect(page("cheese-messy")).toContain(`Back to ${findDrill("cheese-messy")!.drill.title}</button>`);
    expect(page()).not.toContain("Back to");
  });
});
