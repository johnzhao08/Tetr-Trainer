import { useState } from "react";
import { RANK_BENCHMARKS } from "../core/curriculum";
import type { Rank } from "../core/curriculum";
import { METRIC_INFO } from "../core/progress";
import { nextRank } from "../core/rankGoals";
import { ATTACK_LINES, compare, DIG_ROWS, MEASURES, sprintRank, trainFor, weakest } from "../core/situations";
import type { PlayTotals, Situation } from "../core/situations";
import type { Start } from "../core/skills";
import { Icon } from "./Icon";
import { readProgress } from "./progressStorage";

const percent = (n: number) => `${Math.round(n * 100)}%`;
const format = (id: string, n: number) => (id === "clean" ? percent(n) : n.toFixed(2));

/** What each situation is, by its limits. */
const GROUPS: readonly { situation: Situation | null; title: string; about?: string }[] = [
  { situation: "calm", title: "Calm play" },
  { situation: "dig", title: "Digging", about: `${DIG_ROWS} or more garbage rows on your board` },
  { situation: "attack", title: "Under attack", about: `${ATTACK_LINES} or more lines on their way when the piece came` },
  { situation: null, title: "All pieces" },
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

/** A match by situation, next to the rank above, and a drill for what is furthest off. */
export function SpeedSection({ play, rank, estimate, onStart }: {
  play: PlayTotals;
  /** The rank the player picked, if any. */
  rank: Rank | null;
  /** The rank the match looks like, for when none was picked. */
  estimate: Rank;
  onStart: (start: Start) => void;
}) {
  const [progress] = useState(readProgress);
  const own = rank ?? estimate;
  const next = nextRank(own);
  const compared = compare(play, own);
  const worst = weakest(play, own);
  const train = worst && trainFor(worst.id, own, progress);
  const groups = GROUPS.map(({ situation, ...about }) => ({
    ...about,
    rows: MEASURES.filter((m) => m.situation === situation).flatMap(({ id, label }) =>
      compared.filter((c) => c.id === id).map((c) => ({ label, you: format(id, c.you), next: format(id, c.next) }))),
  })).filter(({ rows }) => rows.length > 0);
  return (
    <section className="level-section" aria-labelledby="speed-title">
      <div className="level-heading">
        <h2 id="speed-title">Speed and finesse</h2>
        <p>
          {rank || !groups.length ? "" : `This match looks like ${estimate} rank. `}
          Your numbers are next to the average {next} rank player in real matches.
        </p>
      </div>
      {groups.length === 0 ? (
        <p className="step-note">Too few pieces to go by. It takes 50 of one kind of play, and more for some numbers.</p>
      ) : (
        <>
          <SpeedTable groups={groups} next={next} />
          {compared.length < MEASURES.length && (
            <p className="step-note">Numbers that need more pieces than this match has are left out.</p>
          )}
          <p>
            {worst ? (
              <strong>Furthest from {next} rank: {MEASURES.find((m) => m.id === worst.id)!.name}.</strong>
            ) : `You reached every ${next} rank number here.`}
          </p>
        </>
      )}
      {train && (
        <button className="button primary" onClick={() => onStart(train.start)}>
          Start {train.title}
          <Icon name="arrow" />
        </button>
      )}
    </section>
  );
}

/** A 40 line run next to the typical best of the rank above. */
export function SprintSection({ ms, clean, rank }: { ms: number; clean: number; rank: Rank | null }) {
  const next = nextRank(rank ?? sprintRank(ms));
  const them = RANK_BENCHMARKS.find((b) => b.rank === next)!;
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
