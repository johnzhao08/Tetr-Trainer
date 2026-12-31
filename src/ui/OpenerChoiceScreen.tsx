import { useEffect, useMemo, useRef, useState } from "react";
import { rowsInWords } from "../core/drillView";
import { buildFrom, whyNot } from "../core/openerBuild";
import {
  ALWAYS, ask, buildModule, CHOICE_ID, choiceRecord, nameAndShare, openerName, orderText, pickText, possible,
} from "../core/openerChoice";
import type { Question } from "../core/openerChoice";
import type { Tetromino } from "../core/board";
import { recordSession } from "../core/progress";
import type { ScenarioModule } from "../core/scenarios";
import { saveSettings } from "../core/settings";
import { TIER_PASS, TIER_TRIES, tierStatus } from "../core/spinVision";
import { Icon } from "./Icon";
import { MiniBoard } from "./MiniBoard";
import { ModuleHeader } from "./ModuleHeader";
import { More } from "./More";
import type { ModuleScreenProps } from "./ModuleScreen";
import { PiecePreview } from "./PiecePreview";
import { readProgress, writeProgress } from "./progressStorage";
import { ScenarioScreen } from "./ScenarioScreen";
import { SettingsDialog } from "./SettingsDialog";
import { newSessionId } from "./sessionId";
import { SourceNote } from "./SourceNote";

const pick = () => ask(crypto.getRandomValues(new Uint32Array(1))[0]);

function status(): string {
  const { tries, solved, passed, medianMs } = tierStatus(readProgress(), CHOICE_ID);
  if (!tries) return `Get ${TIER_PASS} of ${TIER_TRIES} right to pass`;
  const time = medianMs === null ? "" : `, median time ${(medianMs / 1000).toFixed(1)} s`;
  return `${passed ? "Passed: " : ""}${solved} of your last ${tries} right${time}. Goal: ${TIER_PASS} of ${TIER_TRIES}`;
}

