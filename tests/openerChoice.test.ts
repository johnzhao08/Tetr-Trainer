import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cells as cellsAt, TYPES } from "../src/core/board";
import type { Piece, Tetromino } from "../src/core/board";
import { MODULES } from "../src/core/catalog";
import { arrangements, buildFrom, ruledOut, whyNot } from "../src/core/openerBuild";
import {
  ALWAYS, ask, ASKED, buildModule, CHOICE_ID, choiceRecord, nameAndShare, openerName, orderText, PICKS, pickText, possible, STARTS,
} from "../src/core/openerChoice";
import { OPENER_CARDS } from "../src/core/openerCards";
import { BAGS } from "../src/core/openerNames";
import { buildPlan } from "../src/core/openers";
import type { OpenerDef } from "../src/core/openers";
import { boardFromRows, mirrorPosition, rowsToCells, SWAP } from "../src/core/position";
import { emptyProgress, exportProgress, importProgress, MAX_PER_DRILL, MAX_SPIN, recordSession } from "../src/core/progress";
import { ScenarioDrill } from "../src/core/scenario";
import type { Action } from "../src/core/settings";
import { defaultSettings } from "../src/core/settings";
import { findPlacements, findSpins, pathToInputs } from "../src/core/spins";
import { TIERS, tierStatus } from "../src/core/spinVision";
import { READY_SCREENS } from "../src/ui/ModuleScreen";
import { OpenerChoiceScreen } from "../src/ui/OpenerChoiceScreen";

const ids = OPENER_CARDS.map((card) => card.id);
const options = { instantSoftDrop: true };
const cellsOf = (piece: Piece) => cellsAt(piece).map((cell) => cell.join());
const mirrorRows = (rows: readonly string[]) => mirrorPosition({ rows: [...rows], queue: [] }).rows;
const orders = (left: readonly string[]): string[] =>
  left.length ? left.flatMap((type) => orders(left.filter((other) => other !== type)).map((rest) => type + rest)) : [""];
const BAG_ORDERS = orders(TYPES);
const mirrored = (bag: string) => [...bag].map((type) => SWAP[type as Tetromino]).join("");
/** Every 97th order, so that all first pieces are in it. */
const sample = BAG_ORDERS.filter((_, i) => i % 97 === 0);
const full = (rows: readonly string[]) => rows.filter((row) => !row.includes("."));

/** The same question asked of the solver behind the opener lessons, which tries every landing on the real board. */
function solverSays(rows: readonly string[], bag: string): boolean {
  const spun = full(rows).some((row) => row.includes("T"));
  const guide = spun ? rows.map((row) => row.replaceAll("T", "*")) : rows;
  const goals = [{ kind: "tspin", lines: full(rows).length }] as OpenerDef["goals"];
  const def = { solve: spun ? "spin" : "shape", goals } as OpenerDef;
  // The eighth piece is there to let go of what is in hold.
  const queue = [...bag, "O"] as Tetromino[];
  return buildPlan(def, guide, boardFromRows([]), null, queue, options.instantSoftDrop) !== null;
}

/** The solver never clears a row without a spin, as the last piece of the Stickfin picture does. */
const solvable = (rows: readonly string[]) => !full(rows).length || full(rows).some((row) => row.includes("T"));

