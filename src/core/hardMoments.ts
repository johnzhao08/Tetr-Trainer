// Stretches of your own matches that went wrong, to play again from the same
// board with the same pieces and the same garbage on its way.
import type { Tetromino } from "./board";
import type { CoachEntry } from "./coachLog";
import { replayId } from "./coachHistory";
import type { DrillDef } from "./drill";
import { rowsOf } from "./harvest";
import { pendingLines } from "./incoming";
import type { StartPosition } from "./incoming";
import type { RoundReview } from "./matchReview";
import type { ReplayFile } from "./replayFile";
import { AS_GOOD } from "./verdict";

export type HardMoment = StartPosition & {
  /** `${replayId}/${round}/${piece}`. */
  id: string;
  /** When the match was played, in ms. */
  at: number;
  /** From 1. */
  round: number;
  /** What you did from there: `lost` when it ended the round. */
  then: { pieces: number; attack: number; dug: number; lost: boolean };
  beaten?: true;
};

/** Pieces a stretch is long: two bags. */
export const SPAN = 14;
/**
 * What a stretch must cost against the coach's moves. In real matches of B to U
 * rank about a quarter of them cost 14 or more.
 */
const HARD = 15;
/** One piece counts for so much at most, or a lost position would drown out the rest. */
const MOST = 10;
const PER_MATCH = 5;
/** With fewer pieces left there is nothing to do differently. */
const LEAST = 3;

type Round = Extract<RoundReview, { log: unknown }>;

const costOf = ({ verdict }: CoachEntry) => Math.min(MOST, verdict?.loss ?? 0);
const isMistake = ({ verdict }: CoachEntry) => !!verdict?.facts.length && verdict.loss > AS_GOOD;

/** Pieces that can be seen during a stretch: its own, the 5 previews, one more for an empty hold. */
const SEEN = SPAN + 6;

/** The pieces from place `from` on as they were dealt, whatever was held, with those `after` the round. */
function dealtFrom({ log: { entries }, after }: Round, from: number): string {
  const dealt: Tetromino[] = [];
  let at = 0;
  for (const { view, placement } of entries.slice(from, from + SEEN)) {
    [view.current, ...view.queue].forEach((type, i) => (dealt[at + i] = type));
    // The first hold of a round takes one piece more.
    at += placement.held && view.hold === null ? 2 : 1;
  }
  if (from + SEEN >= entries.length) after.forEach((type, i) => (dealt[at + i] = type));
  return dealt.slice(0, SEEN).join("");
}

function momentAt(played: Round, from: number, matchId: string, at: number): HardMoment {
  const { log: { entries }, round, won, facing } = played;
  const span = entries.slice(from, from + SPAN);
  const [{ view }] = span;
  const cameAt = entries[from - 1].placement.atMs;
  const sum = (of: (entry: CoachEntry) => number) => span.reduce((n, entry) => n + of(entry), 0);
  const later = span
    .map(({ view: { incoming } }, i): [number, number] => [pendingLines(incoming) - facing[from + i], i])
    .filter(([lines, pieces]) => pieces > 0 && lines > 0);
  return {
    id: `${matchId}/${round}/${from}`,
    at,
    round,
    rows: rowsOf(view.board).join("/") || ".".repeat(10),
    queue: dealtFrom(played, from),
    hold: view.hold,
    b2b: view.b2b,
    combo: view.combo,
    incoming: view.incoming.map(({ lines, readyAt }) => [lines, Math.max(0, Math.round(readyAt - cameAt))]),
    later,
    then: {
      pieces: span.length,
      attack: sum((e) => e.placement.attack),
      dug: sum((e) => e.placement.garbageCleared),
      lost: won === false && from + SPAN >= entries.length,
    },
  };
}

/**
 * The stretches of a match that cost the most, each from its first mistake on,
 * once the coach has read them. The opener is left out, since it follows a plan
 * and not the board, and so is what came just before a round ended that was not
 * lost. A solo run has none.
 */
export function findMoments(rounds: readonly RoundReview[], file: ReplayFile, now: number): HardMoment[] {
  const found = (file.solo ? [] : rounds).flatMap((round) => {
    if ("error" in round) return [];
    const { entries } = round.log;
    return entries.flatMap((entry, from) => {
      const left = entries.length - from;
      if (from < Math.max(1, entry.view.openerPhase) || !isMistake(entry)) return [];
      if (left < (round.won === false ? LEAST : SPAN)) return [];
      const cost = entries.slice(from, from + SPAN).reduce((n, e) => n + costOf(e), 0);
      return cost >= HARD ? [{ round, from, cost }] : [];
    });
  });
  const picked: typeof found = [];
  for (const one of found.sort((a, b) => b.cost - a.cost))
    if (picked.length < PER_MATCH && picked.every((p) => p.round !== one.round || Math.abs(p.from - one.from) >= SPAN))
      picked.push(one);
  const played = Date.parse(file.playedAt);
  return picked.map(({ round, from }) => momentAt(round, from, replayId(file), played < now ? played : now));
}

/** Better than you did then: alive where you lost, or more lines sent and dug. */
export const beats = ({ then }: HardMoment, now: { survived: boolean; attack: number; dug: number }) =>
  now.survived && (then.lost || now.attack + now.dug > then.attack + then.dug);

/** One that is still to beat, or any once all are beaten. */
export function pickMoment(moments: readonly HardMoment[], seed: number): HardMoment | undefined {
  const open = moments.filter((m) => !m.beaten);
  const from = open.length ? open : moments;
  return from[(seed >>> 0) % from.length];
}

/** The drill; the screen adds the `moments` saved from your replays. */
export const HARD_MOMENTS: DrillDef = {
  id: "own-moments",
  title: "Your hard moments",
  summary: "Play the worst stretches of your own matches again.",
  why: "These are the stretches of your matches that cost you most against the coach's moves. You get the same board, the same pieces and as much garbage at the same piece, so what goes better is down to your choices. Only the holes in new garbage can be elsewhere.",
  how: [
    "Look at the whole board and the queue before the first piece. There is no time limit.",
    "Say what the danger is: garbage on its way, a buried hole, or no place for the next piece.",
    "Read the coach's summary afterwards, then play the same board again.",
  ],
  options: { garbageMessiness: 1 },
  end: { pieces: SPAN },
  primary: "attack",
  metrics: ["attack", "digPerPiece", "app", "lastingHoles", "cancelled"],
};
