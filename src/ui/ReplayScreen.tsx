import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import { replayId, replayReview } from "../core/coachHistory";
import { saveCoachMoment } from "../core/coachMoment";
import { headline, plural } from "../core/coachSummary";
import type { Rank } from "../core/curriculum";
import { findMoments } from "../core/hardMoments";
import type { HardMoment } from "../core/hardMoments";
import type { MomentResult } from "../core/harvest";
import type { MatchReview, RoundReview } from "../core/matchReview";
import type { Start } from "../core/skills";
import { CoachSummary } from "./CoachSummary";
import { FoundMoments } from "./HardMoments";
import { judgeAll } from "./judgePool";
import { ModuleHeader } from "./ModuleHeader";
import { newest, openFile, startReview } from "./openReplay";
import type { OpenReplay } from "./openReplay";
import { storage, writeMoments, writeReview } from "./progressStorage";
import { SpeedSection, SprintSection } from "./SpeedSection";
import { reportOf } from "./useCoach";

function speed(round: RoundReview, solo: boolean) {
  if ("error" in round) return "Left out";
  const pieces = `${round.pps.toFixed(2)} pieces per second`;
  // A solo run has nobody to attack.
  if (solo) return pieces;
  const outcome = round.won === null ? "" : round.won ? "Won: " : "Lost: ";
  return `${outcome}${pieces}, ${Math.round(round.apm)} attack per minute`;
}

/** Judges the match while it is on screen, the picked round first. */
function useJudges(match: MatchReview, picked: number) {
  const [, setJudged] = useState(0);
  // A ref, so another round does not stop the judges at work.
  const first = useRef(picked);
  useEffect(() => void (first.current = picked), [picked]);
  useEffect(() => judgeAll(match, () => first.current, () => setJudged((n) => n + 1)), [match]);
}

/**
 * Saves the coach's findings in your leaks and the hard moments once all is
 * read, or takes them out again. Gives the moments, or null when none are saved.
 */
function useCounted({ file, counted }: OpenReplay, match: MatchReview): HardMoment[] | null {
  const { done, total } = match.progress();
  const read = done === total;
  const [openedAt] = useState(Date.now);
  const moments = useMemo(
    () => (counted && read ? findMoments(match.rounds, file, openedAt) : null),
    [file, match, counted, read, openedAt],
  );
  useEffect(() => {
    const id = replayId(file);
    if (!counted) writeReview(id, null);
    else if (moments) writeReview(id, replayReview(match.total(), file, openedAt, match.play()));
    if (!counted || moments) writeMoments(id, moments ?? []);
  }, [file, match, counted, moments, openedAt]);
  return moments;
}

type Speeding = {
  /** The rank the player picked, if any. */
  rank: Rank | null;
  onStart: (start: Start) => void;
};

type Picking = { match: MatchReview; picked: number; onPick: (at: number) => void };

