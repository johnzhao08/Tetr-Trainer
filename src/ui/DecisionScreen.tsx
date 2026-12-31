import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { plural } from "../core/coachSummary";
import { compare, DECISION_PIECES, net, POLICIES, summarize } from "../core/decision";
import type { Line, LineResult } from "../core/decision";
import { decisionRecord, DECISIONS, lessonFor, opponentRows, PUBLISHED, SIMULATED_LABEL } from "../core/decisions";
import { pendingLines } from "../core/incoming";
import { LEAGUE_PRESSURE } from "../core/incoming";
import { Opponent } from "../core/opponent";
import { recordSession } from "../core/progress";
import { saveSettings } from "../core/settings";
import type { Settings } from "../core/settings";
import { SURGE_AT, VersusInfo } from "./DrillHud";
import { MiniBoard } from "./MiniBoard";
import { ModuleHeader } from "./ModuleHeader";
import { More } from "./More";
import { PiecePreview } from "./PiecePreview";
import { readProgress, writeProgress } from "./progressStorage";
import { SettingsDialog } from "./SettingsDialog";
import { newSessionId } from "./sessionId";
import { onControl } from "./onControl";

const NUMBERS: readonly [name: string, of: (r: LineResult) => ReactNode][] = [
  ["Sent", (r) => r.sent],
  ["Cancelled", (r) => r.cancelled],
  ["Took", (r) => r.received],
  ["Still incoming", (r) => r.pending],
  ["Surge out", (r) => r.surge],
  ["Ended", (r) => (r.ko ? "They topped out" : r.died ? "You topped out" : "-")],
  ["Net", net],
];
const formatClock = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

