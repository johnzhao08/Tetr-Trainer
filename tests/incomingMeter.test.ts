import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { frameChanged, frameView } from "../src/core/frameView";
import { Game } from "../src/core/game";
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
  game.tick(30);
  expect(heights(meter(game))).toEqual([15, 100, 25, 100]);
  expect(meter(game)).toContain("8 garbage lines incoming: 8 ready");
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
