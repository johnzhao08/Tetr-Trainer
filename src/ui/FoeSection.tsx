import { againstDiggers, againstEarly, openersMet } from "../core/coachHistory";
import type { CoachHistory } from "../core/coachHistory";
import { plural } from "../core/coachSummary";
import type { Rank } from "../core/curriculum";
import { findDrill } from "../core/drillLookup";
import { addMet, digsALot, EARLY_PIECES, SOON_OVER, strikesEarly } from "../core/foes";
import type { Foe, Met, Openers } from "../core/foes";
import { OPENER_CARDS } from "../core/openerCards";
import { drillAgainst } from "../core/openerDrills";
import type { Start } from "../core/skills";
import { Icon } from "./Icon";
import { MiniBoard } from "./MiniBoard";
import { SourceNote } from "./SourceNote";

const KINDS = {
  dig: { title: "Against downstackers", ids: ["versus-digger"] },
  early: { title: "Against players who strike early", ids: ["survive-opener", "versus-tspinner"] },
};
/** Rounds against such players before a losing record says something. */
const ROUNDS = 5;

type Asked = { rank: Rank; onStart: (start: Start) => void };
type Rounds = { won: number; lost: number };
const record = ({ won, lost }: Rounds) => `${won} of ${won + lost}`;
/** Whether the files said who won. */
const known = ({ won, lost }: Rounds) => won + lost > 0;
/** What came of `rounds` against an opener. */
function outcome({ rounds, won, lost }: Met) {
  if (!known({ won, lost })) return "";
  const unknown = rounds - won - lost;
  return `, you won ${won}${unknown ? ` and lost ${lost} (${unknown} unknown)` : ""}`;
}
const losing = ({ won, lost }: Rounds) => lost > won;
/** Rounds that were over early, as part of all. */
function soonOver(soon: Rounds & { unsure: number }) {
  const ended = `ended by piece ${SOON_OVER}`;
  if (known(soon)) return `${soon.won} of the ${soon.won + soon.lost} ${soon.unsure ? "known to have" : "that"} ${ended}`;
  return `none ${soon.unsure ? "is known to have " : ""}${ended}`;
}

