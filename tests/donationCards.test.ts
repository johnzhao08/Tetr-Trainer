import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cells } from "../src/core/board";
import { REFERENCE } from "../src/core/catalog";
import { donationOf } from "../src/core/donation";
import { COVERED, DONATION_CARDS, pictures } from "../src/core/donationCards";
import { boardFromRows } from "../src/core/position";
import { defaultSettings } from "../src/core/settings";
import { findSpins } from "../src/core/spins";
import { TIERS } from "../src/core/spinVision";
import { DonationsScreen } from "../src/ui/DonationsScreen";
import { SpinMenu } from "../src/ui/SpinMenu";
import { emptyProgress } from "../src/core/progress";
import { pieceIn } from "./support/pictures";

const examples = DONATION_CARDS.flatMap((card) =>
  card.examples.map((example, i) => ({ ...example, card, name: `${card.id} ${i + 1}` })));

describe("the kinds of donation", () => {
  it("cites where each board comes from", () => {
    for (const { rows, title, url, name } of examples) {
      for (const row of rows) expect(row, name).toMatch(/^[.IJLOSTZX*]{10}$/);
      if (url) expect(url, name).toMatch(/^https:\/\/four\.lol\/methods\//);
      else expect(title, name).toMatch(/real TETRA LEAGUE match, X\+ rank, December 2026/);
    }
  });
  it.each(examples.map((e) => [e.name, e] as const))("%s: covers a column, and the T that opens it can get in", (_, { rows, card }) => {
    const letters = [...new Set(rows.join("").replace(/[.X*]/g, ""))];
    const board = boardFromRows(pictures(rows)[0]);
    const t = pieceIn(rows, "*");
    const found = donationOf(board, [...letters.map((letter) => pieceIn(rows, letter)), t]);
    expect(found).not.toBeNull();
    if (card.cover) expect(found!.type).toBe(card.cover);
    const spins = findSpins(boardFromRows(pictures(rows)[1].map((row) => row.replaceAll("*", "."))), "T");
    const cellsOf = (piece: typeof t) => cells(piece).map((c) => c.join()).sort().join(" ");
    expect(spins.find((m) => cellsOf(m.piece) === cellsOf(t))?.spin).toBe("full");
  });
  it("draws the open column, the cover, and the column open again", () => {
    const [before, covered, after] = pictures(DONATION_CARDS.find((c) => c.id === "jl")!.examples[0].rows);
    expect(before).toEqual(["XXX......X", "XXXXXX...X", ...Array(4).fill("XXXXXXX.XX")]);
    expect(covered.slice(0, 3)).toEqual(["....SS..J.", "XXXSS***JX", "XXXXXX*JJX"]);
    expect(after).toEqual(["....SS..J.", ...Array(4).fill("XXXXXXX.XX")]);
    // What a single leaves of the T is a piece like any other.
    const single = DONATION_CARDS.find((c) => c.id === "jl")!.examples[1].rows;
    expect(pictures(single)[2].slice(0, 2)).toEqual(["X....SST.J", "XXZZSSTT.J"]);
  });
  it("leads each to a tier of Spin vision that trains it", () => {
    for (const { tier, cover } of DONATION_CARDS) {
      const found = TIERS.find((t) => t.id === tier)!;
      expect(found.puzzles.every((p) => p.kind === "donation")).toBe(true);
      if (cover && cover !== "other") expect(found.puzzles.every((p) => p.cover === cover)).toBe(true);
    }
  });
  it("adds up: every donation has one kind of cover, and every cover one end", () => {
    const kinds = DONATION_CARDS.filter((c) => c.share);
    for (const i of [0, 1, 2]) {
      expect(Math.abs(kinds.reduce((sum, c) => sum + c.share![i], 0) - 100)).toBeLessThanOrEqual(1);
      expect(Math.abs(COVERED.reduce((sum, row) => sum + row.of100[i], 0) - 100)).toBeLessThanOrEqual(1);
    }
  });
});

describe("the page", () => {
  const html = renderToString(createElement(DonationsScreen, { settings: defaultSettings(), onHome: () => {}, onStart: () => {} }))
    .replace(/<!-- -->/g, "");
  it("is in the Library", () => {
    expect(REFERENCE.some((m) => m.id === "donations")).toBe(true);
  });
  it("shows each kind with three pictures an example, its share and a way to practise it", () => {
    for (const { name, share } of DONATION_CARDS) {
      expect(html).toContain(name);
      expect(html).toContain(`aria-label="Practise: ${name}"`);
      if (share) expect(html).toContain(`${share[2]} of 100 donations at X+ rank, ${share[0]} of 100 from B to SS`);
    }
    expect(html.match(/<figure/g)).toHaveLength(3 * examples.length);
  });
  it("tells good from bad and shows what became of covered columns", () => {
    expect(html).toContain("Is it worth it?");
    for (const { label } of COVERED) expect(html).toContain(label);
    expect(html).toContain("<td>21%</td><td>36%</td><td>45%</td>");
  });
  it("can be opened from the donations of Spin vision", () => {
    const menu = renderToString(createElement(SpinMenu, { progress: emptyProgress(), onTier: () => {}, onRush: () => {}, onGuide: () => {} }));
    expect(menu).toContain("The kinds of donation");
  });
});
