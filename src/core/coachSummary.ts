// What a whole run's verdicts add up to, in numbers and plain sentences.
import { lock } from "./board";
import type { Board, Piece } from "./board";
import { clearText, FACT_LABELS, placeText } from "./coachText";
import type { Rank } from "./curriculum";
import type { DrillDef } from "./drill";
import { scoredOn } from "./drillSession";
import { toFast } from "./fastBoard";
import type { PlayerView } from "./playerView";
import { COACH_NUMBERS, nextRank } from "./rankGoals";
import { pushedIn } from "./search";
import type { Line } from "./search";
import { AS_GOOD, spot } from "./verdict";
import type { Fact, Verdict } from "./verdict";

/** Mistakes this close together are one mistake. */
const NEAR = 3;
const MOMENTS = 5;
/** Fewer judged pieces than this say little about a player. */
const ENOUGH = 40;

export type Summary = {
  judged: number;
  /** Share of judged placements that were as good as the best. */
  asGood: number;
  leaks: { kind: Fact["kind"]; count: number }[];
  attackMissed: number;
  /** The worst placements worth showing, in piece order. */
  moments: Verdict[];
};

/** A summary without the placements, so that several can be added up. */
export type Totals = Omit<Summary, "moments">;

/** The rules of these drills forbid some of what the coach would advise. */
export const coachable = (def: DrillDef) => !def.noHold && scoredOn(def) !== "rules";

const toppedOut = (v: Verdict) => Number(v.facts[0].kind === "topOut");

/** `verdicts` are in piece order; null means the piece could not be judged. */
export function summarize(verdicts: readonly (Verdict | null)[]): Summary {
  const judged = verdicts.filter((v) => v !== null);
  const counts = new Map<Fact["kind"], { count: number; last: number; loss: number }>();
  let attackMissed = 0;
  let counted = 0; // Attack over the pieces before this one is added up already.
  const isChance = (f: Fact) => f.kind === "payoff" || f.kind === "moreAttack";
  // What my plan makes up for later is not lost.
  const flagged = judged.filter(({ facts: [f], missed }) => f && (!isChance(f) || missed > 0));
  for (const { index, facts: [fact], best, loss, missed } of flagged) {
    if (isChance(fact) && index >= counted) {
      attackMissed += Math.min(fact.attack - fact.mine, missed);
      counted = index + (fact.kind === "payoff" ? fact.at + 2 : best.moves.length);
    }
    const seen = counts.get(fact.kind);
    if (seen && index - seen.last <= NEAR) continue;
    const before = seen ?? { count: 0, loss: 0 };
    counts.set(fact.kind, { count: before.count + 1, last: index, loss: before.loss + loss });
  }
  const moments: Verdict[] = [];
  const worst = flagged.sort((a, b) => toppedOut(b) - toppedOut(a) || b.loss - a.loss);
  for (const v of worst) {
    if (moments.length === MOMENTS) break;
    if (moments.every((m) => Math.abs(m.index - v.index) > NEAR)) moments.push(v);
  }
  const good = judged.filter((v) => v.loss <= AS_GOOD).length;
  return {
    judged: judged.length,
    asGood: judged.length ? good / judged.length : 0,
    leaks: [...counts]
      .sort(([, a], [, b]) => b.count - a.count || b.loss - a.loss)
      .map(([kind, { count }]) => ({ kind, count })),
    attackMissed,
    moments: moments.sort((a, b) => a.index - b.index),
  };
}

export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
/** Lower case inside a sentence, but not the name of a piece. */
export const inline = (label: string) =>
  /^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;

/** The top of the summary; `pieces` is how many the run placed. */
export function headline(summary: Totals, pieces: number): string[] {
  const { judged, asGood, leaks, attackMissed } = summary;
  if (!pieces) return ["No pieces to review."];
  if (!judged)
    return [
      pieces === 1
        ? "The 1 piece could not be checked."
        : `None of the ${pieces} pieces could be checked.`,
    ];
  const of = judged < pieces ? `the ${plural(judged, "piece")} checked` : plural(judged, "piece");
  const [leak] = leaks;
  return [
    `You played the best move, or one just as good, on ${Math.round(asGood * judged)} of ${of}.`,
    leak
      ? `Your biggest leak: ${inline(FACT_LABELS[leak.kind])}, ${plural(leak.count, "time")}.`
      : asGood < 1 ? "What made the others worse is not clear." : "No clear mistakes in this run.",
    ...(attackMissed > 0
      ? [`The missed chances add up to about ${plural(attackMissed, "line")} of attack.`]
      : []),
  ];
}

export type Beside = {
  asGood: string | null;
  leaks: Partial<Record<Fact["kind"], string>>;
};

/** The run next to what players of the next rank do in real matches. */
export function besideRank(summary: Summary, rank: Rank): Beside {
  const { judged, asGood, leaks } = summary;
  if (judged < ENOUGH) return { asGood: null, leaks: {} };
  const next = COACH_NUMBERS.find((r) => r.rank === nextRank(rank))!;
  const per100 = (n: number) => Math.round(n * 100);
  const beside: Beside = {
    asGood: `In real matches, ${next.rank} rank players do that on about ${per100(next.asGood)} of 100 pieces. You: ${per100(asGood)} of 100.`,
    leaks: {},
  };
  for (const { kind, count } of leaks)
    if (kind === "buriedHole")
      beside.leaks[kind] =
        `${next.rank} rank players: about ${Math.round(next[kind])} per 100 pieces. You: ${per100(count / judged)}.`;
  return beside;
}

export type LineStep = { board: Board; piece: Piece; text: string };

const RISES = " New garbage comes in now, with holes nobody knows yet, so the line stops here.";

/**
 * The line one move at a time, each with the board it is played on. It ends with
 * the move that let garbage rise, or that made a dig drill push new rows in.
 */
export function lineBoards(view: PlayerView, line: Line): LineStep[] {
  const steps: LineStep[] = [];
  let board = view.board;
  for (const [i, move] of line.moves.entries()) {
    const place = `${placeText(move, spot(toFast(board), move))}.`;
    const after = lock(board, move.piece).board;
    const rises = move.tanked || pushedIn(view.cheese, toFast(after));
    const why = rises && i + 1 < line.moves.length ? RISES : "";
    const text = `${place}${move.lines ? ` ${clearText(move)}` : ""}${why}`;
    steps.push({ board, piece: move.piece, text });
    if (rises) break;
    board = after;
  }
  return steps;
}