export function DecisionScreen({
  settings,
  onHome,
}: {
  settings: Settings;
  onHome: (settings?: Settings) => void;
}) {
  const [current, setCurrent] = useState(settings);
  const [dialog, setDialog] = useState(false);
  const [index, setIndex] = useState(0);
  const [picks, setPicks] = useState<Line[]>([]);
  const started = useRef(0);
  const saved = useRef<string | null>(null);
  const done = index >= DECISIONS.length;
  const answered = picks.length > index;
  const scenario = DECISIONS[Math.min(index, DECISIONS.length - 1)];
  const correct = picks.filter((p, i) => p === PUBLISHED[i].answer).length;
  // Played out only once answered, so the key is never computed early.
  const outcome = useMemo(
    () => (answered ? compare(scenario) : null),
    [answered, scenario],
  );

  const answer = (line: Line) => {
    if (answered || done) return;
    setPicks((p) => [...p, line]);
  };
  const next = () => setIndex((i) => i + 1);
  const restart = () => {
    setIndex(0);
    setPicks([]);
    saved.current = null;
    started.current = Date.now();
  };


  useEffect(() => {
    started.current = Date.now();
  }, []);

  useEffect(() => {
    if (!done || saved.current) return;
    saved.current = newSessionId();
    writeProgress(
      recordSession(
        readProgress(),
        decisionRecord(saved.current, Date.now(), correct, DECISIONS.length, Date.now() - started.current),
      ),
    );
  }, [done, correct]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (!answered && key === "b") answer("break");
      else if (!answered && key === "k") answer("keep");
      else if (answered && !done && (key === "n" || (key === "enter" && !onControl(e.target)))) next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const opponent = useMemo(
    () =>
      new Opponent(scenario.opponent.seed, {
        ...scenario.opponent,
        surge: true,
        receives: true,
      }).state,
    [scenario],
  );

  return (
    <div className="app-shell">
      <ModuleHeader
        title="Break or keep?"
        onHome={() => onHome(current)}
        onSettings={() => setDialog(true)}
      />
      {done ? (
        <main className="drill-results single">
          <h2 className="verdict">{correct} of {DECISIONS.length} right</h2>
          <p className="step-note">Simulated positions, for practice in reading the situation. They are not rules.</p>
          <div className="board-actions results-actions">
            <button className="button primary" onClick={restart}>
              Play again
            </button>
            <button className="button" onClick={() => onHome(current)}>
              Home
            </button>
          </div>
        </main>
      ) : (
        <main className="drill-layout">
          <section className="decision-play" aria-labelledby="decision-title">
            <h2 id="decision-title">Break your B2B chain now, or keep it?</h2>
            <p className="decision-progress">
              Position {index + 1} of {DECISIONS.length} · simulated, not a rule
            </p>
            <div className="decision-board">
              <MiniBoard rows={scenario.rows} label="Your board" className="mini-board decision-grid" />
              <div className="next-slot">
                <div className="section-label">YOU</div>
                {scenario.queue.slice(0, 6).map((type, i) => (
                  <div key={i} className="next-piece">
                    <PiecePreview type={type} />
                  </div>
                ))}
              </div>
              <div className="decision-opp">
                <div className="section-label">OPPONENT</div>
                <MiniBoard
                  rows={opponentRows(scenario)}
                  label={`Opponent board: ${scenario.opponent.start?.stack ?? 0} stack rows over ${scenario.opponent.start?.dirt ?? 0} garbage rows`}
                  className="mini-board decision-opp-grid"
                />
                <VersusInfo state={{ b2b: scenario.b2b, opponent }} />
              </div>
            </div>
            <p>
              Your B2B is {scenario.b2b}{scenario.b2b >= SURGE_AT && ", with Surge charged"}.{" "}
              {scenario.incoming[0]
                ? `${plural(pendingLines(scenario.incoming.map((e) => ({ ...e, readyAt: e.delayMs }))), "line")} incoming, landing in ${(scenario.incoming[0].delayMs / 1000).toFixed(1)} s.`
                : "Nothing is incoming."}
            </p>
            {outcome ? (
              <Result
                outcome={outcome}
                pick={picks[index]}
                lesson={lessonFor(index)}
                last={index === DECISIONS.length - 1}
                onNext={next}
              />
            ) : (
              <div className="decision-choices">
                <button className="button decision-button" onClick={() => answer("break")}>
                  Break now <kbd>B</kbd>
                </button>
                <button className="button decision-button" onClick={() => answer("keep")}>
                  Do not break <kbd>K</kbd>
                </button>
              </div>
            )}
            <More title="How the answer is found">
              <p>
                Break means the first piece ends the chain and releases Surge. After either choice you play on and may
                release later.
              </p>
              <p>
                {SIMULATED_LABEL} This one is at piece {scenario.match.pieces + 1}, {formatClock(scenario.match.ms)} into the match
                {scenario.match.pieces < LEAGUE_PRESSURE.openerPhase! && ", in the opener phase"}. The opponent digs the grey rows
                first.
              </p>
              <p>
                Net is lines sent plus lines cancelled minus lines taken. Garbage still incoming when scoring ends has not
                landed, so it is shown apart and not counted as taken. If both lines top the opponent out, net decides, and
                a knockout that comes sooner ends the scoring sooner. Only what happened counts: Surge you still hold when
                the {DECISION_PIECES} pieces end is worth nothing, and a knockout beats any net. Both lines place the same
                way after the first piece and may release Surge whenever it pays. Each answer held for 6 and 10 pieces,
                with {POLICIES.length} play styles and opponent timings, and whether or not a cancelled line counts.
              </p>
            </More>
          </section>
        </main>
      )}
      {dialog && (
        <SettingsDialog
          settings={current}
          seed={0}
          onApply={(next) => {
            setCurrent(next);
            try {
              saveSettings(localStorage, next);
            } catch {
              /* Settings stay active for this session. */
            }
            setDialog(false);
          }}
          onClose={() => setDialog(false)}
        />
      )}
    </div>
  );
}

export function Result({
  outcome,
  pick,
  lesson,
  last,
  onNext,
}: {
  outcome: ReturnType<typeof compare>;
  pick: Line;
  lesson: string;
  last: boolean;
  onNext: () => void;
}) {
  const right = pick === outcome.answer;
  const heading = useRef<HTMLHeadingElement>(null);
  // The buttons it takes the place of are gone, so it takes the focus and is read out.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <section className="decision-result" aria-labelledby="decision-verdict">
      <h3 id="decision-verdict" ref={heading} tabIndex={-1} className={right ? "right" : "wrong"}>
        {right ? "Right" : "No"}: {outcome.answer === "break" ? "break now" : "do not break"}
      </h3>
      <p>{lesson}</p>
      <button className="button primary" onClick={onNext}>
        {last ? "Finish" : "Next"} <kbd>Enter</kbd>
      </button>
      <More title="Both lines in numbers">
        <p>{summarize(outcome)}</p>
        <table>
          <thead>
            <tr>
              <td />
              <th scope="col">Break{pick === "break" && " (you)"}</th>
              <th scope="col">Keep{pick === "keep" && " (you)"}</th>
            </tr>
          </thead>
          <tbody>
            {NUMBERS.map(([name, of]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{of(outcome.break)}</td>
                <td>{of(outcome.keep)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </More>
    </section>
  );
}
