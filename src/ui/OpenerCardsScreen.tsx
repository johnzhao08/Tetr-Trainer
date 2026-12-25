import { Fragment, useState } from "react";
import { plural } from "../core/coachSummary";
import { findDrill } from "../core/drillLookup";
import { OPENER_CARDS } from "../core/openerCards";
import type { OpenerCard, OpenerStep } from "../core/openerCards";
import { drillAgainst } from "../core/openerDrills";
import { saveSettings } from "../core/settings";
import { MiniBoard } from "./MiniBoard";
import { ModuleHeader } from "./ModuleHeader";
import type { ModuleScreenProps } from "./ModuleScreen";
import { SettingsDialog } from "./SettingsDialog";

const SPINS = ["", "Single", "Double", "Triple"];
const DRILLS = ["survive-opener", "versus-tspinner"];

const RANKS = ["B to SS", "U and X", "X+"];

function attackText({ piece, spin, allClear, otherwise, between }: OpenerStep) {
  const after = between ? ` after a ${SPINS[between]}` : "";
  const sends = allClear ? `all clear, ${allClear[0]} to ${allClear[1]} lines`
    : spin ? `T-spin ${SPINS[spin.lines]}${after}, ${plural(spin.attack, "line")}` : "no attack";
  const when = otherwise ? `Without the all clear, piece ${piece}` : piece ? `Piece ${piece}` : "Later";
  return `${when}: ${sends}`;
}

function Shares() {
  const rest = RANKS.map((_, i) => 100 - OPENER_CARDS.reduce((sum, card) => sum + card.share[i], 0));
  const cells = (shares: readonly number[]) => shares.map((n, i) => <td key={i}>{n.toFixed(1)}%</td>);
  return (
    <section className="level-section opener-card" aria-labelledby="opener-shares">
      <h2 id="opener-shares">How often you meet them</h2>
      <table className="speed-table">
        <thead>
          <tr><th scope="col">Opener</th>{RANKS.map((rank) => <th key={rank} scope="col">{rank}</th>)}</tr>
        </thead>
        <tbody>
          {OPENER_CARDS.map(({ id, name, share }) => (
            <tr key={id}><th scope="row"><a href={`#${id}`}>{name}</a></th>{cells(share)}</tr>
          ))}
          <tr><th scope="row">Rare ones, or no opener</th>{cells(rest)}</tr>
        </tbody>
      </table>
      <p>
        Counted in the 5,591 starts of 300 real TETRA LEAGUE matches, by the shape of the first bag. None of
        them wins on its own: whoever started with one won 47 to 57 of 100 rounds.
      </p>
      <p>
        The rare ones include Breakerspin, Sloth TSS, Tsar Cannon, Evil Cannon, Dot Cannon, Black Tea Cannon
        and BT Cannon, none in more than 2 of 100 starts at any rank, and 4-wide, in 4 of 100 from B to SS.
      </p>
    </section>
  );
}

function Card({ card, onPractise }: { card: OpenerCard; onPractise: () => void }) {
  return (
    <section className="level-section opener-card" aria-labelledby={card.id}>
      <h2 id={card.id}>{card.name}</h2>
      <p>{card.also}</p>
      <div className="opener-steps">
        {card.steps.map((step, i) => (
          <figure key={i}>
            <MiniBoard rows={step.rows} label={`${card.name}, board ${i + 1} of ${card.steps.length}`} />
            <figcaption>{attackText(step)}</figcaption>
          </figure>
        ))}
      </div>
      {card.bags && <p>Average lines of attack in each of the first four bags: {card.bags.join(", ")}.</p>}
      <h3>How to spot it</h3>
      <ul>{card.spot.map((text) => <li key={text}>{text}</li>)}</ul>
      <h3>What to do</h3>
      <ul>{card.answer.map((text) => <li key={text}>{text}</li>)}</ul>
      <button className="button" aria-label={`Practise against it: ${card.name}`} onClick={onPractise}>
        Practise against it
      </button>
      <p className="step-note">
        Boards from{" "}
        {card.sources.map(({ title, url }, i) => (
          <Fragment key={title}>
            {i > 0 && (i < card.sources.length - 1 ? ", " : " and ")}
            {url ? <a href={url} target="_blank" rel="noreferrer">{title}</a> : title}
          </Fragment>
        ))}
      </p>
    </section>
  );
}

/** What the usual openers look like from the other side, and when each attack comes. */
export function OpenerCardsScreen({ settings: initial, onHome, onStart }: ModuleScreenProps) {
  const [settings, setSettings] = useState(initial);
  const [dialog, setDialog] = useState(false);
  const start = (id: string) => onStart({ kind: "drill", id }, settings);
  return (
    <div className="app-shell">
      <ModuleHeader title="Openers to expect" onHome={() => onHome(settings)} onSettings={() => setDialog(true)} />
      <main className="home-layout">
        <section className="level-section opener-card" aria-label="About these boards">
          <p>
            Watch the other board in the first 30 pieces. The pictures show their first bag and their stack
            just before each big attack. The outline is where the T goes in, and grey cells were stacked in an
            earlier bag. The pictures are examples: an attack can come a few pieces earlier or later, and a
            board can be mirrored or have other pieces in the same shape.
          </p>
          <div className="data-actions">
            {DRILLS.map((id, i) => (
              <button key={id} className={i ? "button" : "button primary"} onClick={() => start(id)}>
                Start {findDrill(id)!.drill.title}
              </button>
            ))}
          </div>
        </section>
        <Shares />
        {OPENER_CARDS.map((card) => <Card key={card.id} card={card} onPractise={() => start(drillAgainst(card.id))} />)}
      </main>
      {dialog && (
        <SettingsDialog
          settings={settings}
          seed={0}
          onApply={(next) => {
            setSettings(next);
            try {
              saveSettings(localStorage, next);
            } catch {
              // Settings stay active for this session.
            }
            setDialog(false);
          }}
          onClose={() => setDialog(false)}
        />
      )}
    </div>
  );
}
