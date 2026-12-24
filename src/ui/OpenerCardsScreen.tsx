import { useState } from "react";
import { plural } from "../core/coachSummary";
import { findDrill } from "../core/drillLookup";
import { OPENER_CARDS } from "../core/openerCards";
import type { OpenerCard, OpenerStep } from "../core/openerCards";
import { saveSettings } from "../core/settings";
import { MiniBoard } from "./MiniBoard";
import { ModuleHeader } from "./ModuleHeader";
import type { ModuleScreenProps } from "./ModuleScreen";
import { SettingsDialog } from "./SettingsDialog";

const SPINS = ["", "Single", "Double", "Triple"];
const DRILLS = ["survive-opener", "versus-tspinner"];

const attackText = ({ piece, spin }: OpenerStep) =>
  `${piece ? `Piece ${piece}` : "Later"}: ${spin ? `T-spin ${SPINS[spin.lines]}, ${plural(spin.attack, "line")}` : "no attack"}`;

function Card({ card }: { card: OpenerCard }) {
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
      <h3>How to spot it</h3>
      <ul>{card.spot.map((text) => <li key={text}>{text}</li>)}</ul>
      <h3>What to do</h3>
      <ul>{card.answer.map((text) => <li key={text}>{text}</li>)}</ul>
      <p className="step-note">
        Boards from <a href={card.source.url} target="_blank" rel="noreferrer">{card.source.title}</a>
      </p>
    </section>
  );
}

/** What the usual T-spin openers look like from the other side, and when each attack comes. */
export function OpenerCardsScreen({ settings: initial, onHome, onStart }: ModuleScreenProps) {
  const [settings, setSettings] = useState(initial);
  const [dialog, setDialog] = useState(false);
  return (
    <div className="app-shell">
      <ModuleHeader title="Openers to expect" onHome={() => onHome(settings)} onSettings={() => setDialog(true)} />
      <main className="home-layout">
        <section className="level-section opener-card" aria-label="About these boards">
          <p>
            Watch the other board in the first 30 pieces. The pictures show their stack just before each
            T-spin, and the outline is where the T goes in. Grey cells were stacked in an earlier bag. A board
            can also come mirrored, or with other pieces in the same shape.
          </p>
          <div className="data-actions">
            {DRILLS.map((id, i) => (
              <button key={id} className={i ? "button" : "button primary"} onClick={() => onStart({ kind: "drill", id }, settings)}>
                Start {findDrill(id)!.drill.title}
              </button>
            ))}
          </div>
        </section>
        {OPENER_CARDS.map((card) => <Card key={card.id} card={card} />)}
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
