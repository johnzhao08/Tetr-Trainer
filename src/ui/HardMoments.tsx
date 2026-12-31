import { useState } from "react";
import type { ReactNode } from "react";
import { plural } from "../core/coachSummary";
import type { DrillSession } from "../core/drillSession";
import { boardRows } from "../core/drillView";
import { HARD_MOMENTS } from "../core/hardMoments";
import type { HardMoment } from "../core/hardMoments";
import { boardFromRows } from "../core/position";
import type { GoalRow } from "../core/runGoals";
import type { Start } from "../core/skills";
import { Icon } from "./Icon";
import { MiniBoard } from "./MiniBoard";
import { readMoments } from "./progressStorage";

type Played = { pieces: number; attack: number; dug: number };
const playedText = ({ pieces, attack, dug }: Played) =>
  `${plural(attack, "line")} of attack and ${plural(dug, "garbage line")} dug in ${plural(pieces, "piece")}`;
const thenText = ({ then }: HardMoment) => `${playedText(then)}${then.lost ? ", and you lost the round" : ""}.`;

export const NO_MOMENTS =
  "None yet. Open a match with Review a replay, at the top of the Progress tab, and stay there until the coach has read it.";

/** "3 of 9 still to beat." */
export function LeftToBeat({ moments }: { moments: readonly HardMoment[] }) {
  const open = moments.filter((m) => !m.beaten).length;
  return <>{open ? `${open} of ${moments.length} still to beat.` : "All beaten."}</>;
}

/** Which board of which match is on screen. */
export const momentSource = ({ round, at }: HardMoment) =>
  `From round ${round} of your match on ${new Date(at).toLocaleDateString(undefined, { dateStyle: "long" })}.`;

const Play = ({ onStart }: { onStart: (start: Start) => void }) => (
  <button className="button primary" onClick={() => onStart({ kind: "drill", id: HARD_MOMENTS.id })}>
    Play your hard moments
    <Icon name="arrow" />
  </button>
);

const Section = ({ about, children }: { about: string; children: ReactNode }) => (
  <section className="level-section key-moments" aria-labelledby="moments-title">
    <div className="level-heading">
      <h2 id="moments-title">Your hard moments</h2>
      <p>{about}</p>
    </div>
    {children}
  </section>
);

/** What one replay gave, below its review. */
export function FoundMoments({ moments, onStart }: { moments: readonly HardMoment[]; onStart: (start: Start) => void }) {
  return (
    <Section
      about={moments.length
        ? "These stretches cost you most. Play them again with the same pieces and as much garbage on its way."
        : "The coach found no stretch that cost you much in this match."}
    >
      <ul>
        {moments.map((moment) => (
          <li key={moment.id} className="moment">
            <MiniBoard rows={boardRows(boardFromRows(moment.rows.split("/")))} />
            <div>
              {/* An id ends in the pieces placed before it. */}
              <strong>Round {moment.round}, from piece {Number(moment.id.split("/").at(-1)) + 1}</strong>
              <p>{thenText(moment)}</p>
            </div>
          </li>
        ))}
      </ul>
      {moments.length > 0 && <Play onStart={onStart} />}
    </Section>
  );
}

/** Those of all your matches, on the Progress tab. */
export function YourMoments({ moments, onStart }: { moments: readonly HardMoment[]; onStart: (start: Start) => void }) {
  return (
    <Section about="The stretches of your matches that cost you most, to play again until you do better.">
      {moments.length ? (
        <>
          <p><LeftToBeat moments={moments} /></p>
          <Play onStart={onStart} />
        </>
      ) : (
        <p className="step-note">{NO_MOMENTS}</p>
      )}
    </Section>
  );
}

/** What the run had to beat, as rows for the results. */
export function momentGoals({ then }: HardMoment, { game: { state } }: DrillSession, beaten: boolean): GoalRow[] {
  if (then.lost)
    return [{ label: "Pieces without topping out", run: String(state.pieces), goal: `all ${HARD_MOMENTS.end.pieces}`, met: beaten }];
  const { attack, garbageCleared } = state.stats;
  return [{ label: "Attack and garbage dug", run: String(attack + garbageCleared), goal: `more than ${then.attack + then.dug}`, met: beaten }];
}

/** How many are left to beat. */
export function StillToBeat() {
  // Read once, after the run was saved.
  const [all] = useState(readMoments);
  return all.length > 0 && <p><LeftToBeat moments={all} /></p>;
}

/** The run next to what you did in the match. */
export function ThenAndNow({ moment, session }: { moment: HardMoment; session: DrillSession }) {
  const { state } = session.game;
  const now = playedText({ pieces: state.pieces, attack: state.stats.attack, dug: state.stats.garbageCleared });
  return (
    <>
      <p>Then: {thenText(moment)}</p>
      <p>Now: {now}{state.status === "over" && ", and you topped out"}.</p>
    </>
  );
}