describe("which openers a first bag allows", () => {
  it("agrees with the solver of the opener lessons, for every picture and its mirror", () => {
    let checked = 0;
    for (const id of ids)
      for (const bag of sample) {
        const says = BAGS[id].filter(solvable).some((rows) => solverSays(rows, bag) || solverSays(mirrorRows(rows), bag));
        const build = buildFrom(id, bag);
        // The solver cannot be asked about the Stickfin picture of the SDPC.
        if (!says && build && !solvable(build.rows)) continue;
        expect(build !== null, `${id} ${bag}`).toBe(says);
        checked++;
      }
    expect(checked).toBeGreaterThan(ids.length * sample.length * 0.9);
  });

  it("gives an order that builds the picture in the game, key by key", () => {
    const settings = { ...defaultSettings(), ...options };
    let played = 0;
    for (const id of ids)
      for (const bag of sample.filter((_, i) => i % 6 === 0)) {
        const build = buildFrom(id, bag);
        if (!build) continue;
        played++;
        const drill = new ScenarioDrill(played, settings, buildModule(id, bag)!.steps[0].scenario);
        const press = (actions: readonly Action[]) => actions.forEach((action) => {
          drill.keyDown(action);
          drill.keyUp(action);
        });
        const at = new Map(rowsToCells(build.rows).map(({ x, y, char }) => [`${x},${y}`, char]));
        for (const { piece, how, spins } of build.moves) {
          expect(drill.result, `${id} ${bag}`).toBeNull();
          if (how !== "place") press(["hold"]);
          if (how === "hold") continue;
          const { board, active } = drill.state;
          expect(active!.type, `${id} ${bag}`).toBe(piece);
          const { path } = [...(spins ? findSpins(board, piece, options) : findPlacements(board, piece, options))]
            .find((m) => m.after.flat().filter(Boolean).length + 10 * m.lines === board.flat().filter(Boolean).length + 4 &&
              cellsOf(m.piece).every((cell) => at.get(cell) === piece))!;
          const { inputs, exact } = pathToInputs(board, piece, path, options);
          expect(exact).toBe(true);
          press([...inputs, "hardDrop"]);
        }
        expect(drill.result, `${id} ${bag}`).toBe("success");
      }
    expect(played).toBeGreaterThan(50);
  });

  it("gives the mirrored board for the mirrored bag", () => {
    let oneSide = 0;
    for (const id of ids)
      for (const bag of sample) {
        const [here, there] = [buildFrom(id, bag), buildFrom(id, mirrored(bag))];
        expect(there !== null, `${id} ${bag}`).toBe(here !== null);
        if (!here || BAGS[id].length > 1) continue;
        // Both sides can work; the picture as it is drawn is then the answer for both bags.
        if (solverSays(BAGS[id][0], bag) && solverSays(mirrorRows(BAGS[id][0]), bag)) continue;
        oneSide++;
        expect(there!.rows, `${id} ${bag}`).toEqual(mirrorRows(here.rows));
      }
    expect(oneSide).toBeGreaterThan(20);
  });

  it("rules an opener out only when no other pieces make the same outline either", () => {
    let asked = 0;
    for (const id of ASKED) {
      const spins = (rows: readonly string[]) => full(rows).some((row) => row.includes("T"));
      const others = BAGS[id].flatMap((rows) => arrangements(rows).filter((other) => spins(other) === spins(rows)));
      for (const bag of sample.filter((_, i) => i % 3 === 0)) {
        if (!ruledOut(id, bag)) continue;
        for (const rows of others)
          for (const side of [rows, mirrorRows(rows)]) {
            asked++;
            expect(solverSays(side, bag), `${id} ${bag} ${side.join()}`).toBe(false);
          }
      }
    }
    expect(asked).toBeGreaterThan(200);
    // A real round began with this bag and a perfect clear opener, but not with the pieces of its diagram.
    expect(buildFrom("pco", "ILSJZOT")).toBeNull();
    expect(ruledOut("pco", "ILSJZOT")).toBe(false);
    for (const id of ids)
      for (const rows of BAGS[id]) {
        const outline = (r: readonly string[]) => r.map((row) => row.replace(/[^.]/g, "#")).join();
        const found = arrangements(rows);
        expect(found.map((r) => r.join())).toContain(rows.join());
        for (const other of found) expect(outline(other)).toBe(outline(rows));
      }
  });

  it("does not take the outline of LST without its T-spin for LST, and says so", () => {
    // Hold O, place T, swap for O, place Z and J, swap for S, place I and L: two rows go, and no T spins.
    const rows = ["....ZOO...", "...ZZOO..J", "LLLZTTTSSJ", "LIIIITSSJJ"];
    expect(arrangements(mirrorRows(BAGS.lst[0])).map((r) => r.join())).toContain(rows.join());
    let board = boardFromRows([]);
    for (const type of "TOZJSIL") {
      const want = rowsToCells(rows).filter((c) => c.char === type).map(({ x, y }) => `${x},${y}`).sort();
      const put = findPlacements(board, type as Tetromino, options).find((m) => cellsOf(m.piece).sort().join() === want.join())!;
      expect(put.lines, type).toBe(type === "L" ? 2 : 0);
      board = put.after;
    }
    expect(ruledOut("lst", "OTSZJLI")).toBe(true);
    const html = renderToString(createElement(OpenerChoiceScreen, { settings: defaultSettings(), onHome: () => {}, onStart: () => {} }));
    expect(html).toContain("An opener whose first bag ends in a T-spin counts only with that spin.");
  });

  it("asks only about openers that a bag can rule out, and says so of the others", () => {
    expect([...ASKED, ...ALWAYS].sort()).toEqual([...ids].sort());
    const share = (id: string) => BAG_ORDERS.filter((bag) => ruledOut(id, bag)).length / BAG_ORDERS.length;
    for (const id of ASKED) expect(share(id), id).toBeGreaterThan(0.09);
    // The page says that at least 97 of 100 bags allow them.
    for (const id of ALWAYS) expect(share(id), id).toBeLessThan(0.03);
  });
});

