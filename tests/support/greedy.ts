// Test-only player: each piece goes where the board stays flattest.
import { lock } from "../../src/core/board";
import type { DrillSession } from "../../src/core/drillSession";
import { toFast } from "../../src/core/fastBoard";
import { boardFeatures } from "../../src/core/features";
import { findPlacements } from "../../src/core/spins";

export function playGreedy(s: DrillSession, pieces = Infinity) {
  for (let n = 0; n < pieces && s.status === "playing"; n++) {
    const { board, active } = s.game.state;
    let best = Infinity;
    let pose = active!;
    for (const { piece, plain } of findPlacements(board, active!.type)) {
      if (!plain) continue;
      const after = lock(board, piece).board;
      // Holes, height and bumpiness, in that order of weight.
      const f = boardFeatures(toFast(after), 0, null, -1);
      const cost = f[0] * 50 + f[2] * 3 + f[4] + piece.y;
      if (cost < best) [best, pose] = [cost, piece];
    }
    s.tick(500);
    if (!s.game.placeAt(pose, false, null)) throw new Error("Placement refused");
    s.tick(0);
  }
}