function Section({ kind, text, rounds, drills, onStart }: Pick<Asked, "onStart"> & {
  kind: keyof typeof KINDS;
  text: string;
  rounds: string;
  drills: boolean;
}) {
  const { title, ids } = KINDS[kind];
  return (
    <section className="level-section" aria-labelledby={`foe-${kind}`}>
      <div className="level-heading">
        <h2 id={`foe-${kind}`}>{title}</h2>
        <p>{text}</p>
      </div>
      {rounds && <p>{rounds}</p>}
      {drills && (
        <div className="data-actions">
          {ids.map((id, i) => (
            <button key={id} className={i ? "button" : "button primary"} onClick={() => onStart({ kind: "drill", id })}>
              Start {findDrill(id)!.drill.title}
              <Icon name="arrow" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** The openers met, the most common first, with a drill for each that beats you in `enough` rounds or more. */
export function OpenersMet({ openers: { rounds, met }, title, text, enough, onStart }: Pick<Asked, "onStart"> & {
  openers: Openers;
  title: string;
  text: string;
  enough: number;
}) {
  const cards = OPENER_CARDS.filter(({ id }) => met[id]).sort((a, b) => met[b.id].rounds - met[a.id].rounds);
  if (!cards.length) return null;
  const rest = rounds - addMet(Object.values(met)).rounds;
  return (
    <section className="level-section" aria-labelledby="foe-openers">
      <div className="level-heading">
        <h2 id="foe-openers">{title}</h2>
        <p>{text}</p>
      </div>
      <div className="opener-steps openers-met">
        {cards.map(({ id, name, steps }) => (
          <figure key={id}>
            <MiniBoard rows={steps[0].rows} label={`First bag of ${name}`} />
            <figcaption>
              {name}: {plural(met[id].rounds, "round")}{outcome(met[id])}
            </figcaption>
            {losing(met[id]) && met[id].won + met[id].lost >= enough && (
              <button
                className="button"
                aria-label={`Practise against it: ${name}`}
                onClick={() => onStart({ kind: "drill", id: drillAgainst(id) })}
              >
                Practise against it
              </button>
            )}
          </figure>
        ))}
      </div>
      <SourceNote sources={[...new Map(cards.map(({ sources: [page] }) => [page.title, page])).values()]} label="Boards from" />
      {rest > 0 && <p>In the other {plural(rest, "round")} they started with a rarer opener, or with none.</p>}
    </section>
  );
}

/** After a match against somebody who dug or attacked early far more than most do. */
export function FoeSection({ foe, rank, onStart }: Asked & { foe: Foe }) {
  const { early, openers } = foe;
  return (
    <>
      {openers && (
        <OpenersMet
          openers={openers}
          title="Their openers"
          text="By the shape of their first bag. The pictures show it as it is usually drawn; theirs can be mirrored."
          enough={1}
          onStart={onStart}
        />
      )}
      {early && strikesEarly(foe, rank) && (
        <Section
          kind="early"
          text={`Your opponent made ${Number((early.attack / early.rounds).toFixed(1))} lines of attack in their first ${EARLY_PIECES} pieces of a round on average. ` +
            "About 85 of 100 players at your level make fewer, so their opener is what to get past."}
          rounds={known(foe) ? `You won ${record(foe)} rounds, and ${soonOver(early)}.` : ""}
          drills={losing(foe) || losing(early)}
          onStart={onStart}
        />
      )}
      {digsALot(foe, rank) && (
        <Section
          kind="dig"
          text={`Your opponent cleared ${foe.dug} garbage rows for ${foe.attack} lines of attack. ` +
            "About 85 of 100 players at your level clear fewer for theirs, so they lived off digging."}
          rounds={known(foe) ? `You won ${record(foe)} rounds.` : ""}
          drills={losing(foe)}
          onStart={onStart}
        />
      )}
    </>
  );
}

const share = (matches: number, them: number) =>
  `${matches === 1 ? "In your match" : `In ${them} of your ${matches} matches`} of the last 4 weeks the opponent`;
const rest = (others: Rounds) => (known(others) ? `, and ${record(others)} against the others` : "");

/** The matches of the last weeks; nothing until one was against such a player, or one who used a known opener. */
export function RecentFoes({ history, now, rank, onStart }: Asked & { history: CoachHistory; now: number }) {
  const early = againstEarly(history, now, rank);
  const { matches, diggers, others } = againstDiggers(history, now, rank);
  const openers = openersMet(history, now);
  return (
    <>
      <OpenersMet
        openers={openers}
        title="Openers you met"
        text={`${openers.matches === 1 ? "In your match" : `In your ${openers.matches} matches`} of the last 4 weeks, by the shape of the first bag.`}
        enough={ROUNDS}
        onStart={onStart}
      />
      {early.them.matches > 0 && (
        <Section
          kind="early"
          text={`${share(early.matches, early.them.matches)} struck early: ` +
            `more lines of attack in their first ${EARLY_PIECES} pieces than about 85 of 100 players at your level.`}
          rounds={known(early.them) ? `You won ${record(early.them)} rounds against them, ${soonOver(early.soon)}${rest(early.others)}.` : ""}
          drills={early.them.won + early.them.lost >= ROUNDS && (losing(early.them) || losing(early.soon))}
          onStart={onStart}
        />
      )}
      {diggers.matches > 0 && (
        <Section
          kind="dig"
          text={`${share(matches, diggers.matches)} lived off digging: ` +
            "more garbage rows cleared for their attack than about 85 of 100 players at your level."}
          rounds={known(diggers) ? `You won ${record(diggers)} rounds against them${rest(others)}.` : ""}
          drills={diggers.won + diggers.lost >= ROUNDS && losing(diggers)}
          onStart={onStart}
        />
      )}
    </>
  );
}