function MatchOverview({ match, picked, onPick }: Picking) {
  const { done, total } = match.progress();
  const sum = match.total();
  const reading = done < total;
  return (
    <section className="level-section" aria-labelledby="match-total">
      <h2 id="match-total">Whole match</h2>
      {reading && (
        <p className="replay-progress">
          <progress value={done} max={total} aria-label="Pieces read" />
          {done} of {plural(total, "piece")} read
        </p>
      )}
      {/* "No clear mistakes" must wait until every piece has been read. */}
      {(!reading || sum.leaks.length > 0) &&
        headline(sum, total).map((text) => <p key={text}>{text}</p>)}
      <div className="replay-rounds" role="group" aria-label="Rounds">
        {match.rounds.map((round, at) => (
          <button key={at} className="drill-card" aria-pressed={at === picked} onClick={() => onPick(at)}>
            <strong>Round {round.round}</strong>
            <span>{speed(round, match.solo)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function PickedRound({ round, solo, name, id }: { round: RoundReview; solo: boolean; name: string; id: string }) {
  if ("error" in round) return <p>{round.error}</p>;
  const practise = (index: number): MomentResult => {
    const s = storage();
    const puzzleId = `c-${id}-${round.round}-${index}`;
    return s ? saveCoachMoment(s, round.log.entries[index], puzzleId, name) : "failed";
  };
  return (
    <>
      <p>{speed(round, solo)}</p>
      <CoachSummary coach={reportOf(round.log)} onPractise={practise} />
    </>
  );
}

function MatchView({ replay, onCount, rank, onStart, ...picking }: Picking & Speeding & {
  replay: OpenReplay;
  onCount: (counted: boolean) => void;
}) {
  const { match, picked } = picking;
  useJudges(match, picked);
  const moments = useCounted(replay, match);
  const round = match.rounds[picked];
  const { solo } = match;
  const sprint = match.sprint();
  const name = solo ? "your replay" : `your replay, round ${round.round}`;
  return (
    <>
      <label className="checkbox-row">
        <input type="checkbox" checked={replay.counted} onChange={(e) => onCount(e.target.checked)} />
        {solo
          ? "These are my games. Count them in Your leaks, on the day I played them. It is on the Progress tab, for the last 4 weeks."
          : `These are my games. Count them in Your leaks and in Speed and finesse, on the day I played them, and save
            my hard moments. All three are on the Progress tab, and the first two look at the last 4 weeks.`}
      </label>
      {match.rounds.length > 1 && <MatchOverview {...picking} />}
      {sprint && <SprintSection {...sprint} rank={rank} />}
      {!solo && <SpeedSection play={match.play()} rank={rank} onStart={onStart} />}
      {!solo && moments && <FoundMoments moments={moments} onStart={onStart} />}
      <section className="level-section" aria-labelledby="picked-round">
        <h2 id="picked-round">{solo ? "Your run" : `Round ${round.round}`}</h2>
        {/* Keyed, so an open line or a saved moment stays with its round. */}
        <PickedRound key={picked} round={round} solo={solo} name={name} id={replay.id} />
      </section>
    </>
  );
}

export function ReplayScreen({ replay, rank, onReplay, onStart, onHome, onSettings }: Speeding & {
  /** Kept by the app, so it survives leaving this screen. */
  replay: OpenReplay | null;
  onReplay: (replay: OpenReplay) => void;
  onHome: () => void;
  onSettings: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [opening] = useState(newest);
  // A file still opening must not replace one picked on a later visit.
  useEffect(() => opening.drop, [opening]);
  const [status, setStatus] = useState<{ error?: string; busy?: boolean }>({});
  const load = async (work: Promise<OpenReplay | { error: string }>) => {
    setStatus({ busy: true });
    const result = await opening.take(work);
    if (!result) return;
    if ("error" in result) return setStatus({ error: result.error });
    setStatus({});
    onReplay(result);
  };
  const onFile = (file: File | undefined) => file && void load(openFile(file));
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); // The browser would open the file itself.
    onFile(e.dataTransfer.files[0]);
  };
  const players = replay?.file.players ?? [];
  return (
    <div className="app-shell" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <ModuleHeader title="Review a replay" onHome={onHome} onSettings={onSettings} />
      <main className="home-layout">
        <section className="level-section replay-open" aria-label="Replay file">
          <p>
            Open a .ttrm file from a match or a .ttr file from a solo run, or drop it here. It is
            read in this browser and never uploaded.
          </p>
          <div className="data-actions">
            <button className={replay ? "button" : "button primary"} onClick={() => input.current?.click()}>
              {replay ? "Choose another file" : "Choose a file"}
            </button>
            {replay?.match && players.length > 1 && (
              <button className="button quiet" onClick={() => onReplay({ ...replay, match: null })}>
                Change player
              </button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept=".ttrm,.ttr"
            hidden
            aria-label="Replay file"
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              // So the same file can be chosen again.
              e.target.value = "";
            }}
          />
          {status.busy && <p role="status">Opening the replay...</p>}
          {status.error && <p className="data-message error" role="alert">{status.error}</p>}
        </section>
        {replay && !replay.match && (
          <section className="level-section" aria-labelledby="who">
            <h2 id="who">Which player are you?</h2>
            <div className="data-actions">
              {players.map((player, at) => (
                <button key={at} className="button" onClick={() => void load(startReview(replay, player))}>
                  {player.name}
                </button>
              ))}
            </div>
          </section>
        )}
        {replay?.match && (
          <MatchView
            key={replay.id}
            replay={replay}
            match={replay.match}
            picked={replay.picked}
            onPick={(picked) => onReplay({ ...replay, picked })}
            rank={rank}
            onStart={onStart}
            onCount={(counted) => onReplay({ ...replay, counted })}
          />
        )}
      </main>
    </div>
  );
}
