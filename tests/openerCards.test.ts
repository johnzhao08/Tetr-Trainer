import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { attackFor } from "../src/core/attack";
import { cells } from "../src/core/board";
import { SIDE_TRACK } from "../src/core/catalog";
import { findDrill } from "../src/core/drillLookup";
import { OPENER_CARDS } from "../src/core/openerCards";
import type { OpenerCard } from "../src/core/openerCards";
import { defaultSettings } from "../src/core/settings";
import { findSpins } from "../src/core/spins";
import { boardFromRows } from "../src/core/structures";
import { OpenerCardsScreen } from "../src/ui/OpenerCardsScreen";

/** The cells marked for the T, as "x,y" from the bottom left. */
const marked = (rows: readonly string[]) =>
  rows.flatMap((row, i) => [...row].flatMap((c, x) => (c === "*" ? [`${x},${rows.length - 1 - i}`] : []))).sort();

/** The T-spin on the marked cells, found by the engine, or undefined. */
const spinOf = (rows: readonly string[]) =>
  findSpins(boardFromRows(rows.map((r) => r.replaceAll("*", "."))), "T")
    .find(({ piece }) => cells(piece).map(([x, y]) => `${x},${y}`).sort().join() === marked(rows).join());

const NAMES = ["", "Single", "Double", "Triple"];
const steps = (card: OpenerCard) => card.steps.map((step) => ({ ...step, name: `${card.id}, piece ${step.piece}` }));

describe("the cards of openers to expect", () => {
  it("draws ten columns of pieces and cites where each board comes from", () => {
    expect(OPENER_CARDS.map((c) => c.id)).toEqual(["sdpc-c-spin", "mechanical-tsd", "lst"]);
    for (const card of OPENER_CARDS) {
      expect(card.source.url).toMatch(/^https:\/\/(four\.lol|harddrop\.com)\//);
      for (const { rows, name } of steps(card)) for (const row of rows) expect(row, name).toMatch(/^[.IJLOSTZX*]{10}$/);
    }
  });

  it("starts each with one bag: six pieces and room for the T, or all seven", () => {
    for (const card of OPENER_CARDS) {
      const [{ rows }] = card.steps;
      const count = (c: string) => rows.join("").split(c).length - 1;
      expect(rows.join("")).not.toContain("X");
      for (const type of "IJLOSZ") expect(count(type), `${card.id} ${type}`).toBe(4);
      expect(count("T") + count("*"), card.id).toBe(4);
    }
  });

  it("marks full T-spins that a player can reach, with the lines and attack the card says", () => {
    for (const card of OPENER_CARDS) {
      let b2b = -1;
      for (const { rows, spin, name } of steps(card)) {
        const found = spinOf(rows);
        if (!spin) {
          expect(marked(rows), name).toEqual([]);
          continue;
        }
        expect([found?.spin, found?.lines], name).toEqual(["full", spin.lines]);
        const attack = attackFor({ lines: spin.lines, spin: "full", b2b, combo: -1, garbageCleared: false, allClear: false });
        expect(attack.total, name).toBe(spin.attack);
        b2b = attack.b2b;
      }
    }
  });

  it("holds as many cells as the pieces it names leave behind, so no picture is dated too early", () => {
    for (const card of OPENER_CARDS) {
      let cleared = 0;
      for (const { rows, piece, spin, name } of steps(card)) {
        const filled = rows.join("").replaceAll(".", "").length;
        if (piece) expect(filled, name).toBe(4 * piece - 10 * cleared);
        cleared += spin?.lines ?? 0;
      }
    }
  });

  it("goes forward in time, and leaves out the piece only for a pattern at the end", () => {
    for (const { steps } of OPENER_CARDS) {
      const pieces = steps.map((s) => s.piece ?? Infinity);
      expect(pieces.slice(0, -1).every((n, i) => n < pieces[i + 1])).toBe(true);
    }
  });
});

describe("the page", () => {
  const html = renderToString(createElement(OpenerCardsScreen, { settings: defaultSettings(), onHome: () => {}, onStart: () => {} })).replace(/<!-- -->/g, "");

  it("is in the side track of the Library", () => {
    expect(SIDE_TRACK.some((m) => m.id === "opener-cards")).toBe(true);
  });

  it("shows every step with its attack in words, and offers both drills", () => {
    for (const card of OPENER_CARDS) {
      expect(html).toContain(card.name);
      for (const { spin, piece } of card.steps) {
        const when = piece ? `Piece ${piece}` : "Later";
        expect(html).toContain(spin ? `${when}: T-spin ${NAMES[spin.lines]}, ${spin.attack} lines` : `${when}: no attack`);
      }
    }
    for (const id of ["survive-opener", "versus-tspinner"]) expect(html).toContain(`Start ${findDrill(id)!.drill.title}`);
  });
});
