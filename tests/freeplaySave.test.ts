import { expect, it } from "vitest";
import { emptyBoard } from "../src/core/board";
import { CoachLog, followGame } from "../src/core/coachLog";
import { Game } from "../src/core/game";
import { freeplaySession, markPeeked, markUndone, wasUndone } from "../src/ui/freeplaySave";

/** A game of 50 pieces on a board that never fills. */
function played(help: (game: Game) => void = () => {}) {
  const game = new Game(4);
  followGame(new CoachLog(), game, () => markUndone(game));
  for (let i = 0; i < 50; i++) {
    game.keyDown("hardDrop");
    game.keyUp("hardDrop");
    game.tick(500);
    game.state.board = emptyBoard();
  }
  help(game);
  return game;
}

it("counts a game without help", () => {
  const record = freeplaySession(played())!;
  expect(record.completed).toBe(true);
  expect(record).not.toHaveProperty("assisted");
});

it("leaves out a game with an undo or a look at the best move, until a restart", () => {
  for (const help of [(g: Game) => g.undo(), markPeeked])
    expect(freeplaySession(played(help))).toMatchObject({ completed: false, assisted: true });
  const game = played((g) => g.undo());
  expect(wasUndone(game)).toBe(true);
  game.restart(9);
  expect(wasUndone(game)).toBe(false);
});

it("does not count an undo with nothing to take back", () => {
  const game = new Game(4);
  followGame(new CoachLog(), game, () => markUndone(game));
  game.undo();
  expect(wasUndone(game)).toBe(false);
});
