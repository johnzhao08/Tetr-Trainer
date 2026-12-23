import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { frameChanged, frameView } from "../src/core/frameView";
import { drillController } from "../src/core/controller";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { Game } from "../src/core/game";
import { defaultSettings } from "../src/core/settings";
import { IncomingMeter } from "../src/ui/DrillHud";

const meter = (game: Game) =>
  renderToString(createElement(IncomingMeter, { state: game.state, now: game.elapsedMs }));
const heights = (html: string) => [...html.matchAll(/height:([\d.]+)%/g)].map((m) => Number(m[1]));

it("shows each packet and how close it is to landing", () => {
  const game = new Game(2);
  game.tick(250);
  game.receive(3, 0);
  game.receive(5, 400);
  const html = meter(game);
  // Size of the packet, then how full it is: a packet starts empty a second out.
  expect(heights(html)).toEqual([15, 100, 25, 60]);
  expect(html).toContain('title="8 garbage lines incoming: 3 ready, 5 in 0.4 s"');
  expect(html).toContain('aria-valuetext="8 garbage lines incoming: 3 ready, 5 in 0.4 s"');
  game.tick(370);
  expect(meter(game)).toContain("3 ready, 5 in 0.1 s");
  game.tick(28); // 2 ms left: never drawn full before it can land.
  expect(heights(meter(game))).toEqual([15, 100, 25, 99]);
  game.tick(2);
  expect(heights(meter(game))).toEqual([15, 100, 25, 100]);
  expect(meter(game)).toContain("8 garbage lines incoming: 8 ready");
});

it("fits more than 20 lines, so only a ready packet fills it", () => {
  const game = new Game(2);
  game.receive(25, 500);
  expect(heights(meter(game))).toEqual([100, 50]);
  game.receive(15, 500);
  expect(heights(meter(game))).toEqual([62.5, 50, 37.5, 50]);
});

it("says so when nothing is on its way", () => {
  const html = meter(new Game(2));
  expect(html).toContain('title="No garbage incoming"');
  expect(heights(html)).toEqual([]);
});

it("redraws while a packet is getting ready, and not after", () => {
  const game = new Game(2);
  game.receive(4, 300);
  const start = frameView(game);
  game.tick(60);
  expect(frameChanged(start, frameView(game))).toBe(true);
  game.tick(300);
  const ready = frameView(game);
  game.tick(200);
  expect(frameChanged(ready, frameView(game))).toBe(false);
});

it("redraws the moment a packet can land, whatever else is on its way", () => {
  const game = new Game(2);
  game.receive(7, 333);
  game.receive(3, 900);
  game.tick(332);
  const before = frameView(game);
  game.tick(2);
  expect(frameChanged(before, frameView(game))).toBe(true);
});

it("goes by the game clock after an undo, not by the drill's time", () => {
  const drill = findDrill("match-survive")!.drill;
  const session = new DrillSession(drill, 33, defaultSettings());
  const run = drillController(session);
  run.tick(3000);
  run.keyDown("hardDrop");
  run.undo(); // Three seconds that do not count toward the drill.
  const { game } = session;
  expect(run.elapsedMs).toBeLessThan(game.elapsedMs - 1000);
  game.state.incoming = [{ lines: 4, readyAt: game.elapsedMs + 10 }];
  const before = frameView(run);
  run.tick(12);
  expect(frameChanged(before, frameView(run))).toBe(true);
});
