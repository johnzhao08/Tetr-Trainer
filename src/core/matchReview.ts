// A player's games from a replay file, ready for the coach, and what the
// verdicts of all rounds add up to. This loads the replay engine, so screens
// import it only once a file is open.
import { CoachLog } from "./coachLog";
import type { CoachEntry } from "./coachLog";
import { summarize } from "./coachSummary";
import type { Totals } from "./coachSummary";
import { EARLY_PIECES, foeOf, SOON_OVER } from "./foes";
import type { Early, Foe } from "./foes";
import type { ReplayFile, ReplayGame, ReplayPlayer } from "./replayFile";
import { playGame } from "./replayTurns";
import type { PlayedGame } from "./replayTurns";
import { addPlay, playTotals } from "./situations";
import type { PlayTotals } from "./situations";
import type { Fact } from "./verdict";

export type RoundReview = {
  /** From 1. */
  round: number;
  /** Null when nobody could win, as in a solo run, or when the file does not say. */
  won: boolean | null;
} & (
  /** `facing`: for each piece, the lines on their way when it came. */
  | ({ pps: number; apm: number; log: CoachLog; play: PlayTotals; facing: readonly number[] } & Pick<PlayedGame, "after">)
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
  return {
    ...about,
    ...{ pps: played.turns.length / minutes / 60, apm: attack / minutes, log },
    ...{ play: playTotals(played.turns), facing: played.turns.map((turn) => turn.facing), after: played.after },
  };
}

/** Plays the opponent's rounds again to see how each started; null when there is nothing to see. */
function earlyOf(rounds: readonly RoundReview[], file: ReplayFile, player: ReplayPlayer): Early | null {
  const early: Early = { attack: 0, rounds: 0, won: 0, lost: 0, unsure: 0 };
  const { games } = file.players.find((p) => p !== player)!;
  for (const mine of rounds) {
    const game = games.find((g) => g.round + 1 === mine.round);
    const played = game && playGame(game, file);
    const theirs = played && "turns" in played ? played.turns : null;
    // A round that was over sooner says nothing of how they start.
    if (theirs && theirs.length >= EARLY_PIECES / 2) {
      early.rounds++;
      early.attack += theirs.slice(0, EARLY_PIECES).reduce((sum, { placement }) => sum + placement.attack, 0);
    }
    if (mine.won === null) continue;
    const pieces = [...("facing" in mine ? [mine.facing.length] : []), ...(theirs ? [theirs.length] : [])];
    if (pieces.some((n) => n <= SOON_OVER)) early[mine.won ? "won" : "lost"]++;
    else if (pieces.length < 2) early.unsure++;
  }
  return early.rounds ? early : null;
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
  readonly solo: boolean;
  /** Null when it was no match of two. */
  readonly foe: Foe | null;
  constructor(file: ReplayFile, player: ReplayPlayer) {
    this.solo = file.solo;
    this.rounds = player.games.map((game) => reviewRound(game, file));
    const foe = foeOf(file, player);
    const early = foe && earlyOf(this.rounds, file, player);
    this.foe = early ? { ...foe, early } : foe;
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

  /** How fast and how cleanly it was played, over all rounds that could be read; nothing for a solo run. */
  play = () => addPlay(this.solo ? [] : this.rounds.flatMap((r) => ("play" in r ? [r.play] : [])));

  /** A finished solo run of 40 lines: its time, and its share of pieces without an extra key. */
  sprint(): { ms: number; clean: number } | null {
    const [round] = this.rounds;
    if (!this.solo || !round || "error" in round) return null;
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
