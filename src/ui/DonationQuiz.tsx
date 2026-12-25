import { useEffect, useRef, useState } from "react";
import { COVER_CASES, figures, JUDGE_ID, judgeRecord, reasons } from "../core/donationQuiz";
import type { CoverCase } from "../core/donationQuiz";
import { boardRows, rowsInWords } from "../core/drillView";
import { boardFromRows } from "../core/position";
import { recordSession } from "../core/progress";
import { loadSeen, markSeen, nextPuzzle, saveSeen, TIER_PASS, TIER_TRIES, tierStatus } from "../core/spinVision";
import { Icon } from "./Icon";
import { MiniBoard } from "./MiniBoard";
import { PiecePreview } from "./PiecePreview";
import { readProgress, storage, writeProgress } from "./progressStorage";
import { newSessionId } from "./sessionId";

function status(): string {
  const { tries, solved, passed } = tierStatus(readProgress(), JUDGE_ID);
  if (!tries) return `Get ${TIER_PASS} of ${TIER_TRIES} right to pass`;
  return `${passed ? "Passed: " : ""}${solved} of your last ${tries} right`;
}

function pick(): CoverCase {
  const s = storage();
  return nextPuzzle({ puzzles: COVER_CASES }, s ? loadSeen(s) : [], crypto.getRandomValues(new Uint32Array(1))[0]);
}

/** One real cover after another: was it a donation, or only a hole? */
export function DonationQuiz({
  onBack,
  active,
}: {
  onBack: () => void;
  /** False while a dialog is open, so its keys do not answer. */
  active: boolean;
}) {
  const [current, setCurrent] = useState(pick);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(true);
  const shownAt = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const answered = answer !== null;
  const { position, moves: [cover], good, column } = current;
  const rows = boardRows(boardFromRows(position.rows), cover.piece);

  useEffect(() => {
    shownAt.current = performance.now();
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
    const s = storage();
    if (s) saveSeen(s, markSeen(loadSeen(s), current.id));
  }, [current]);

  // The button that was pressed is off now. The answer takes the focus, so it is read out too.
  useEffect(() => {
    if (answered) result.current?.focus();
  }, [answered]);

  const choose = (says: boolean) => {
    if (answered) return;
    setAnswer(says);
    const took = Math.round(performance.now() - shownAt.current);
    setSaved(writeProgress(recordSession(readProgress(), judgeRecord(says === good, newSessionId(), Date.now(), took))));
  };
  const next = () => {
    setCurrent(pick());
    setAnswer(null);
    setSaved(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (!answered && (key === "g" || key === "b")) choose(key === "g");
      // On a button Enter already presses it.
      else if (answered && key === "enter" && !(e.target as Element).closest?.("button,a")) next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const { type } = cover.piece;
  const chain = Math.max(0, position.b2b ?? 0);
  return (
    <main className="home-layout">
      <section className="decision-play cover-quiz" aria-labelledby="cover-title">
        <h2 id="cover-title" ref={heading} tabIndex={-1}>Good or bad?</h2>
        <p className="decision-progress">
          {status()}
          {!saved && " · Browser storage is full or unavailable; not saved"}
        </p>
        <div className="decision-board">
          <div className="next-slot">
            <div className="section-label">HOLD</div>
            <div className="next-piece"><PiecePreview type={position.hold ?? null} /></div>
          </div>
          <MiniBoard
            rows={rows}
            label={`The board, with the ${type} outlined over column ${column + 1}. ${rowsInWords(rows)}`}
            className="mini-board decision-grid"
          />
          <div className="next-slot">
            <div className="section-label">NOW, THEN NEXT</div>
            {position.queue.map((next, i) => (
              <div key={i} className="next-piece"><PiecePreview type={next} /></div>
            ))}
          </div>
        </div>
        <p className="decision-prompt">
          The player is about to put the {type}{cover.held && ", by way of hold,"} on the outline. It covers
          column {column + 1}. Can a T-spin open it again soon, or is it a hole?
          {chain > 0 && ` The Back-to-Back chain is at ${chain}.`}
        </p>
        <div className="decision-choices">
          <button className="button decision-button" disabled={answered} onClick={() => choose(true)}>
            Good donation <kbd>G</kbd>
          </button>
          <button className="button decision-button" disabled={answered} onClick={() => choose(false)}>
            Bad cover <kbd>B</kbd>
          </button>
        </div>
        {answered && (
          <section className="decision-result" aria-labelledby="cover-answer">
            <h3 id="cover-answer" ref={result} tabIndex={-1} className={answer === good ? "right" : "wrong"}>
              {answer === good ? "Right" : "No"}: {good ? "a good donation" : "a bad cover"}
            </h3>
            {reasons(current).map((text) => <p key={text}>{text}</p>)}
            <div className="opener-steps">
              {figures(current).map(({ rows, caption }) => (
                <figure key={caption}>
                  <MiniBoard rows={rows} label={`${caption}. ${rowsInWords(rows)}`} />
                  <figcaption>{caption}</figcaption>
                </figure>
              ))}
            </div>
            <p className="step-note">{current.credit}</p>
            <button className="button primary" onClick={next}>Next <Icon name="arrow" /></button>
          </section>
        )}
        <div className="board-actions">
          <button className="button" onClick={onBack}>Back to the kinds</button>
        </div>
      </section>
    </main>
  );
}
