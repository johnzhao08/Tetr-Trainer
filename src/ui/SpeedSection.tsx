import { useState } from "react";
import { recentPlay } from "../core/coachHistory";
import type { CoachHistory } from "../core/coachHistory";
import type { Rank } from "../core/curriculum";
import { METRIC_INFO } from "../core/progress";
import type { Progress } from "../core/progress";
import { nextRank } from "../core/rankGoals";
import { ATTACK_LINES, compare, DIG_ROWS, MEASURES, rankOf, sprintGoal, sprintRank, trainFor, weakest } from "../core/situations";
import type { PlayTotals, Situation } from "../core/situations";
import type { Start } from "../core/skills";
import { Icon } from "./Icon";
import { More } from "./More";
import { readProgress } from "./progressStorage";

const percent = (n: number) => `${Math.round(n * 100)}%`;
const format = (id: string, n: number) => (id.endsWith("-clean") ? percent(n) : n.toFixed(2));

/** What each situation is, by its limits. */
const GROUPS: readonly { situation: Situation; title: string; about?: string }[] = [
  { situation: "calm", title: "Calm play" },
  { situation: "dig", title: "Digging", about: `${DIG_ROWS} or more garbage rows on your board` },
  { situation: "attack", title: "Under attack", about: `${ATTACK_LINES} or more lines on their way when the piece came` },
];

type Row = { label: string; you: string; next: string };
type Group = { title: string; about?: string; rows: Row[] };

function SpeedTable({ groups, next }: { groups: Group[]; next: Rank }) {
  return (
    <table className="speed-table">
      <thead>
        <tr><td /><th scope="col">You</th><th scope="col">{next} rank</th></tr>
      </thead>
      {groups.map(({ title, about, rows }) => (
        <tbody key={title}>
          <tr><th scope="rowgroup" colSpan={3}>{title}{about && <small>{about}</small>}</th></tr>
          {rows.map(({ label, you, next: them }) => (
            <tr key={label}><th scope="row">{label}</th><td>{you}</td><td>{them}</td></tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

type Asked = {
  /** The rank the player picked, if any. */
  rank: Rank | null;
  onStart: (start: Start) => void;
};

/** The numbers next to the rank above, what is furthest off, and a drill for it. */
export function weakSpot(play: PlayTotals, rank: Rank | null, progress: Progress) {
  const own = rank ?? rankOf(play);
  const worst = weakest(play, own);
  return { own, next: nextRank(own), compared: compare(play, own), worst, train: worst && trainFor(worst.id, own, progress) };
}

export const TrainButton = ({ train, primary, onStart }: {
  train: NonNullable<ReturnType<typeof trainFor>>;
  primary?: boolean;
  onStart: (start: Start) => void;
}) => (
  <button className={primary ? "button primary" : "button"} onClick={() => onStart(train.start)}>
    Start {train.title}
    <Icon name="arrow" />
  </button>
);

/** Play by situation, next to the rank above, and a drill for what is furthest off. */
export function SpeedSection({ play, rank, of = "This match", onStart }: Asked & {
  play: PlayTotals;
  /** Whose numbers these are, to start a sentence. */
  of?: string;
}) {
  const [progress] = useState(readProgress);
  const { own, next, compared, worst, train } = weakSpot(play, rank, progress);
  const groups = GROUPS.map(({ situation, ...about }) => ({
    ...about,
    rows: MEASURES.filter((m) => m.situation === situation).flatMap(({ id, label }) =>
      compared.filter((c) => c.id === id).map((c) => ({ label, you: format(id, c.you), next: format(id, c.next) }))),
  })).filter(({ rows }) => rows.length > 0);
  const said = !groups.length ? "Too few pieces to go by."
    : worst ? `Furthest from ${next} rank: ${MEASURES.find((m) => m.id === worst.id)!.name}.`
    : `You reached every ${next} rank number here.`;
  return (
    <More id="speed" title="Speed and finesse" note={said}>
      {groups.length === 0 ? (
        <p>It takes 50 pieces of one kind of play, and more for some numbers.</p>
      ) : (
        <p>{of}, next to {next} rank players{!rank && `, as you look like ${own} rank`}.</p>
      )}
      {train && <TrainButton train={train} onStart={onStart} />}
      {groups.length > 0 && (
        <>
          <SpeedTable groups={groups} next={next} />
          {compared.length < MEASURES.length && (
            <p className="step-note">Numbers that need more pieces than there are so far are left out.</p>
          )}
        </>
      )}
    </More>
  );
}

/** The matches of the last weeks together, since one alone says little about some numbers. */
export function MatchSpeed({ history, now, ...asked }: Asked & { history: CoachHistory; now: number }) {
  const { matches, play } = recentPlay(history, now);
  if (!matches) return null;
  return <SpeedSection {...asked} play={play} of={`Your ${matches === 1 ? "match" : `${matches} matches`} of the last 4 weeks`} />;
}

/** A 40 line run next to the typical best of the rank above. */
export function SprintSection({ ms, clean, rank }: { ms: number; clean: number; rank: Rank | null }) {
  const them = sprintGoal(rank ?? sprintRank(ms));
  const next = them.rank;
  const time = METRIC_INFO.timeMs.format;
  const rows = [
    { label: "Time for 40 lines", you: time(ms), next: time(them.median40LSec * 1000) },
    { label: "Pieces without an extra key", you: percent(clean), next: percent(them.finesse) },
  ];
  return (
    <section className="level-section" aria-labelledby="speed-title">
      <div className="level-heading">
        <h2 id="speed-title">Speed and finesse</h2>
        <p>Your run is next to the typical {next} rank player at their best.</p>
      </div>
      <SpeedTable groups={[{ title: "40 lines", rows }]} next={next} />
    </section>
  );
}
