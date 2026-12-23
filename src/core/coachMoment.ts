// A moment from the coach's summary, saved as a puzzle that asks for the
// coach's own answer.
import type { CoachEntry } from "./coachLog";
import { inline } from "./coachSummary";
import { advice, FACT_LABELS, FACT_TIPS } from "./coachText";
import { addPuzzles, rowsOf } from "./harvest";
import type { MomentResult } from "./harvest";
import { validatePosition } from "./position";
import type { Position } from "./position";
import type { PuzzleDef } from "./puzzle";
import { DEFAULT_OPTIONS } from "./search";
import type { Fact } from "./verdict";

/** How the run ends, when that decides what the best move is. */
function ending({ ends }: CoachEntry["view"], kind: Fact["kind"]) {
  const { pieces = Infinity, lines, garbage } = ends ?? {};
  if (kind === "finish") {
    if (lines !== undefined) return ` The run ends after ${lines} more ${lines === 1 ? "line" : "lines"}.`;
    return ` The run ends once ${garbage ? "the garbage is gone" : "no gap is left"}.`;
  }
  if (pieces > DEFAULT_OPTIONS.depth) return "";
  return pieces === 1 ? " The run ends with it." : ` The run ends after ${pieces} pieces.`;
}

/** Null when the coach had nothing to say about the placement. */
export function puzzleFromMoment(
  { view, verdict }: CoachEntry,
  id: string,
  drillTitle: string,
): PuzzleDef | null {
  const said = verdict && advice(verdict);
  if (!said) return null;
  const ready = view.incoming.filter((entry) => entry.readyAt <= view.lockedAt);
  const position: Position = {
    rows: rowsOf(view.board),
    queue: [view.current, ...view.queue],
    hold: view.hold,
    b2b: view.b2b,
    combo: view.combo,
    ...(ready.length && { incoming: ready.map((entry) => entry.lines) }),
  };
  if (validatePosition(position).length) return null;
  const [{ kind }] = verdict.facts;
  return {
    id,
    title: `Fix a mistake: ${inline(FACT_LABELS[kind])}`,
    themes: [...new Set(verdict.facts.map((fact) => FACT_LABELS[fact.kind]))],
    prompt: `Find the better move for this piece. You may hold it.${ending(view, kind)}`,
    hint: FACT_TIPS[kind],
    explanation: `In ${drillTitle}: ${said.did} Better: ${inline(said.instead)}. ${said.why}`,
    position,
    goal: { kind: "place", any: verdict.good.map(({ piece, spin }) => ({ piece, spin })) },
    pieceLimit: 1,
    guide: [verdict.best.moves[0].piece],
    source: "session",
    // The landings are for this side of the board only.
    noMirror: true,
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
