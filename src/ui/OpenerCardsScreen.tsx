import { useState } from "react";
import { plural } from "../core/coachSummary";
import { findDrill } from "../core/drillLookup";
import { OPENER_CARDS } from "../core/openerCards";
import type { OpenerCard, OpenerStep } from "../core/openerCards";
import { drillAgainst } from "../core/openerDrills";
import { saveSettings } from "../core/settings";
import { MiniBoard } from "./MiniBoard";
import { ModuleHeader } from "./ModuleHeader";
import type { ModuleScreenProps } from "./ModuleScreen";
import { More, ShapeCard, showShape } from "./More";
import { SettingsDialog } from "./SettingsDialog";
import { SourceNote, WikiNote } from "./SourceNote";

const SPINS = ["", "Single", "Double", "Triple"];
const DRILLS = ["survive-opener", "versus-tspinner"];

const RANKS = ["B to SS", "U and X", "X+"];

function attackText({ piece, spin, allClear, otherwise, between }: OpenerStep) {
  const after = between ? ` after a ${SPINS[between]}` : "";
  const sends = allClear ? `all clear, ${allClear[0]} to ${allClear[1]} lines`
    : spin ? `T-spin ${SPINS[spin.lines]}${after}, ${plural(spin.attack, "line")}` : "no attack";
  const when = otherwise ? `Without the all clear, piece ${piece}` : `Piece ${piece}`;
  return `${when}: ${sends}`;
}

function Shares() {
  const rest = RANKS.map((_, i) => 100 - OPENER_CARDS.reduce((sum, card) => sum + card.share[i], 0));
  const cells = (shares: readonly number[]) => shares.map((n, i) => <td key={i}>{n.toFixed(1)}%</td>);
  return (
    <More title="How often you meet them">
      <table className="speed-table">
        <thead>
          <tr><th scope="col">Opener</th>{RANKS.map((rank) => <th key={rank} scope="col">{rank}</th>)}</tr>
        </thead>
        <tbody>
          {OPENER_CARDS.map(({ id, name, share }) => (
            <tr key={id}><th scope="row"><a href={`#${id}`} onClick={() => showShape(document.getElementById(id))}>{name}</a></th>{cells(share)}</tr>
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
    </More>
  );
}

function Card({ card, onPractise }: { card: OpenerCard; onPractise: () => void }) {
  return (
    <ShapeCard
      id={card.id}
      title={card.name}
      rows={card.steps[0].rows}
      note={`${card.share[0].toFixed(1)}% of starts from B to SS, ${card.share[2].toFixed(1)}% at X+`}
    >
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
      <div>
        <h3>How to spot it</h3>
        <ul>{card.spot.map((text) => <li key={text}>{text}</li>)}</ul>
      </div>
      <div>
        <h3>What to do</h3>
        <ul>{card.answer.map((text) => <li key={text}>{text}</li>)}</ul>
      </div>
      <button className="button" aria-label={`Practise against it: ${card.name}`} onClick={onPractise}>
        Practise against it
      </button>
      <SourceNote sources={card.sources} label="Boards from" />
    </ShapeCard>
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
            Watch the other board in the first 30 pieces. Each card shows their first bag, and their stack just
            before each big attack.
          </p>
          <p className="step-note">
            The pictures are examples: an attack can come a few pieces earlier or later, and a board can be mirrored
            or have other pieces in the same shape. The outline is where the T goes in, grey cells are from an earlier bag.
          </p>
          <div className="data-actions">
            {DRILLS.map((id, i) => (
              <button key={id} className={i ? "button" : "button primary"} onClick={() => start(id)}>
                Start {findDrill(id)!.drill.title}
              </button>
            ))}
          </div>
        </section>
        <section className="level-section page-list" aria-labelledby="opener-list">
          <h2 id="opener-list">The openers, the most common first</h2>
          {OPENER_CARDS.map((card) => <Card key={card.id} card={card} onPractise={() => start(drillAgainst(card.id))} />)}
          <Shares />
          <WikiNote />
        </section>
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
