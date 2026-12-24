import { readFileSync } from "node:fs";
import { MatchReview } from "../../src/core/matchReview";
import { readReplay } from "../../src/core/replayFile";
import type { ReplayFile } from "../../src/core/replayFile";

export const replayText = (name: string) =>
  readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8");
export const MATCH = readReplay(replayText("league-round.ttrm.json")) as ReplayFile;
export const SOLO = readReplay(replayText("forty-lines.ttr.json")) as ReplayFile;

/** Three rounds of one player, of which the coach cannot judge the second. */
export function threeRounds() {
  const [player] = MATCH.players;
  const [game] = player.games;
  const other = { ...game, round: 1, won: false, options: { ...game.options, kickset: "NONE" } };
  return new MatchReview(MATCH, { ...player, games: [game, other, { ...game, round: 2 }] });
}
