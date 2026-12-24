// A moment from the coach's summary, saved as a puzzle that asks for the
// coach's own answer.
import type { CoachEntry, CoachLog } from "./coachLog";
import { inline, summarize } from "./coachSummary";
import { aClear, advice, FACT_LABELS, ordinal, tipFor } from "./coachText";
import { addPuzzles, AUTO_ID, rowsOf } from "./harvest";
import type { MomentResult } from "./harvest";
import { garbageMultiplierAt, isReady } from "./incoming";
import type { PlayerView, RunEnd } from "./playerView";
import { validatePosition } from "./position";
import type { Position } from "./position";
import type { PuzzleDef } from "./puzzle";
import { DEFAULT_OPTIONS } from "./search";
import { piecesLeft } from "./verdict";
import type { Verdict } from "./verdict";

const SCORED: Partial<Record<NonNullable<RunEnd["scores"]>, string>> = {
  holes: "the gaps it adds",
  lasting: "the gaps that stay",
  chain: "its longest back-to-back chain",
  cancel: "the garbage it cancels",
  tsd: "its T-spin doubles",
};

/** What counts in the run, when that is not simply attack. */
function aim(ends: PlayerView["ends"] = {}) {
  const { scores, first, garbage, clean } = ends;
  if (first) return ` Only the attack of ${first === 1 ? "this piece" : `your next ${first} pieces`} counts.`;
  if (scores && SCORED[scores]) return ` This run is scored on ${SCORED[scores]}.`;
  if (garbage) return " Here you want the garbage gone in few pieces.";
  return clean ? " Here you want every gap open in few pieces." : "";
}

/** What counts and how the run ends, as far as that decides what the best move is. */
function ending({ view: { ends }, msPerPiece }: CoachEntry, { facts }: Verdict) {
  const { pieces = Infinity, lines, garbage } = ends ?? {};
  if (facts.some(({ kind }) => kind === "finish")) {
    if (lines !== undefined) return ` The run ends after ${lines} more ${lines === 1 ? "line" : "lines"}.`;
    return ` The run ends once ${garbage ? "the garbage is gone" : "no gap is left"}.`;
  }
  const left = piecesLeft({ ends, msPerPiece });
  const about = aim(ends);
  if (left > DEFAULT_OPTIONS.depth) return about;
  if (left < pieces) return `${about} At your speed, time runs out after ${left === 1 ? "it" : `${left} pieces`}.`;
  return about + (pieces === 1 ? " The run ends with it." : ` The run ends after ${pieces} pieces.`);
}

/** A nudge toward the coach's move, which the tip for the mistake may not fit. */
function hintFor({ facts: [fact], best: { moves } }: Verdict, canHold: boolean) {
  if (moves[0].lines) return `There is ${aClear(moves[0])} on the board right now.`;
  switch (fact.kind) {
    case "payoff":
      return `Get ready for ${aClear(moves[fact.at])} on your ${ordinal(fact.at + 1)} piece.`;
    case "wastedT":
      return fact.kept
        ? "Play another piece here and save the T for a spin."
        : `Get ready for ${aClear(moves[fact.at])} on your ${ordinal(fact.at + 1)} piece.`;
    case "brokeB2b":
      return "Leave the lines for now, so that the chain goes on.";
    default:
      return tipFor(fact.kind, canHold);
  }
}

/** Null when the coach had nothing to say about the placement. */
export function puzzleFromMoment(
  entry: CoachEntry,
  id: string,
  drillTitle: string,
): PuzzleDef | null {
  const { view, verdict } = entry;
  const said = verdict && advice(verdict);
  if (!said) return null;
  const { board, ...seen } = view;
  const { canHold, incoming, lockedAt, pieces, openerPhase, ramp } = view;
  const multiplier = garbageMultiplierAt(ramp, lockedAt);
  const position: Position = {
    rows: rowsOf(board),
    queue: [view.current, ...view.queue],
    hold: view.hold,
    b2b: view.b2b,
    combo: view.combo,
    ...(incoming.length && {
      incoming: incoming.map((entry) =>
        isReady(entry, lockedAt) ? entry.lines : { later: entry.lines }),
    }),
    ...(pieces < openerPhase && { opener: true as const }),
    ...(multiplier > 1 && { multiplier }),
  };
  if (validatePosition(position).length) return null;
  const [{ kind }] = verdict.facts;
  return {
    id,
    title: `Fix a mistake: ${inline(FACT_LABELS[kind])}`,
    themes: [...new Set(verdict.facts.map((fact) => FACT_LABELS[fact.kind]))],
    prompt: `Find the better move for this piece.${canHold ? " You may hold it." : ""}${ending(entry, verdict)}`,
    hint: hintFor(verdict, canHold),
    explanation: `In ${drillTitle}: ${said.did} Better: ${inline(said.instead)}. ${said.why}`,
    position,
    goal: {
      kind: "place",
      any: verdict.good.map(({ piece, spin }) => ({ piece, spin })),
      coach: { view: seen, msPerPiece: entry.msPerPiece, best: verdict.best.score, own: verdict.own },
    },
    pieceLimit: 1,
    guide: [verdict.best.moves[0].piece],
    source: "session",
    // The landings are for this side of the board only.
    noMirror: true,
    ...(!canHold && { allowHold: false }),
  };
}

/** "Practise this later" for a placement the coach has judged. */
export function saveCoachMoment(
  storage: Pick<Storage, "getItem" | "setItem">,
  entry: CoachEntry,
  id: string,
  drillTitle: string,
): MomentResult {
  const def = puzzleFromMoment(entry, id, drillTitle);
  if (!def) return "none";
  return addPuzzles(storage, [def]) ? "saved" : "failed";
}

/**
 * Saves the moments of a run's summary, as far as the coach has read it, and
 * tells which placements are saved now.
 */
export function saveMistakes(
  storage: Pick<Storage, "getItem" | "setItem">,
  { entries }: CoachLog,
  runId: string,
  drillTitle: string,
): number[] {
  const { moments } = summarize(entries.map((entry) => entry.verdict ?? null));
  const found = moments.flatMap(({ index }) => {
    const entry = entries.find(({ placement }) => placement.index === index)!;
    const def = puzzleFromMoment(entry, `${AUTO_ID}${runId}-${index}`, drillTitle);
    return def ? [{ index, def }] : [];
  });
  return found.length && addPuzzles(storage, found.map(({ def }) => def)) ? found.map(({ index }) => index) : [];
}
