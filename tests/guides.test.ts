import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MODULES, TECHNIQUES } from "../src/core/catalog";
import { before, examplePuzzle, GUIDES, guideExamples, leftOver, playExample, turnPictures } from "../src/core/guides";
import { emptyProgress } from "../src/core/progress";
import { goalLabel, PuzzleSession } from "../src/core/puzzle";
import { defaultSettings } from "../src/core/settings";
import { findPlacements, findSpins, pathToInputs } from "../src/core/spins";
import { TIERS } from "../src/core/spinVision";
import { GuideScreen } from "../src/ui/GuideScreen";
import { SpinMenu } from "../src/ui/SpinMenu";

const settings = { ...defaultSettings(), instantSoftDrop: true };
const examples = GUIDES.flatMap((guide) => guideExamples(guide).map((example) => ({ ...example, guide })));
const cases = examples.map((e) => [`${e.guide.id}: ${e.id}`, e] as const);

describe("the examples of every guide", () => {
  it("have ids of their own, and boards from the Hard Drop wiki or a real match", () => {
    expect(new Set(examples.map((e) => `${e.guide.id} ${e.id}`)).size).toBe(examples.length);
    for (const { source, id } of examples) {
      if (source.url) expect(source.url, id).toMatch(/^https:\/\/harddrop\.com\/wiki\/\S+$/);
      else expect(source.title, id).toMatch(/^a real TETRA LEAGUE match, (X\+|[A-Z][+-]?|SS) rank, \w+ 2026$/);
    }
  });
  it.each(cases)("%s: every piece gets where it is drawn, and each picture follows from the last", (_, example) => {
    for (const { rows, order } of example.steps) {
      // Small letters are the player's own blocks from before.
      for (const row of rows) expect(row).toMatch(/^[.IJLOSTZXijlostz*]{10}$/);
      expect(rows.join("").match(/\*/g)).toHaveLength(4);
      // The last piece is drawn as the target, every other one with its own letter.
      const drawn = [...rows.join("")].filter((c) => /[A-WYZ]/.test(c)).sort().join("");
      expect(drawn).toBe([...order.slice(0, -1)].flatMap((c) => Array(4).fill(c)).sort().join(""));
    }
    // Throws when a piece cannot get in with instant soft drop.
    const played = playExample(example);
    played.slice(0, -1).forEach(({ after }, i) => {
      expect(after).toEqual(before(example.steps[i + 1]));
    });
  });
  it.each(cases)("%s: can be played by keys, and solves its own puzzle", (_, example) => {
    const def = examplePuzzle(example);
    const session = new PuzzleSession(def, 1, settings);
    for (const { piece, spin } of playExample(example).flatMap((step) => step.moves)) {
      expect(session.status).toBe("playing");
      const { board, active } = session.game.state;
      expect(active!.type).toBe(piece.type);
      const options = { instantSoftDrop: true };
      const same = (m: { piece: typeof piece }) => JSON.stringify(m.piece) === JSON.stringify(piece);
      const { path } = (spin ? findSpins(board, piece.type, options) : findPlacements(board, piece.type, options)).find(same)!;
      const { inputs, exact } = pathToInputs(board, piece.type, path, options);
      expect(exact).toBe(true);
      for (const action of [...inputs, "hardDrop" as const]) {
        session.keyDown(action);
        session.keyUp(action);
      }
    }
    expect(session.status).toBe("solved");
  });
  it("can ask for something else than the clears as they are drawn", () => {
    const goal = { kind: "keepB2b", min: 1 } as const;
    expect(examplePuzzle({ ...examples[0], goal }).goal).toEqual(goal);
  });
  it("tell what each one makes", () => {
    const told = (id: string) =>
      Object.fromEntries(examples.filter((e) => e.guide.id === id).map((e) => [e.id, goalLabel(examplePuzzle(e).goal)]));
    expect(told("t-singles")).toEqual({
      "purple-rain": "Full T-spin Single, then T-spin mini Single",
      hamburger: "Full T-spin Single",
      stand: "Full T-spin Single, then I Quad clear",
      yoshihiro: "T-spin mini Single, then Full T-spin Double",
      "mini-quad": "T-spin mini Single, then I Quad clear",
      "covered-row": "T-spin mini Single, then Full T-spin Double",
    });
    expect(told("two-t-spins")).toEqual({
      "one-roof": "Full T-spin Double, then Full T-spin Double",
      "from-flat": "Full T-spin Double, then Full T-spin Double",
      uncut: "Full T-spin Double, then Full T-spin Double",
      cave: "Full T-spin Double, then Full T-spin Double",
      three: "Full T-spin Double, then Full T-spin Double, then Full T-spin Double",
      donation: "Full T-spin Double",
      train: "Full T-spin Double, then Full T-spin Double",
    });
    expect(told("all-spins")).toEqual({
      hook: "S-spin mini Double",
      passage: "Z-spin mini Single, then Full T-spin Double",
      "point-up": "L-spin mini Double",
      "point-down": "L-spin mini Double",
      cave: "J-spin mini Single, then L-spin mini Double, then J-spin mini Double",
      "j-den": "J-spin mini Double, then Full T-spin Double",
      standing: "S-spin mini Triple",
      flat: "I-spin mini Single",
    });
    expect(told("digging")).toEqual({
      count: "I Quad clear",
      run: "Clear 3 garbage lines",
      flat: "Clear 2 garbage lines",
      turn: "T Double clear",
      ahead: "I Quad clear",
      three: "Clear 3 garbage lines",
      "open-well": "Full T-spin Double, then I Quad clear",
      "fifth-row": "I Quad clear, then L-spin mini Double",
    });
    expect(told("stack-plan")).toEqual({
      side: "I Quad clear",
      middle: "I Quad clear",
      tower: "I Quad clear",
      foresight: "S Double clear, then J Double clear",
      "lst-start": "Full T-spin Double",
      "lst-loop": "Full T-spin Double, then Full T-spin Double",
      filling: "Full T-spin Double",
      skimming: "J Triple clear, then Full T-spin Double",
      "next-roof": "Full T-spin Double, then Full T-spin Double",
      "roof-below": "Full T-spin Double, then Full T-spin Double",
    });
    expect(told("clean-up")).toEqual({
      "l-under": "L-spin mini Double",
      "t-under": "T-spin mini Single",
      "quad-after": "I Quad clear",
      "turn-under": "I Quad clear",
      "row-above": "J Single clear",
      "build-round": "I Triple clear",
      "two-spins": "J-spin mini Double, then Z-spin mini Double",
      "one-block": "L-spin mini Double, then T-spin mini Single",
      "into-slot": "Full T-spin Double",
      restart: "Z Double clear, then Full T-spin Single",
      "one-for-two": "J Double clear",
    });
  });
});

