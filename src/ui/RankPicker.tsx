// Which rank the player is, and so what the goals aim at.
import { RANK_BENCHMARKS } from "../core/curriculum";
import { recentSkill } from "../core/level";
import { chosenRank } from "../core/player";
import type { Player } from "../core/player";
import type { Progress } from "../core/progress";
import { nextRank, playerRank } from "../core/rankGoals";

export function RankPicker({ player, progress, onPlayer }: {
  player: Player;
  progress: Progress;
  onPlayer: (player: Player) => void;
}) {
  const estimate = recentSkill(progress) ? `${playerRank(progress)}, worked out from your runs` : "B until you play";
  return (
    <div className="rank-picker">
      <label htmlFor="rank">Your rank</label>
      <select
        id="rank"
        aria-describedby="rank-note"
        value={player.rank ?? ""}
        onChange={(e) =>
          onPlayer({ version: 1, rank: RANK_BENCHMARKS.find((b) => b.rank === e.target.value)?.rank ?? null })
        }
      >
        <option value="">{estimate}</option>
        {RANK_BENCHMARKS.map(({ rank }) => <option key={rank} value={rank}>{rank}</option>)}
      </select>
      <p id="rank-note">Goals are what {nextRank(chosenRank(player, progress))} players do.</p>
    </div>
  );
}
