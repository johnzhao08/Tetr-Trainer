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
import { LICENSE } from "../src/core/sources";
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
    expect(OPENER_CARDS.map((c) => c.id)).toEqual([
      "sdpc-c-spin", "pco", "tki", "lst", "mountainous-2", "gamushiro", "stray-cannon", "mko", "honey-cup", "dt-cannon", "mechanical-tsd",
    ]);
    for (const card of OPENER_CARDS) {
      expect(card.sources[0].url).toMatch(/^https:\/\/harddrop\.com\/wiki\//);
      // A board without a page comes from a match, told by rank and month.
      for (const { title, url } of card.sources) if (!url) expect(title).toMatch(/real TETRA LEAGUE match, X\+ rank, December 2026/);
      for (const { rows, name } of steps(card)) for (const row of rows) expect(row, name).toMatch(/^[.IJLOSTZX*]{10}$/);
    }
  });

  it("starts each with whole pieces of one bag, one of them in hold at most", () => {
    for (const card of OPENER_CARDS) {
      const cells = card.steps[0].rows.join("").replaceAll(".", "").replaceAll("*", "T");
      const count = [..."IJLOSZT"].map((type) => cells.split(type).length - 1);
      expect(cells, card.id).not.toContain("X");
      expect(count.every((n) => n === 4 || n === 0), card.id).toBe(true);
      expect(count.filter((n) => n === 4).length, card.id).toBeGreaterThanOrEqual(6);
    }
  });

  it("draws an empty board after an all clear: whole rows, and the attack of a double and of a quad", () => {
    const clear = (lines: number) => attackFor({ lines, spin: null, b2b: -1, combo: -1, garbageCleared: false, allClear: true }).total;
    const [card, ...others] = OPENER_CARDS.filter((c) => c.steps.some((s) => s.allClear));
    const step = card.steps.find((s) => s.allClear)!;
    expect(others).toEqual([]);
    expect(card.id).toBe("pco");
    expect(step.rows.every((row) => !row.includes("."))).toBe(true);
    expect(step.allClear).toEqual([clear(2), clear(4)]);
  });

  it("counts how often real rounds start with each, no more than all of them", () => {
    for (const rank of [0, 1, 2]) {
      const shares = OPENER_CARDS.map((c) => c.share[rank]);
      expect(shares.every((n) => n >= 0)).toBe(true);
      expect(shares.reduce((a, b) => a + b)).toBeLessThan(100);
    }
  });

  it("marks full T-spins that a player can reach, with the lines and attack the card says", () => {
    for (const card of OPENER_CARDS) {
      let b2b = -1;
      for (const { rows, spin, between, name } of steps(card)) {
        // Lines they cleared in the meantime were spins, which keep the chain.
        if (between) b2b = Math.max(b2b, 0);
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
      for (const { rows, piece, spin, between = 0, name } of steps(card)) {
        const filled = rows.join("").replaceAll(".", "").length;
        cleared += between;
        expect(filled, name).toBe(4 * piece - 10 * cleared);
        cleared += spin?.lines ?? 0;
      }
    }
  });

  it("goes forward in time", () => {
    for (const { steps } of OPENER_CARDS) {
      const pieces = steps.map((s) => s.piece);
      expect(pieces.slice(0, -1).every((n, i) => n < pieces[i + 1])).toBe(true);
    }
  });
});

describe("the page", () => {
  const html = renderToString(createElement(OpenerCardsScreen, { settings: defaultSettings(), onHome: () => {}, onStart: () => {} })).replace(/<!-- -->/g, "");

  it("is with the openers on the Learn tab", () => {
    expect(SIDE_TRACK.some((m) => m.id === "opener-cards")).toBe(true);
  });

  it("shows every step with its attack in words, and offers both drills", () => {
    for (const card of OPENER_CARDS) {
      expect(html).toContain(card.name);
      for (const { spin, allClear, piece, between } of card.steps) {
        if (between) continue; // Has a test of its own.
        const when = `Piece ${piece}`;
        if (allClear) expect(html).toContain(`${when}: all clear, ${allClear[0]} to ${allClear[1]} lines`);
        else expect(html).toContain(spin ? `${when}: T-spin ${NAMES[spin.lines]}, ${spin.attack} lines` : `${when}: no attack`);
      }
    }
  });

  it("lists how often you meet each, with a way to its card", () => {
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    for (const card of OPENER_CARDS) {
      expect(table).toContain(`<a href="#${card.id}">${card.name}</a>`);
      expect(html).toContain(`id="${card.id}"`);
    }
    // From B to SS rank, at U and X, and at X+.
    expect(table).toContain("<td>14.1%</td><td>24.4%</td><td>29.9%</td>");
    // What is left is the last row, so each column adds up as it stands there.
    const shown = [...table.matchAll(/<td>([\d.]+)%<\/td>/g)].map((m) => Number(m[1]));
    expect(shown).toHaveLength(3 * (OPENER_CARDS.length + 1));
    for (const i of [0, 1, 2]) expect(shown.filter((_, at) => at % 3 === i).reduce((a, b) => a + b)).toBeCloseTo(100, 5);
  });

  it("tells that the double of a perfect clear opener comes when there was no all clear", () => {
    expect(html).toContain("Without the all clear, piece 14: T-spin Double after a Single, 5 lines");
  });

  it("tells examples from averages", () => {
    expect(html).toContain("The pictures are examples");
    expect(html).toContain("Average lines of attack in each of the first four bags: 2, 4, 5, 7.");
  });

  it("offers both drills", () => {
    for (const id of ["survive-opener", "versus-tspinner"]) expect(html).toContain(`Start ${findDrill(id)!.drill.title}`);
  });

  it("credits the page of every board, and the licence of the wiki on each card", () => {
    for (const { sources } of OPENER_CARDS) for (const { title, url } of sources) expect(html).toContain(url ? `href="${url}"` : title);
    expect(html.split(LICENSE.name)).toHaveLength(OPENER_CARDS.length + 2); // and once for the boards on the rows
  });

  it("offers a drill on every card", () => {
    for (const card of OPENER_CARDS) expect(html).toContain(`aria-label="Practise against it: ${card.name}"`);
  });
});
