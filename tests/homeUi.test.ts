import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { STAGES } from "../src/core/curriculum";
import { emptyProgress } from "../src/core/progress";
import { HomeHero } from "../src/ui/HomeHero";
import { HOME_TABS } from "../src/ui/HomeTabs";
import { HomeScreen } from "../src/ui/HomeScreen";
import type { HomeTab } from "../src/ui/HomeTabs";

const noop = () => {};
const home = (tab: HomeTab) =>
  renderToString(
    createElement(HomeScreen, {
      tab, onTab: noop, freeplayActive: false, onFreeplay: noop, onOpen: noop,
      instantSoftDrop: false, onReviewOpener: noop, onHandling: noop, onDecision: noop,
      onDrill: noop, onVision: noop, onPuzzle: noop, onPuzzleSet: noop, onLesson: noop,
      onSettings: noop, onSpinVision: noop,
    }),
  );

describe("home screen", () => {
  it("leads with the next drill and freeplay, settings rightmost", () => {
    const html = home("curriculum").replace(/<!-- -->/g, "");
    const first = STAGES[0].drills[0].title;
    expect(html).toContain(`Start ${first}`);
    expect(html).toContain("Play freeplay");
    expect(html).toContain("Settings</button></nav></header>");
    expect(html.indexOf(`Start ${first}`)).toBeLessThan(html.indexOf('role="tablist"'));
  });

  it("renders one selected tab and only its panel", () => {
    const html = home("library");
    for (const { label } of HOME_TABS) expect(html).toContain(`>${label}</button>`);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toContain('id="home-panel-library"');
    expect(html).toContain("Side track: openers");
    expect(html).not.toContain("Your data");
  });

  it("offers resume once freeplay has started and flags due reviews", () => {
    const html = renderToString(
      createElement(HomeHero, {
        progress: emptyProgress(), freeplayActive: true, due: 3,
        onDrill: noop, onFreeplay: noop, onAllStages: noop, onReview: noop,
      }),
    ).replace(/<!-- -->/g, "");
    expect(html).toContain("Resume freeplay");
    expect(html).toContain("3 due");
  });
});