it("names pieces that really come too early or lie in the way", () => {
  const seen = new Set<string>();
  for (const id of ids)
    for (const bag of BAG_ORDERS.filter((_, i) => i % 11 === 0)) {
      if (!ruledOut(id, bag)) continue;
      const { rows, text } = whyNot(id, bag);
      const at = `${id} ${bag}: ${text}`;
      expect(text, at).toMatch(/^The [IJLOSTZ] [^,]+(, and the [IJLOSTZ],? .+|, as the [IJLOSTZ] covers its place)\.$/);
      const cells = rowsToCells(rows);
      const touch = (a: string, b: string, how: (rows: number) => boolean) =>
        cells.some((c) => c.char === a && cells.some((d) => d.char === b && d.x === c.x && how(c.y - d.y)));
      const later = (a: string, b: string) => bag.indexOf(a) > bag.indexOf(b);
      const covers = (a: string, b: string) => touch(b, a, (rows) => rows > 0);
      const claims: [string, RegExp, (piece: string, other: string) => boolean][] = [
        ["waits", /([A-Z]) waits in hold for the ([A-Z])/, (a, b) => later(b, a)],
        ["lies on", /([A-Z]) comes before the ([A-Z]) it has to lie on/, (a, b) => later(b, a) && touch(a, b, (rows) => rows === 1)],
        ["goes first", /([A-Z]) comes before the ([A-Z]), which has to go down first/, (a, b) => later(b, a)],
        ["stuck", /([A-Z]) is stuck in hold, as the ([A-Z]) covers its place/, covers],
        ["covered", /([A-Z]) comes after the ([A-Z]), which covers its place/, (a, b) => later(a, b) && covers(a, b)],
        ["spare", /([A-Z]),?(?: which)? has no place in this (picture)/, (a) => !rows.join("").includes(a)],
      ];
      for (const [kind, words, holds] of claims) {
        const [, piece, other] = words.exec(text) ?? [];
        if (!piece) continue;
        expect(holds(piece, other), at).toBe(true);
        seen.add(kind);
      }
    }
  expect([...seen].sort()).toEqual(["covered", "goes first", "lies on", "spare", "stuck", "waits"]);
});

describe("a question", () => {
  const questions = Array.from({ length: 240 }, (_, seed) => ask(seed));

  it("shows a first bag and three openers, of which exactly one works or none", () => {
    expect(ask(7)).toEqual(questions[7]);
    for (const { bag, options, right } of questions) {
      expect([...bag].sort().join("")).toBe([...TYPES].sort().join(""));
      expect(new Set(options).size).toBe(3);
      for (const id of options) {
        expect(ASKED).toContain(id);
        if (id === right) expect(buildFrom(id, bag)).not.toBeNull();
        else expect(ruledOut(id, bag), `${id} ${bag}`).toBe(true);
      }
    }
  });
  it("always ends: when it finds no bag, it asks one that is known to work", () => {
    const { bag, options, right } = ask(1, 0);
    expect(ask(2, 0)).toEqual({ bag, options, right });
    expect(options).toHaveLength(3);
    expect(options.every((id) => (id === right ? buildFrom(id, bag) : ruledOut(id, bag)))).toBe(true);
    // Real questions never come to that.
    for (const q of questions) expect(q).not.toBe(ask(1, 0));
  });
  it("has its answer in every place about as often, and so gives no opener away", () => {
    const places = [0, 1, 2, -1].map((place) => questions.filter((q) => q.options.indexOf(q.right ?? "") === place).length);
    for (const n of places) expect(n).toBeGreaterThan(240 / 8);
    for (const id of ASKED) {
      const shown = questions.filter((q) => q.options.includes(id));
      expect(shown.length, id).toBeGreaterThan(30);
      expect(shown.filter((q) => q.right === id).length / shown.length, id).toBeLessThan(0.5);
    }
  });
});

