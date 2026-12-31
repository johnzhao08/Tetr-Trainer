import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { findDrill } from "../core/drillLookup";
import { examplePuzzle, guideExamples, inWords, leftOver, turnPictures } from "../core/guide";
import type { Guide, GuideCard, GuideExample, GuideTable } from "../core/guide";
import { saveSettings } from "../core/settings";
import { MiniBoard } from "./MiniBoard";
import { ModuleHeader } from "./ModuleHeader";
import type { ModuleScreenProps } from "./ModuleScreen";
import { More, ShapeCard, showShape } from "./More";
import { PuzzleRun } from "./PuzzleScreen";
import { SettingsDialog } from "./SettingsDialog";
import { SourceNote, WikiNote } from "./SourceNote";

/** Examples show the answer first, so solving one says nothing worth saving. */
const noHistory = () => {};

/** `turns`: with a picture of each piece that spins from right before its last turn. */
function Example({ example, turns = false, onTry }: { example: GuideExample; turns?: boolean; onTry: () => void }) {
  const { id, title, source, steps, end } = example;
  const spun = useMemo(() => turnPictures(example), [example]);
  return (
    <div className="guide-example" data-example={id}>
      <h3>{title}</h3>
      <div className="opener-steps">
        {steps.map((step, i) => (
          <Fragment key={i}>
            {turns && spun[i] && (
              <figure>
                <MiniBoard rows={spun[i].rows} label={`The ${step.order[step.order.length - 1]} right before its last turn`} />
                <figcaption>Right before the last turn. {spun[i].shift}</figcaption>
              </figure>
            )}
            <figure>
              <MiniBoard rows={step.rows} label={inWords(step)} />
              <figcaption>
                {step.text}
                {spun[i] && <> <strong>Keys: {spun[i].keys}.</strong></>}
              </figcaption>
            </figure>
          </Fragment>
        ))}
        <figure>
          <MiniBoard rows={leftOver(example)} label="The board after it" />
          <figcaption>{end}</figcaption>
        </figure>
      </div>
      <SourceNote sources={[source]} />
      <button className="button" aria-label={`Try it: ${title}`} onClick={onTry}>Try it on this board</button>
    </div>
  );
}

function Card({ card, turns, onTry }: { card: GuideCard; turns?: boolean; onTry: (id: string) => void }) {
  const { id, name, also, examples, lists } = card;
  return (
    <ShapeCard id={`guide-${id}`} title={name} rows={examples[0].steps[0].rows}>
      <p>{also}</p>
      {examples.map((e) => <Example key={e.id} example={e} turns={turns} onTry={() => onTry(e.id)} />)}
      {lists.map(({ title, items }) => (
        <div key={title}>
          <h3>{title}</h3>
          <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      ))}
    </ShapeCard>
  );
}

/** The rules of the page as one line each, with the reason behind it. */
export function Rules({ id, title, points, children }: {
  id: string;
  title: string;
  points: Guide["basics"]["points"];
  /** More to open below them, such as a table. */
  children?: ReactNode;
}) {
  return (
    <section className="level-section page-list" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {points.map(([name, text]) => <More key={name} title={name}><p>{text}</p></More>)}
      {children}
    </section>
  );
}

const Table = ({ table: { title, columns, rows, note } }: { table: GuideTable }) => (
  <More title={title}>
    <table className="speed-table">
      <thead>
        <tr>
          <th scope="col">In real matches</th>
          {columns.map((name) => <th key={name} scope="col">{name}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, values, unit = "" }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {values.map((n, i) => <td key={i}>{n}{unit}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
    <p>{note}</p>
  </More>
);

/** One technique: what it is for, the shapes, and each example to play. */
export function GuideScreen({ guide, settings: initial, onHome, onStart, from }: ModuleScreenProps & { guide: Guide }) {
  const [settings, setSettings] = useState(initial);
  const [dialog, setDialog] = useState(false);
  const [tried, setTried] = useState<string | null>(null);
  const page = useRef<HTMLElement>(null);
  const drill = from && findDrill(from)?.drill;
  const examples = useMemo(() => guideExamples(guide), [guide]);
  const at = examples.findIndex((e) => e.id === tried);
  const def = useMemo(() => (at < 0 ? null : examplePuzzle(examples[at])), [examples, at]);
  // Back from an example, the page is where you left it.
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (tried) last.current = tried;
    else if (last.current) showShape(page.current?.querySelector(`[data-example="${last.current}"]`), "center");
  }, [tried]);
  if (def) {
    const next = examples[at + 1];
    return (
      <div className="app-shell">
        <PuzzleRun
          key={tried}
          def={def}
          title={guide.title}
          settings={settings}
          onSettingsChange={setSettings}
          onNext={next ? () => setTried(next.id) : null}
          onHome={(end) => {
            if (end) setSettings(end);
            setTried(null);
          }}
          back="Guide"
          hud={<SourceNote sources={[examples[at].source]} />}
          onFinish={noHistory}
        />
      </div>
    );
  }
  return (
    <div className="app-shell">
      <ModuleHeader title={guide.title} onHome={() => onHome(settings)} onSettings={() => setDialog(true)} />
      <main className="home-layout" ref={page}>
        <section className="level-section opener-card" aria-label="What it is">
          <p>{guide.intro}</p>
          <div className="data-actions">
            {guide.practise.map(({ label, start }, i) => (
              <button key={label} className={i ? "button" : "button primary"} onClick={() => onStart(start, settings)}>
                {label}
              </button>
            ))}
            {drill && (
              <button className="button quiet" onClick={() => onStart({ kind: "drill", id: drill.id }, settings)}>Back to {drill.title}</button>
            )}
          </div>
        </section>
        <section className="level-section page-list" aria-labelledby="guide-shapes">
          <h2 id="guide-shapes">On the board</h2>
          {guide.cards.map((card) => <Card key={card.id} card={card} turns={guide.turns} onTry={setTried} />)}
          <WikiNote />
        </section>
        <Rules id="guide-basics" title={guide.basics.title} points={guide.basics.points}>
          {guide.table && <Table table={guide.table} />}
        </Rules>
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
