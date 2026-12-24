import { againstDiggers } from "../core/coachHistory";
import type { CoachHistory } from "../core/coachHistory";
import type { Rank } from "../core/curriculum";
import { findDrill } from "../core/drillLookup";
import { digsALot } from "../core/foes";
import type { Foe } from "../core/foes";
import type { Start } from "../core/skills";
import { Icon } from "./Icon";

const { drill } = findDrill("versus-digger")!;
/** Rounds against downstackers before a losing record says something. */
const ROUNDS = 5;

type Asked = { rank: Rank; onStart: (start: Start) => void };
type Rounds = { won: number; lost: number };
const record = ({ won, lost }: Rounds) => `${won} of ${won + lost}`;
/** Whether the files said who won. */
const known = ({ won, lost }: Rounds) => won + lost > 0;

function Section({ text, rounds, drills, onStart }: Pick<Asked, "onStart"> & { text: string; rounds: string; drills: boolean }) {
  return (
    <section className="level-section" aria-labelledby="foe-title">
      <div className="level-heading">
        <h2 id="foe-title">Against downstackers</h2>
        <p>{text}</p>
      </div>
      {rounds && <p>{rounds}</p>}
      {drills && (
        <button className="button primary" onClick={() => onStart({ kind: "drill", id: drill.id })}>
          Start {drill.title}
          <Icon name="arrow" />
        </button>
      )}
    </section>
  );
}

/** After a match against somebody who dug far more than most do. */
export function FoeSection({ foe, rank, onStart }: Asked & { foe: Foe }) {
  if (!digsALot(foe, rank)) return null;
  const text =
    `Your opponent cleared ${foe.dug} garbage rows for ${foe.attack} lines of attack. ` +
    `About 85 of 100 players at your level clear fewer for theirs, so they lived off digging.`;
  return <Section text={text} rounds={known(foe) ? `You won ${record(foe)} rounds.` : ""} drills={foe.lost > foe.won} onStart={onStart} />;
}

/** The matches of the last weeks; nothing until one was against a downstacker. */
export function RecentFoes({ history, now, rank, onStart }: Asked & { history: CoachHistory; now: number }) {
  const { matches, diggers, others } = againstDiggers(history, now, rank);
  if (!diggers.matches) return null;
  const which = matches === 1 ? "In your match" : `In ${diggers.matches} of your ${matches} matches`;
  const text =
    `${which} of the last 4 weeks the opponent lived off digging: ` +
    `more garbage rows cleared for their attack than about 85 of 100 players at your level.`;
  const rest = known(others) ? `, and ${record(others)} against the others` : "";
  return (
    <Section
      text={text}
      rounds={known(diggers) ? `You won ${record(diggers)} rounds against them${rest}.` : ""}
      drills={diggers.won + diggers.lost >= ROUNDS && diggers.lost > diggers.won}
      onStart={onStart}
    />
  );
}