describe("what strong players do", () => {
  it("counts each start once, at most as often as the bag allowed it", () => {
    expect(Object.keys(PICKS).sort()).toEqual([...ids].sort());
    expect(STARTS).toEqual([929, 887, 3775]);
    for (const [id, bands] of Object.entries(PICKS)) {
      const works = BAG_ORDERS.filter((bag) => buildFrom(id, bag)).length / BAG_ORDERS.length;
      bands.forEach(([chosen, allowed], i) => {
        expect(chosen, id).toBeLessThanOrEqual(allowed);
        // Fails when a board of the opener changed: count again with the script named above PICKS.
        expect(Math.abs(allowed / STARTS[i] - works), `${id} has other boards now`).toBeLessThan(0.05);
      });
    }
  });
  it("puts it in words, without a number where there were too few", () => {
    expect(pickText("sdpc-c-spin")).toBe(
      "When the bag allows it, 35 of 100 rounds at X+ start with it, 29 at U and X, and 17 from B to SS.");
    expect(pickText("dt-cannon")).toBe(
      "When the bag allows it, fewer than 1 of 100 rounds at X+ start with it, fewer than 1 at U and X, and 6 from B to SS.");
    expect(pickText("mechanical-tsd")).toBe("Too few rounds start with it to say how often.");
    expect(["pco", "dt-cannon", "mechanical-tsd"].map(nameAndShare)).toEqual([
      "Perfect clear opener (19 of 100)", "DT Cannon (fewer than 1 of 100)", "Mechanical T-spin doubles (too few rounds to say)",
    ]);
  });
  it("ranks what a bag allows by the choice of X+ players", () => {
    const rate = (id: string) => PICKS[id][2][0] / PICKS[id][2][1];
    for (const bag of sample) {
      const found = possible(bag);
      expect([...found].sort()).toEqual(ids.filter((id) => buildFrom(id, bag)).sort());
      expect(found.map(rate)).toEqual(found.map(rate).sort((a, b) => b - a));
    }
  });
});

it("says the order of the pieces with the hold", () => {
  const build = buildFrom("lst", "ILZOSJT")!;
  expect(build.rows).toEqual(BAGS.lst[0]);
  expect(orderText(build)).toEqual(["Place I", "Place L", "Place Z", "Place O", "Place S", "Place J", "Spin T"]);
  // The T has to go in last, so it waits, and the next bag lets go of it.
  expect(orderText(buildFrom("lst", "TILZOSJ")!)).toEqual([
    "Hold T", "Place I", "Place L", "Place Z", "Place O", "Place S", "Place J", "Hold the next piece, spin T",
  ]);
});

it("counts right answers as the donation quiz does, passed at 8 of the last 10", () => {
  expect(TIERS.some((t) => t.id === CHOICE_ID)).toBe(false);
  let p = emptyProgress();
  for (let i = 0; i < 10; i++) p = recordSession(p, choiceRecord(i > 1, `r${i}`, i, 1000 + 100 * i));
  const status = { tries: 10, solved: 8, passed: true, medianMs: 1550 };
  expect(tierStatus(p, CHOICE_ID)).toEqual(status);
  expect(tierStatus(importProgress(exportProgress(p))!, CHOICE_ID)).toEqual(status);
  // Room for every kind of quick puzzle: the tiers, the rush, the donation quiz and this one.
  expect(MAX_SPIN).toBeGreaterThanOrEqual((TIERS.length + 3) * MAX_PER_DRILL);
});

it("names the openers and the bag, and shows no board before the answer", () => {
  expect(MODULES.some((m) => m.id === "opener-choice")).toBe(true);
  const html = renderToString(createElement(() =>
    READY_SCREENS["opener-choice"]({ settings: defaultSettings(), onHome: () => {}, onStart: () => {} })));
  expect(ASKED.filter((id) => html.includes(openerName(id))).length).toBeGreaterThanOrEqual(3);
  expect(html).toContain("None of these");
  expect(html).toMatch(/aria-label="First bag: [IJLOSTZ](, [IJLOSTZ]){6}"/);
  expect(html).not.toContain("mini-board");
  expect(html).not.toContain("When the bag allows it");
  expect(html).not.toContain("fail");
});
