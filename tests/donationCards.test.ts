import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cells } from "../src/core/board";
import { TECHNIQUES } from "../src/core/catalog";
import { donationOf } from "../src/core/donation";
import { COVERED, DONATION_CARDS, inWords, pictures } from "../src/core/donationCards";
import { boardFromRows } from "../src/core/position";
import { defaultSettings } from "../src/core/settings";
import { LICENSE } from "../src/core/sources";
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
    for (const { rows, source, name } of examples) {
      for (const row of rows) expect(row, name).toMatch(/^[.IJLOSTZX*]{10}$/);
      if (source.url) expect(source.url, name).toMatch(/^https:\/\/harddrop\.com\/wiki\//);
      else expect(source.title, name).toMatch(/real TETRA LEAGUE match, X\+ rank, December 2026/);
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
    expect(before).toEqual(["..X.......", "XXX.......", "XXX.......", "XXX...XXXX", ...Array(4).fill("XXXX.XXXXX")]);
    expect(covered.slice(0, 4)).toEqual(["..X.....S.", "XXXL..ZZSS", "XXXL***ZZS", "XXXLL*XXXX"]);
    expect(after).toEqual(["..X.....S.", "XXXL..ZZSS", ...Array(4).fill("XXXX.XXXXX")]);
    // What a single leaves of the T is a piece like any other.
    const single = DONATION_CARDS.find((c) => c.id === "jl")!.examples[1].rows;
    expect(pictures(single)[2].slice(0, 2)).toEqual(["...SS.....", "XXSSTTTJ.."]);
  });
  it("puts each picture in words that fit the board", () => {
    for (const example of examples) {
      const { rows, by, column, name } = example;
      const letters = [...new Set(rows.join("").replace(/[.X*]/g, ""))];
      const found = donationOf(boardFromRows(pictures(rows)[0]), [...letters.map((l) => pieceIn(rows, l)), pieceIn(rows, "*")])!;
      expect(found.column + 1, name).toBe(column);
      // The lowest piece over the open column.
      expect(rows.map((row) => row[column - 1]).filter((cell) => /[A-WYZ]/.test(cell)).at(-1), name).toBe(by);
    }
    const told = DONATION_CARDS.map((c) => c.examples.map(inWords));
    expect(told[0][0]).toEqual([
      "Column 6 is open.",
      "The Z covers column 6. The T goes into columns 7 to 9.",
      "The T-spin double cleared the cover, and column 6 is open again.",
    ]);
    expect(told[2][1][2]).toBe("The T-spin single cleared the cover, and column 10 is open again.");
  });
  it("leads each to a tier of Spin vision that trains it, or says what the puzzles mix", () => {
    for (const { id, tier, cover, mixed } of DONATION_CARDS) {
      const { puzzles } = TIERS.find((t) => t.id === tier)!;
      // Two doubles in a row have a tier of their own, see twoTSpins.test.ts.
      if (id === "train") {
        expect(puzzles.every((p) => p.kind === "twoDoubles")).toBe(true);
        continue;
      }
      expect(puzzles.every((p) => p.kind === "donation")).toBe(true);
      expect(puzzles.every((p) => p.cover === cover), id).toBe(!mixed);
      if (cover && mixed)
        expect(mixed).toContain(`${puzzles.filter((p) => p.cover === cover).length} of the ${puzzles.length}`);
    }
  });
  it("says what the second slot of the train still lacks once the first double is gone", () => {
    const train = DONATION_CARDS.find((c) => c.id === "train")!;
    const left = train.examples[0].rows.filter((row) => row.includes("."));
    expect(left).toEqual(["...Z....I.", "..ZZ....I.", "XXXXSS.LJJ", "XXXXXX.XXX", "XXXXXX.XXX", "XXXXXX.XXX"]);
    // The second T lies over column 7, and four more cells of its row are open.
    const upper = left[1].slice(0, 5) + "TTT" + left[1].slice(8);
    expect([...upper].filter((c) => c === ".")).toHaveLength(4);
    expect(train.also).toContain("still needs the rest of its row and a roof");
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
  it("is on the Learn tab", () => {
    expect(TECHNIQUES.some((m) => m.id === "donations")).toBe(true);
  });
  it("shows each kind with three pictures an example, its share and a way to practise it", () => {
    for (const { name, share, mixed } of DONATION_CARDS) {
      expect(html).toContain(name);
      if (mixed) expect(html).toContain(mixed);
      else expect(html).toContain(`aria-label="Practise: ${name}"`);
      if (share) expect(html).toContain(`${share[2]} of 100 donations at X+ rank, ${share[0]} of 100 from B to SS`);
    }
    expect(html.match(/<figure/g)).toHaveLength(3 * examples.length);
    const label = (id: string) => html.split(`id="${id}"`)[1].split("</section>")[0].match(/>Practise ([^<]+)<\/button>/)?.[1];
    expect(["other", "train"].map((id) => label(`donation-${id}`))).toEqual(["mixed donations", "two doubles in a row"]);
  });
  it("credits the page of every board, and the licence of the wiki", () => {
    for (const { source, name } of examples) expect(html, name).toContain(source.url ? `href="${source.url}"` : source.title);
    expect(html.split(LICENSE.name)).toHaveLength(examples.filter((e) => e.source.url).length + 2); // and once for the boards on the rows
  });
  it("says what counts as a donation, and which covers were not counted", () => {
    expect(html).toMatch(/at least two empty cells/);
    expect(html).toMatch(/full T-spin/);
    expect(html).toMatch(/round ended/);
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
