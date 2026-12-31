import { useState } from "react";
import { COVERED, DONATION_CARDS, inWords, PER_100_PIECES, pictures } from "../core/donationCards";
import type { DonationCard } from "../core/donationCards";
import { saveSettings } from "../core/settings";
import { DonationQuiz } from "./DonationQuiz";
import { Rules } from "./GuideScreen";
import { MiniBoard } from "./MiniBoard";
import { ModuleHeader } from "./ModuleHeader";
import type { ModuleScreenProps } from "./ModuleScreen";
import { More, ShapeCard } from "./More";
import { SettingsDialog } from "./SettingsDialog";
import { SourceNote, WikiNote } from "./SourceNote";

const STAGES = ["The column is open", "Covered, and the T has a slot", "The T-spin opened it again"];

const CHECKS = [
  [
    "The whole cover has to go.",
    "A double clears two rows, so the cover may be two rows high over the column, not three. One cell that stays keeps the column shut.",
  ],
  [
    "The T has to be near.",
    "Look in hold and at the next four pieces. At X+ rank a T-spin opened 47 of 100 covered columns with the T that near, and 37 of 100 when it was further away.",
  ],
  [
    "Your other pieces have to fill the rows.",
    "Every row the T clears must be full by then. Count the empty cells before you cover, and look for the piece that makes the overhang.",
  ],
  [
    "The column has to be worth opening.",
    "The best ones lie over rows that are full but for that column. At X+ rank a quad came within seven pieces after 62 of 100 donations.",
  ],
  [
    "Plain stacking has to be worse.",
    "If your next pieces fill the column without a hole, stack. Each donation leaves the rows below for later.",
  ],
] as const;

function Ends() {
  const cells = (numbers: readonly number[], unit: string) =>
    numbers.map((n, i) => <td key={i}>{n}{unit}</td>);
  return (
    <More title="What became of covered columns">
      <table className="speed-table">
        <thead>
          <tr><th scope="col">In real matches</th><th scope="col">B to SS</th><th scope="col">U and X</th><th scope="col">X+</th></tr>
        </thead>
        <tbody>
          {COVERED.map(({ label, of100 }) => (
            <tr key={label}><th scope="row">{label}</th>{cells(of100, "%")}</tr>
          ))}
          <tr><th scope="row">Donations per 100 pieces</th>{cells(PER_100_PIECES, "")}</tr>
        </tbody>
      </table>
      <p>
        Counted in 300 TETRA LEAGUE matches, each time a piece went over an open column at least two deep.
        Covers that were still there when the round ended, before those 21 pieces, are left out. A plain clear
        ends Back-to-Back, so a cover that has to be dug out costs you twice.
      </p>
    </More>
  );
}

function Card({ card, onPractise }: { card: DonationCard; onPractise: () => void }) {
  const { id, name, also, share, tier, mixed, examples, spot, good, bad } = card;
  const list = (title: string, texts: readonly string[]) => (
    <div>
      <h3>{title}</h3>
      <ul>{texts.map((text) => <li key={text}>{text}</li>)}</ul>
    </div>
  );
  return (
    <ShapeCard
      id={`donation-${id}`}
      title={name}
      rows={pictures(examples[0].rows)[1]}
      note={share && `${share[2]} of 100 donations at X+ rank, ${share[0]} of 100 from B to SS`}
    >
      <p>{also}</p>
      {examples.map((example, n) => (
        <div key={n}>
          <div className="opener-steps">
            {pictures(example.rows).map((picture, i) => (
              <figure key={i}>
                <MiniBoard rows={picture} label={inWords(example)[i]} />
                <figcaption>{STAGES[i]}</figcaption>
              </figure>
            ))}
          </div>
          <SourceNote sources={[example.source]} />
        </div>
      ))}
      {list("How to spot it", spot)}
      {list("When it is good", good)}
      {list("When to leave it", bad)}
      {mixed && <p>{mixed}</p>}
      <button className="button" aria-label={mixed ? undefined : `Practise: ${name}`} onClick={onPractise}>
        {tier === "two-doubles" ? "Practise two doubles in a row" : mixed ? "Practise mixed donations" : "Practise it"}
      </button>
    </ShapeCard>
  );
}

/** What a donation is, when it is worth it, and the kinds there are. */
export function DonationsScreen({ settings: initial, onHome, onStart }: ModuleScreenProps) {
  const [settings, setSettings] = useState(initial);
  const [dialog, setDialog] = useState(false);
  const [quiz, setQuiz] = useState(false);
  const practise = (tier: string) => onStart({ kind: "spin", tier }, settings);
  return (
    <div className="app-shell">
      <ModuleHeader title="Donations" onHome={() => onHome(settings)} onSettings={() => setDialog(true)} />
      {quiz ? <DonationQuiz active={!dialog} onBack={() => setQuiz(false)} /> : <main className="home-layout">
        <section className="level-section opener-card" aria-label="What a donation is">
          <p>
            In a donation your own piece covers an open column for a moment, with at least two empty cells
            below it. A full T-spin, not a mini, then clears the whole cover, so the column is open again and
            Back-to-Back goes on. You get the T-spin without filling the column first, and the rows below stay
            as they were.
          </p>
          <div className="data-actions">
            <button className="button primary" onClick={() => setQuiz(true)}>Good or bad? Judge real ones</button>
            <button className="button" onClick={() => practise("donate-mixed")}>Practise all kinds</button>
          </div>
        </section>
        <section className="level-section page-list" aria-labelledby="donation-kinds">
          <h2 id="donation-kinds">Kinds of donation</h2>
          {DONATION_CARDS.map((card) => <Card key={card.id} card={card} onPractise={() => practise(card.tier)} />)}
          <WikiNote />
        </section>
        <Rules id="donation-checks" title="Is it worth it?" points={CHECKS}>
          <Ends />
        </Rules>
      </main>}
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