const list = (names: readonly string[]) => `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The board that works with this bag, why the others do not, and what else would. */
function Answer({ question: { bag, options, right } }: { question: Question }) {
  const all = useMemo(() => possible(bag), [bag]);
  const shown = right ?? all[0];
  const build = buildFrom(shown, bag)!;
  const others = all.filter((id) => id !== shown);
  const left = [...bag].find((type) => !build.rows.join("").includes(type));
  const failing = options.filter((id) => id !== right).map((id) => ({ id, ...whyNot(id, bag) }));
  const sources = [...new Map([build, ...failing].map(({ source }) => [source.title, source])).values()];
  return (
    <>
      {!right && <p>This bag allows something else: {openerName(shown)}.</p>}
      <div className="opener-steps">
        <figure>
          <MiniBoard rows={build.rows} label={`${openerName(shown)}, finished. ${rowsInWords(build.rows)}`} />
          <figcaption>{openerName(shown)}, finished{left && `. The ${left} is left over`}</figcaption>
        </figure>
        <ol className="opener-order" aria-label="One order that works">
          {orderText(build).map((text) => <li key={text}>{text}</li>)}
        </ol>
      </div>
      <p>{pickText(shown)}</p>
      <h4>Why {right ? "the others" : "these"} fail</h4>
      <div className="opener-steps">
        {failing.map(({ id, rows, text }) => (
          <figure key={id}>
            <MiniBoard rows={rows} label={`${openerName(id)}. ${rowsInWords(rows)}`} />
            <figcaption><strong>{openerName(id)}.</strong> {text}</figcaption>
          </figure>
        ))}
      </div>
      <SourceNote sources={sources} label="Boards from" />
      <More title="What else this bag allows">
        <p>By how many X+ rounds start with it when they can: {others.map(nameAndShare).join(", ")}.</p>
        <p>
          For the ones that fail, the first bag that gets furthest is shown. Its mirror, its other first bags and the
          same outline made of other pieces fail too, or work only without the T-spin.
        </p>
      </More>
    </>
  );
}

function OpenerQuiz({ active, onBuild }: {
  /** False while a dialog is open, so its keys do not answer. */
  active: boolean;
  onBuild: (module: ScenarioModule) => void;
}) {
  const [question, setQuestion] = useState(pick);
  /** The number of the button, or null before the answer. */
  const [answer, setAnswer] = useState<number | null>(null);
  const [saved, setSaved] = useState(true);
  const shownAt = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const answered = answer !== null;
  const { bag, options, right } = question;
  const place = right ? options.indexOf(right) : options.length;

  useEffect(() => {
    shownAt.current = performance.now();
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [question]);

  // The button that was pressed is off now. The answer takes the focus, so it is read out too.
  useEffect(() => {
    if (answered) result.current?.focus();
  }, [answered]);

  const choose = (n: number) => {
    if (answered) return;
    setAnswer(n);
    const took = Math.round(performance.now() - shownAt.current);
    setSaved(writeProgress(recordSession(readProgress(), choiceRecord(n === place, newSessionId(), Date.now(), took))));
  };
  const next = () => {
    setQuestion(pick());
    setAnswer(null);
    setSaved(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = ["1", "2", "3", "4"].indexOf(e.key);
      if (!answered && n >= 0) choose(n);
      // On a button Enter already presses it.
      else if (answered && e.key === "Enter" && !(e.target as Element).closest?.("button,a")) next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <section className="decision-play cover-quiz opener-choice" aria-labelledby="choice-title">
      <h2 id="choice-title" ref={heading} tabIndex={-1}>Which of these can you build with this bag?</h2>
      <p className="decision-progress">
        {status()}
        {!saved && " · Browser storage is full or unavailable; not saved"}
      </p>
      <ol className="first-bag" aria-label={`First bag: ${[...bag].join(", ")}`}>
        {[...bag].map((type, i) => (
          <li key={type}>
            <span className="section-label">{i === 0 ? "NOW" : i === 6 ? "LAST" : "NEXT"}</span>
            <PiecePreview type={type as Tetromino} />
          </li>
        ))}
      </ol>
      <p className="decision-prompt">You can hold one piece, and the mirrored board counts too.</p>
      <div className="decision-choices">
        {[...options.map(openerName), "None of these"].map((name, n) => (
          <button
            key={name}
            className={`button decision-button${answered && n === place ? " right" : ""}`}
            disabled={answered}
            onClick={() => choose(n)}
          >
            {name} <kbd>{n + 1}</kbd>
          </button>
        ))}
      </div>
      {answered && (
        <section className="decision-result" aria-labelledby="choice-answer">
          <h3 id="choice-answer" ref={result} tabIndex={-1} className={answer === place ? "right" : "wrong"}>
            {answer === place ? "Right" : "No"}: this bag allows {right ? openerName(right) : "none of these"}
          </h3>
          <div className="board-actions">
            <button className="button primary" onClick={next}>Next <Icon name="arrow" /></button>
            <button className="button" onClick={() => onBuild(buildModule(right ?? possible(bag)[0], bag)!)}>Build it</button>
          </div>
          <Answer question={question} />
        </section>
      )}
      <More title="What counts">
        <p>
          An opener whose first bag ends in a T-spin counts only with that spin. In a game you see six of these pieces;
          the last one is what the bag still lacks.
        </p>
        <p>
          Not asked about: {list(ALWAYS.map(openerName))}. In some way, mirrored or with the pieces in other places,
          at least 97 of 100 first bags allow each of them.
        </p>
      </More>
    </section>
  );
}

/** A first bag and three openers: which one does it allow? Then the same bag to play. */
export function OpenerChoiceScreen({ settings: initial, onHome }: ModuleScreenProps) {
  const [settings, setSettings] = useState(initial);
  const [dialog, setDialog] = useState(false);
  const [module, setModule] = useState<ScenarioModule | null>(null);
  if (module)
    return (
      <ScenarioScreen
        module={module}
        settings={settings}
        back="Next question"
        onHome={(changed) => {
          if (changed) setSettings(changed);
          setModule(null);
        }}
      />
    );
  return (
    <div className="app-shell">
      <ModuleHeader title="Choose your opener" onHome={() => onHome(settings)} onSettings={() => setDialog(true)} />
      <main className="home-layout">
        <OpenerQuiz active={!dialog} onBuild={setModule} />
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
