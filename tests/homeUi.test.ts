import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MODULES } from "../src/core/catalog";
import { emptyProgress, PROGRESS_KEY, recordSession } from "../src/core/progress";
import type { Progress } from "../src/core/progress";
import { PUZZLES } from "../src/core/puzzles";
import { defaultSettings } from "../src/core/settings";
import { DataSection } from "../src/ui/DataSection";
import { HomeScreen } from "../src/ui/HomeScreen";
import { HOME_TABS } from "../src/ui/HomeTabs";
import type { HomeTab } from "../src/ui/HomeTabs";
import { SettingsDialog } from "../src/ui/SettingsDialog";
import { closed, visible, wordCount } from "./support/visible";

const noop = () => {};
function home(tab: HomeTab, { freeplayActive = false, progress }: { freeplayActive?: boolean; progress?: Progress } = {}) {
  const saved = progress && JSON.stringify(progress);
  vi.stubGlobal("localStorage", { getItem: (k: string) => (k === PROGRESS_KEY && saved) || null, setItem: noop, removeItem: noop });
  return renderToString(
    createElement(HomeScreen, {
      tab, onTab: noop, player: { version: 1, rank: null }, onPlayer: noop, onStart: noop, freeplayActive, onFreeplay: noop, onReplay: noop, onOpen: noop,
      instantSoftDrop: false, onReviewOpener: noop, onHandling: noop, onDecision: noop,
      onDrill: noop, onVision: noop, onPuzzle: noop, onPuzzleSet: noop, onLesson: noop,
      onSettings: noop, onSpinVision: noop,
    }),
  ).replace(/<!-- -->/g, "");
}
const primaries = (html: string) => html.match(/button primary/g) ?? [];
afterEach(() => vi.unstubAllGlobals());

describe("home screen", () => {
  it("has four tabs, settings rightmost", () => {
    expect(HOME_TABS.map((t) => t.label)).toEqual(["Train", "Puzzles", "Learn", "Progress"]);
    for (const { id } of HOME_TABS) expect(home(id)).toContain("Settings</button></nav></header>");
  });

  it("renders one selected tab and only its panel", () => {
    const html = home("learn");
    for (const { label } of HOME_TABS) expect(html).toContain(`>${label}</button>`);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toContain('id="home-panel-learn"');
    // The rank and what is next belong to training.
    expect(html).not.toMatch(/Your rank|Play freeplay|Next up/);
  });

  it("offers resume once freeplay has started", () => {
    expect(home("train", { freeplayActive: true })).toContain("Resume freeplay");
  });
});

describe("the Train tab", () => {
  it("has one thing to do next, with the only main button", () => {
    const html = home("train");
    expect(html).toMatch(/Next up.*Flat stacking/s);
    expect(html).toContain('aria-label="Start Flat stacking"');
    expect(primaries(html)).toHaveLength(1);
    // It was 245 words before.
    expect(wordCount(html)).toBeLessThan(140);
  });

  it("lists every other skill once, and says how the locked ones open", () => {
    const text = visible(home("train"));
    for (const title of ["Flat stacking", "Spin vision", "40 lines", "Full match", "Dig and send back", "Fix a bad stack", "Send a spike", "Survive a spike"])
      expect(text.split(title), title).toHaveLength(2);
    expect(text.match(/Locked/g)).toHaveLength(4);
    expect(text).toContain("Each level 1 you pass opens one more skill.");
  });

  it("says once how many runs an average still needs", () => {
    const one = recordSession(emptyProgress(), {
      id: "a", drillId: "flat-stack", endedAt: 1, durationMs: 1, completed: true, metrics: { lastingHoles: 1, wastedT: 0.3 },
    });
    expect(visible(home("train", { progress: one })).match(/1 of 3 runs played/g)).toHaveLength(1);
  });
});

describe("the Puzzles tab", () => {
  it("shows the boards without a heading for each theme", () => {
    const html = home("puzzles");
    for (const { title } of PUZZLES) expect(html).toContain(title);
    expect(html).not.toContain("<h3");
    expect(primaries(html)).toHaveLength(1);
  });
});

describe("the Learn tab", () => {
  it("shows every page as a card, and keeps lists behind a click", () => {
    const html = home("learn");
    for (const { title } of MODULES) expect(html).toContain(title.replace(/&/g, "&amp;"));
    expect(closed(html)).toEqual(["More drills", "What the numbers mean"]);
    expect(html).toContain("Hard Drop wiki");
  });
});

describe("your data", () => {
  it("is in the settings opened from home", () => {
    const dialog = (children?: ReturnType<typeof createElement>) =>
      renderToString(createElement(SettingsDialog, { settings: defaultSettings(), seed: 0, onApply: noop, onClose: noop, children }));
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: noop, removeItem: noop });
    const html = dialog(createElement(DataSection, { onChange: noop }));
    for (const text of ["Your data", "Download a backup", "Load a backup", "Delete everything"]) expect(html).toContain(text);
    // They stand in the form of the settings, which none of them may send.
    const section = html.slice(html.indexOf("Your data"), html.indexOf("Apply settings"));
    for (const [button] of section.matchAll(/<button[^>]*>/g)) if (!button.includes("primary-button")) expect(button).toContain('type="button"');
    expect(dialog()).not.toContain("Your data");
  });
});
