// The pages of the Learn tab at first sight: what it is, what to press and one
// row with a board for each shape. The rest is one click away, never two.
import { createElement } from "react";
import type { FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DONATION_CARDS } from "../src/core/donationCards";
import { GUIDES } from "../src/core/guides";
import { OPENER_CARDS } from "../src/core/openerCards";
import { defaultSettings } from "../src/core/settings";
import { DonationsScreen } from "../src/ui/DonationsScreen";
import { GuideScreen } from "../src/ui/GuideScreen";
import type { ModuleScreenProps } from "../src/ui/ModuleScreen";
import { OpenerCardsScreen } from "../src/ui/OpenerCardsScreen";
import { closed, visible, wordCount } from "./support/visible";

const noop = () => {};
const page = <P extends ModuleScreenProps>(screen: FunctionComponent<P>, more: Omit<P, keyof ModuleScreenProps>) =>
  renderToString(createElement(screen, { settings: defaultSettings(), onHome: noop, onStart: noop, ...more } as unknown as P))
    .replace(/<!-- -->/g, "").replaceAll("&#x27;", "'").replaceAll("&quot;", '"');

const PAGES: [string, string, readonly string[]][] = [
  ...GUIDES.map((guide): [string, string, string[]] =>
    [guide.id, page(GuideScreen, { guide }), [...guide.basics.points.map(([name]) => name), ...(guide.table ? [guide.table.title] : []), ...guide.cards.map((c) => c.name)]]),
  ["donations", page(DonationsScreen, {}), DONATION_CARDS.map((c) => c.name)],
  ["opener-cards", page(OpenerCardsScreen, {}), ["How often you meet them", ...OPENER_CARDS.map((c) => c.name)]],
];

describe.each(PAGES)("%s", (_, html, titles) => {
  it("fits its shapes and rules into one list", () => {
    // They had 1,300 to 2,200 words.
    expect(wordCount(html)).toBeLessThan(260);
    for (const title of titles) expect(closed(html).filter((c) => c.startsWith(title)), title).toHaveLength(1);
  });

  it("has one main button, and nothing folded away twice", () => {
    expect(html.match(/button primary/g)).toHaveLength(1);
    let depth = 0;
    for (const [tag] of html.matchAll(/<\/?details/g)) {
      depth += tag === "<details" ? 1 : -1;
      expect(depth).toBeLessThan(2);
    }
  });

  it("credits the boards that are in sight", () => {
    expect(visible(html)).toContain("Hard Drop wiki");
  });
});

it("shows a board on the row of every shape", () => {
  for (const [id, html, titles] of PAGES) {
    const boards = [...html.matchAll(/<summary[^>]*>(.*?)<\/summary>/gs)].filter((m) => m[1].includes("<svg")).length;
    const shapes = id === "donations" ? DONATION_CARDS.length : id === "opener-cards" ? OPENER_CARDS.length : GUIDES.find((g) => g.id === id)!.cards.length;
    expect(boards, id).toBe(shapes);
    expect(titles.length, id).toBeGreaterThanOrEqual(shapes);
  }
});
