// A player's games from a replay file, ready for the coach, and what the
// verdicts of all rounds add up to. This loads the replay engine, so screens
// import it only once a file is open.
import { CoachLog } from "./coachLog";
import type { CoachEntry } from "./coachLog";
import { summarize } from "./coachSummary";
import { estimateRank } from "./curriculum";
import type { Rank } from "./curriculum";
import type { Totals } from "./coachSummary";
import type { ReplayFile, ReplayGame, ReplayPlayer } from "./replayFile";
import { playGame } from "./replayTurns";
import { addPlay, playTotals } from "./situations";
import type { PlayTotals } from "./situations";
import type { Fact } from "./verdict";

export type RoundReview = {
  /** From 1. */
  round: number;
  /** Null when nobody could win, as in a solo run. */
  won: boolean | null;
} & (
  | { pps: number; apm: number; log: CoachLog; play: PlayTotals }
  /** Why the coach leaves it out. */
  | { error: string }
);

export type JudgeTicket = { log: CoachLog; entry: CoachEntry };

const FRAMES_PER_MINUTE = 3600;

function reviewRound(game: ReplayGame, file: ReplayFile): RoundReview {
  const about = { round: game.round + 1, won: game.won };
  const played = playGame(game, file);
  if ("error" in played) return { ...about, error: played.error };
  const log = new CoachLog();
  for (const { view, placement } of played.turns) log.add(view, placement, placement.atMs);
  const minutes = Math.max(1, game.events.at(-1)!.frame) / FRAMES_PER_MINUTE;
  const attack = played.turns.reduce((sum, { placement }) => sum + placement.attack, 0);
  return { ...about, pps: played.turns.length / minutes / 60, apm: attack / minutes, log, play: playTotals(played.turns) };
}

/** Several rounds as one; a round counts by how many of its pieces were judged. */
export function addUp(summaries: readonly Totals[]): Totals {
  const judged = summaries.reduce((sum, s) => sum + s.judged, 0);
  const good = summaries.reduce((sum, s) => sum + s.asGood * s.judged, 0);
  const counts = new Map<Fact["kind"], number>();
  for (const { kind, count } of summaries.flatMap((s) => s.leaks))
    counts.set(kind, (counts.get(kind) ?? 0) + count);
  return {
    judged,
    asGood: judged ? good / judged : 0,
    leaks: [...counts]
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count),
    attackMissed: summaries.reduce((sum, s) => sum + s.attackMissed, 0),
  };
}

export class MatchReview {
  readonly rounds: readonly RoundReview[];
  constructor(file: ReplayFile, player: ReplayPlayer) {
    this.rounds = player.games.map((game) => reviewRound(game, file));
  }
  private logs = (rounds = this.rounds) => rounds.flatMap((r) => ("log" in r ? [r.log] : []));

  /** Place of the first round the coach can judge, or 0 when there is none. */
  firstJudged = () => Math.max(0, this.rounds.findIndex((r) => "log" in r));

  /** The next piece nobody is `busy` with, from the picked round first. */
  next(picked: number, busy: ReadonlySet<CoachEntry>): JudgeTicket | null {
    for (const log of this.logs([this.rounds[picked], ...this.rounds])) {
      const entry = log.entries.find((e) => e.verdict === undefined && !busy.has(e));
      if (entry) return { log, entry };
    }
    return null;
  }

  progress() {
    const entries = this.logs().flatMap((log) => log.entries);
    return { done: entries.filter((e) => e.verdict !== undefined).length, total: entries.length };
  }

  /** How fast and how cleanly it was played, over all rounds that could be read. */
  play = () => addPlay(this.rounds.flatMap((r) => ("play" in r ? [r.play] : [])));

  /** The rank whose average speed and attack are closest to this match. */
  rank(): Rank {
    let [pieces, minutes, attack] = [0, 0, 0];
    for (const round of this.rounds) {
      if ("error" in round || !round.pps) continue;
      const took = round.log.entries.length / round.pps / 60;
      pieces += round.log.entries.length;
      minutes += took;
      attack += round.apm * took;
    }
    return estimateRank({ pps: pieces / minutes / 60, app: attack / pieces });
  }

  /** A finished solo run of 40 lines: its time, and its share of pieces without an extra key. */
  sprint(): { ms: number; clean: number } | null {
    const [round] = this.rounds;
    if (!round || "error" in round || round.won !== null) return null;
    const { entries } = round.log;
    const last = entries.at(-1);
    if (!last || entries[0].view.ends?.lines !== 40) return null;
    // It can also end by topping out.
    if (last.view.ends!.lines! > last.placement.cleared) return null;
    const clean = entries.filter(({ placement: p }) => p.keys <= p.optimalKeys).length;
    return { ms: last.placement.atMs, clean: clean / entries.length };
  }

  total = () =>
    addUp(this.logs().map((log) => summarize(log.entries.map((e) => e.verdict ?? null))));
}
