// The Progress tab: where you stand, what costs you most, and what your matches show.
import { recentPlay } from "../core/coachHistory";
import type { Player } from "../core/player";
import { chosenRank } from "../core/player";
import type { Progress } from "../core/progress";
import { rankOf } from "../core/situations";
import type { Start } from "../core/skills";
import type { Training } from "../core/training";
import { RecentFoes } from "./FoeSection";
import { YourMoments } from "./HardMoments";
import { LeaksSection } from "./LeaksSection";
import { LevelCard } from "./LevelCard";
import { readCoachHistory, readMoments } from "./progressStorage";
import { ReviewCard } from "./ReviewCard";
import { MatchSpeed } from "./SpeedSection";
import { TrendsSection } from "./TrendsSection";

export function ProgressPanel({ progress, training, player, now, instantSoftDrop, onReviewOpener, onReplay, onStart }: {
  progress: Progress;
  training: Training;
  player: Player;
  now: number;
  instantSoftDrop: boolean;
  onReviewOpener: (item: string) => void;
  onReplay: () => void;
  onStart: (start: Start) => void;
}) {
  const history = readCoachHistory();
  const { matches, play } = recentPlay(history, now);
  return (
    <>
      <LevelCard progress={progress} />
      <ReviewCard training={training} now={now} instantSoftDrop={instantSoftDrop} onReviewOpener={onReviewOpener} />
      <LeaksSection history={history} progress={progress} rank={chosenRank(player, progress)} now={now} onStart={onStart} />
      <MatchSpeed history={history} rank={player.rank} now={now} onStart={onStart} />
      <RecentFoes history={history} now={now} rank={player.rank ?? rankOf(play)} onStart={onStart} />
      <YourMoments moments={readMoments()} onStart={onStart} />
      <section className="level-section" aria-labelledby="matches-title">
        <div className="level-heading">
          <h2 id="matches-title">Your matches</h2>
          {matches === 0 && <p>Open a match file to see your speed, your opponents and what cost you most.</p>}
        </div>
        <button className="button" onClick={onReplay}>Review a replay</button>
      </section>
      <TrendsSection progress={progress} />
    </>
  );
}