describe("a guide", () => {
  it("is on the Learn tab, with drills and tiers that exist", () => {
    expect(TECHNIQUES.map((m) => m.id)).toEqual(["donations", ...GUIDES.map((g) => g.id)]);
    for (const { id, practise } of GUIDES) {
      expect(MODULES.some((m) => m.id === id)).toBe(true);
      expect(practise.length, id).toBeGreaterThan(0);
      for (const { start } of practise)
        if (start.kind === "spin") expect(TIERS.some((t) => t.id === start.tier), start.tier).toBe(true);
    }
  });
  it.each(GUIDES.map((g) => [g.id, g] as const))("%s: shows every card, step and source", (_, guide) => {
    const html = renderToString(createElement(GuideScreen, { guide, settings, onHome: () => {}, onStart: () => {} }))
      .replace(/<!-- -->/g, "").replaceAll("&#x27;", "'");
    for (const { name } of guide.cards) expect(html).toContain(name);
    const steps = guideExamples(guide).flatMap((e) => e.steps);
    // Each spin with its keys, and in a guide about turns with a picture from before the last one.
    const turns = guideExamples(guide).flatMap(turnPictures).filter((t) => t !== null);
    expect(html.match(/<figure/g)).toHaveLength(steps.length + guideExamples(guide).length + (guide.turns ? turns.length : 0));
    for (const { keys, shift } of turns) {
      expect(html).toContain(`Keys: ${keys}.`);
      expect(html.includes(shift)).toBe(!!guide.turns);
    }
    for (const { text } of steps) expect(html).toContain(text);
    expect(html).toContain("creativecommons.org/licenses/by-sa/4.0");
    expect(html).not.toMatch(/four\.lol/);
    for (const { label } of guide.practise) expect(html).toContain(label);
  });
  it("draws what is left after the last piece", () => {
    const allSpins = guideExamples(GUIDES.find((g) => g.id === "all-spins")!);
    const passage = allSpins.find((e) => e.id === "passage")!;
    expect(leftOver(passage)).toEqual([".....S....", "X....SS..L"]);
    // An empty board is drawn too.
    expect(leftOver(allSpins.find((e) => e.id === "point-up")!)).toEqual(Array(2).fill(".........."));
  });
});

describe("spins with the other pieces", () => {
  const guide = GUIDES.find((g) => g.id === "all-spins")!;
  it("adds up: the shapes are nearly all of them, and each clears one, two or three lines", () => {
    for (const i of [0, 1, 2]) {
      const sum = guide.table!.rows.filter((r) => r.unit === "%").reduce((n, r) => n + r.values[i], 0);
      expect(sum).toBeGreaterThanOrEqual(98);
      expect(sum).toBeLessThanOrEqual(101);
    }
  });
  it("can be opened from Spin vision", () => {
    const menu = renderToString(createElement(SpinMenu, { progress: emptyProgress(), onTier: () => {}, onRush: () => {}, onGuide: () => {} }));
    expect(menu).toContain("Spins of the other pieces");
    expect(menu).toContain("T-spin singles and minis");
    expect(menu).toContain("The kinds of donation");
  });
});
