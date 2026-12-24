import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HOME_TABS } from "../src/ui/HomeTabs";
import { HomeScreen } from "../src/ui/HomeScreen";
import type { HomeTab } from "../src/ui/HomeTabs";

const noop = () => {};
const home = (tab: HomeTab, freeplayActive = false) =>
  renderToString(
    createElement(HomeScreen, {
      tab, onTab: noop, player: { version: 1, rank: null }, onPlayer: noop, onStart: noop, freeplayActive, onFreeplay: noop, onReplay: noop, onOpen: noop,
      instantSoftDrop: false, onReviewOpener: noop, onHandling: noop, onDecision: noop,
      onDrill: noop, onVision: noop, onPuzzle: noop, onPuzzleSet: noop, onLesson: noop,
      onSettings: noop, onSpinVision: noop,
    }),
  );

describe("home screen", () => {
  it("leads with the first skill and freeplay, settings rightmost", () => {
    const html = home("skills").replace(/<!-- -->/g, "");
    expect(html).toContain("Start Flat stacking");
    expect(html).toContain("Play freeplay");
    expect(html).toContain("Settings</button></nav></header>");
    expect(html.indexOf("Play freeplay")).toBeLessThan(html.indexOf('role="tablist"'));
  });

  it("renders one selected tab and only its panel", () => {
    const html = home("library");
    for (const { label } of HOME_TABS) expect(html).toContain(`>${label}</button>`);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toContain('id="home-panel-library"');
    expect(html).toContain("Side track: openers");
    expect(html).not.toContain("Your data");
  });

  it("offers resume once freeplay has started", () => {
    expect(home("skills", true)).toContain("Resume freeplay");
  });
});
