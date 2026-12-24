import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lock } from "../src/core/board";
import { Bot, botLabel, planMove } from "../src/core/bot";
import type { BotConfig } from "../src/core/bot";
import { calibrateBot, calibrateDrill } from "../src/core/calibrate";
import { findDrill } from "../src/core/drillLookup";
import { emptyProgress } from "../src/core/progress";
import { FoeSection } from "../src/ui/FoeSection";

const drill = () => findDrill("versus-tspinner")!.drill;

/** 56 pieces alone on a board: T-spin clears, quads, and the attack in the first 28. */
function alone(seed: number, style?: BotConfig["style"]) {
  const b = new Bot({ seed, pps: 1, rank: "S", style });
  const sum = { spins: 0, quads: 0, attack: 0 };
  while (b.state.alive && b.state.pieces < 56) {
    const plan = b.state.plan!;
    const move = planMove(plan)!;
    b.offer(plan.ticket, move);
    const { attack } = b.state;
    const { cleared } = lock(b.state.board, move.piece);
    b.advance(1000);
    if (cleared && move.spin && move.piece.type === "T") sum.spins++;
    else if (cleared === 4) sum.quads++;
    if (b.state.pieces <= 28) sum.attack += b.state.attack - attack;
  }
  return sum;
}

describe("a bot that lives off T-spins", () => {
  it("makes more of them than the usual one, and more attack in its first 28 pieces", () => {
    const both = [1, 2, 3, 4].map((seed) => [alone(seed, "tspin"), alone(seed)]);
    const total = (i: 0 | 1, what: keyof ReturnType<typeof alone>) => both.reduce((n, pair) => n + pair[i][what], 0);
    // Measured in games of S rank: 8 against 3 for every 100 pieces.
    expect(total(0, "spins")).toBeGreaterThan(total(1, "spins") * 1.5);
    expect(total(0, "spins")).toBeGreaterThan(total(0, "quads"));
    expect(total(0, "attack")).toBeGreaterThan(total(1, "attack"));
  }, 60000);

  it("says so in its label", () => {
    expect(botLabel({ rank: "A", pps: 1.44, style: "tspin" })).toBe(
      "Bot: a T-spin player at the level of A rank, 1.4 pieces per second.",
    );
  });
});

describe("the drill against it", () => {
  it("plays at the player's rank and pace, is won by a knockout and gates nothing", () => {
    expect(calibrateDrill(drill(), emptyProgress()).options!.bot).toEqual({ ...calibrateBot(emptyProgress()), style: "tspin" });
    expect(drill().end.opponentKO).toBe(true);
    expect(drill().primary).toBe("win");
    expect(findDrill("versus-tspinner")!.stage.gates.some((g) => g.drillId === drill().id)).toBe(false);
  });

  it("is offered with the opener drill after losing to somebody who strikes early", () => {
    const foe = (won: number, lost: number) => ({ attack: 100, dug: 5, won, lost, early: { rounds: 6, attack: 110, won, lost, unsure: 0 } });
    const out = (won: number, lost: number) => renderToString(createElement(FoeSection, { foe: foe(won, lost), rank: "S", onStart: () => {} })).replace(/<!-- -->/g, "");
    expect(out(1, 5)).toContain("Start Survive the opener");
    expect(out(1, 5)).toContain("Start Against a T-spin player");
    expect(out(5, 1)).not.toContain("<button");
  });
});
