// Which rank the player is, what the goals aim at, and the way into freeplay.
import { RANK_BENCHMARKS } from "../core/curriculum";
import { recentSkill } from "../core/level";
import { chosenRank } from "../core/player";
import type { Player } from "../core/player";
import type { Progress } from "../core/progress";
import { atLeastB, goalRank, playerRank } from "../core/rankGoals";
import { Icon } from "./Icon";

const PICKS = RANK_BENCHMARKS.slice(RANK_BENCHMARKS.findIndex((b) => b.rank === "B"));

export function RankBar({
  player,
  progress,
  onPlayer,
  freeplayActive,
  onFreeplay,
}: {
  player: Player;
  progress: Progress;
  onPlayer: (player: Player) => void;
  freeplayActive: boolean;
  onFreeplay: () => void;
}) {
  const rank = chosenRank(player, progress);
  const estimate = recentSkill(progress) ? playerRank(progress) : "B until you play";
  return (
    <div className="rank-bar">
      <p>Your rank: {rank}. Goals are what {goalRank(rank)} players do.</p>
      <select
        aria-label="Your rank"
        value={player.rank ? atLeastB(player.rank) : ""}
        onChange={(e) =>
          onPlayer({ version: 1, rank: PICKS.find((b) => b.rank === e.target.value)?.rank ?? null })
        }
      >
        <option value="">Work it out for me ({estimate})</option>
        {PICKS.map(({ rank }) => <option key={rank} value={rank}>{rank}</option>)}
      </select>
      <button className="button" onClick={onFreeplay}>
        <Icon name="play" />
        {freeplayActive ? "Resume freeplay" : "Play freeplay"}
      </button>
    </div>
  );
}
