import { describe, expect, it } from "vitest";
import { Bot, botLabel } from "../src/core/bot";
import type { BotConfig } from "../src/core/bot";
import { calibrateBot, calibrateDrill } from "../src/core/calibrate";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { constraintLines } from "../src/core/drillView";
import { defaultOptions } from "../src/core/incoming";
import { emptyProgress } from "../src/core/progress";
import { defaultSettings } from "../src/core/settings";

const digger = () => findDrill("versus-digger")!.drill;

/** A bot on scattered garbage that never stops: 3 lines for every 7 pieces. */
function underCheese(seed: number, style?: BotConfig["style"]) {
  const b = new Bot({ seed, pps: 1, rank: "X", style }, { ...defaultOptions(), garbageMessiness: 1 });
  let rows = 0;
  for (let i = 0; i < 42 && b.state.alive; i++) {
    if (i % 7 === 0) b.receive(3);
    b.advance(1000);
    rows += b.state.board.filter((row) => row.includes("X")).length;
  }
  return { rows, pieces: b.state.pieces };
}

describe("a bot that digs all the time", () => {
  it("lives with less garbage than the usual one", () => {
    const both = [1, 2].map((seed) => [underCheese(seed, "dig"), underCheese(seed)]);
    const rows = (i: 0 | 1) => both.reduce((n, pair) => n + pair[i].rows / pair[i].pieces, 0);
    expect(both.every(([dig]) => dig.pieces === 42)).toBe(true);
    // Measured in matches: garbage on its board for 60% of its pieces, not 90%.
    expect(rows(0)).toBeLessThan(rows(1) * 0.8);
  }, 60000);

  it("tells its plans apart, so that a worker digs too", () => {
    expect(new Bot({ seed: 1, pps: 1, rank: "S", style: "dig" }).planAsk()!.state.style).toBe("dig");
    expect("style" in new Bot({ seed: 1, pps: 1, rank: "S" }).planAsk()!.state).toBe(false);
  });

  it("says so in its label", () => {
    expect(botLabel({ rank: "S", pps: 1.44, style: "dig" })).toBe(
      "Bot: a downstacker at the level of S rank, 1.4 pieces per second.",
    );
    expect(botLabel({ rank: "S", pps: 1.44 })).toBe("Bot: plays like an S rank player at 1.4 pieces per second.");
  });
});

describe("the drill against it", () => {
  it("plays at the player's rank, a little slower, with a new hole for each attack", () => {
    const { bot, garbageMessiness } = calibrateDrill(digger(), emptyProgress()).options!;
    const usual = calibrateBot(emptyProgress());
    expect(bot).toEqual({ ...usual, style: "dig", pps: usual.pps * 0.9 });
    expect(garbageMessiness).toBe(1);
    expect(constraintLines(calibrateDrill(digger(), emptyProgress())).join(" ")).toContain("a downstacker at the level of B rank");
  });

  it("keeps the style from run to run", () => {
    const session = new DrillSession(calibrateDrill(digger(), emptyProgress()), 3, defaultSettings());
    expect(session.game.state.bot).toMatchObject({ style: "dig", rank: "B" });
    session.restart(4);
    expect(session.game.state.bot).toMatchObject({ style: "dig", rank: "B" });
  });

  it("is won by a knockout, and counts for no other goal", () => {
    const { drill, stage } = findDrill("versus-digger")!;
    expect(drill.primary).toBe("win");
    expect(drill.end.opponentKO).toBe(true);
    expect(stage.gates.some((g) => g.drillId === drill.id)).toBe(false);
  });
});
