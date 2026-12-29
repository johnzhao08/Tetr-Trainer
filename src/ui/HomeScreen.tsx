import { useMemo, useState } from "react";
import { REFERENCE, SIDE_TRACK, TECHNIQUES } from "../core/catalog";
import type { ModuleInfo } from "../core/catalog";
import { HARVEST_EXPLAIN, SET_SIZE, themeCounts } from "../core/harvest";
import { recentPlay } from "../core/coachHistory";
import { chosenRank } from "../core/player";
import type { Player } from "../core/player";
import { rankOf } from "../core/situations";
import type { Start } from "../core/skills";
import { dueItems } from "../core/review";
import type { PuzzleDef } from "../core/puzzle";
import { puzzleGroups } from "../core/puzzles";
import { duePuzzles, reviewItems, waitingText } from "../core/puzzleSchedule";
import { LICENSE } from "../core/sources";
import { DataSection } from "./DataSection";
import { RecentFoes } from "./FoeSection";
import { YourMoments } from "./HardMoments";
import { MiniBoard } from "./MiniBoard";
import { GlossarySection } from "./GlossarySection";
import { HomeTabs } from "./HomeTabs";
import type { HomeTab } from "./HomeTabs";
import { LeaksSection } from "./LeaksSection";
import { LevelCard } from "./LevelCard";
import { ModuleCard } from "./ModuleCard";
import { readCoachHistory, readMoments, readPlayer, readProgress, readPuzzles, readTraining } from "./progressStorage";
import { RankBar } from "./RankBar";
import { ReviewCard } from "./ReviewCard";
import { SettingsButton } from "./SettingsButton";
import { SkillsPanel } from "./SkillsPanel";
import { MatchSpeed } from "./SpeedSection";
import { StageList } from "./StageList";
import { TrendsSection } from "./TrendsSection";
import { useNow } from "./useNow";

export function HomeScreen({
  tab,
  onTab,
  player,
  onPlayer,
  onStart,
  freeplayActive,
  onFreeplay,
  onReplay,
  onDataReplaced,
  onOpen,
  instantSoftDrop,
  onReviewOpener,
  onDrill,
  onVision,
  onSpinVision,
  onPuzzle,
  onPuzzleSet,
  onLesson,
  onSettings,
  onHandling,
  onDecision,
}: {
  tab: HomeTab;
  onTab: (tab: HomeTab) => void;
  player: Player;
  onPlayer: (player: Player) => void;
  onStart: (start: Start) => void;
  freeplayActive: boolean;
  onFreeplay: () => void;
  onReplay: () => void;
  /** After a reset or an import. */
  onDataReplaced?: () => void;
  onOpen: (id: string) => void;
  instantSoftDrop: boolean;
  onReviewOpener: (item: string) => void;
  onHandling: () => void;
  onDecision: () => void;
  onDrill: (id: string) => void;
  onVision: () => void;
  onSpinVision: () => void;
  onPuzzle: (id: string) => void;
  onPuzzleSet: (set: PuzzleDef[]) => void;
  onLesson: (id: string) => void;
  onSettings: () => void;
}) {
  const [progress, setProgress] = useState(readProgress);
  const [training, setTraining] = useState(readTraining);
  const now = useNow(training.review);
  const due = dueItems({ items: training.review }, now).length;
  const [puzzles, setPuzzles] = useState(readPuzzles);
  const puzzleNow = useNow(useMemo(() => reviewItems(puzzles), [puzzles]));
  const toSolve = duePuzzles(puzzles, puzzleNow);
  return (
    <>
      <header className="site-header">
        <h1 className="brand">Tetr Trainer</h1>
        <nav className="header-actions" aria-label="App">
          <SettingsButton onClick={onSettings} />
        </nav>
      </header>
      <main className="home-layout">
        <RankBar
          player={player}
          progress={progress}
          onPlayer={onPlayer}
          freeplayActive={freeplayActive}
          onFreeplay={onFreeplay}
          onReplay={onReplay}
        />
          <HomeTabs tab={tab} onTab={onTab} badges={{ puzzles: toSolve.length, progress: due }}>
            {tab === "skills" && (
              <SkillsPanel rank={chosenRank(player, progress)} progress={progress} onStart={onStart} />
            )}
            {tab === "puzzles" && (
              <>
                <section className="level-section" aria-labelledby="spin-vision">
                  <div className="level-heading">
                    <h2 id="spin-vision">Spin vision</h2>
                    <p>Real match boards: find the T-spin, all-spin, donation or all clear.</p>
                  </div>
                  <button className="button primary" onClick={onSpinVision}>
                    Open Spin vision
                  </button>
                </section>
                <YourPuzzles puzzles={puzzles} due={toSolve} now={puzzleNow} onSet={onPuzzleSet} />
                <PuzzleGroups onPuzzle={onPuzzle} />
              </>
            )}
            {tab === "progress" && (
              <>
                <ReviewCard
                  training={training}
                  now={now}
                  instantSoftDrop={instantSoftDrop}
                  onReviewOpener={onReviewOpener}
                />
                <LevelCard progress={progress} />
                <LeaksSection
                  history={readCoachHistory()}
                  progress={progress}
                  rank={chosenRank(player, progress)}
                  now={now}
                  onStart={onStart}
                />
                <MatchSpeed history={readCoachHistory()} rank={player.rank} now={now} onStart={onStart} />
                <RecentFoes
                  history={readCoachHistory()}
                  now={now}
                  rank={player.rank ?? rankOf(recentPlay(readCoachHistory(), now).play)}
                  onStart={onStart}
                />
                <YourMoments moments={readMoments()} onStart={onStart} />
                <TrendsSection progress={progress} />
              </>
            )}
            {tab === "library" && (
              <>
                <ModuleGroup
                  id="techniques"
                  title="Techniques"
                  blurb="What strong players do, shape by shape, with numbers from real matches and boards to play."
                  modules={TECHNIQUES}
                  onOpen={onOpen}
                />
                <ModuleGroup
                  id="side-track"
                  title="Side track: openers"
                  blurb="Openers of your own are optional and matter less than midgame play. Learn them after your skills feel comfortable. To recognize somebody else's, see Openers to expect."
                  modules={SIDE_TRACK}
                  onOpen={onOpen}
                />
                <ModuleGroup
                  id="reference"
                  title="Reference"
                  blurb="Kick puzzles and warm-ups for your fingers, to dip into any time. They do not count toward your skills."
                  modules={REFERENCE}
                  onOpen={onOpen}
                />
                <p className="step-note">
                  Many boards are diagrams of the Hard Drop wiki, under{" "}
                  <a href={LICENSE.url} target="_blank" rel="noreferrer">{LICENSE.name}</a>. The page behind each card
                  says which ones.
                </p>
                <details className="more-drills">
                  <summary><h2>More drills</h2></summary>
                  <StageList
                    progress={progress}
                    onDrill={onDrill}
                    onVision={onVision}
                    onLesson={onLesson}
                    onHandling={onHandling}
                    onDecision={onDecision}
                  />
                </details>
                <GlossarySection />
              </>
            )}
            {tab === "tools" && (
              <>
                <section className="level-section" aria-labelledby="handling-tool">
                  <div className="level-heading">
                    <h2 id="handling-tool">Handling setup</h2>
                    <p>Set ARR 0, then find the lowest DAS where your finesse holds. Six short runs.</p>
                  </div>
                  <button className="button" onClick={onHandling}>
                    Find my DAS
                  </button>
                </section>
                <DataSection
                  progress={progress}
                  training={training}
                  onChange={(p, t) => {
                    setProgress(p);
                    setTraining(t);
                    setPuzzles(readPuzzles());
                    // An import may have brought a saved rank with it.
                    onPlayer(readPlayer());
                    onDataReplaced?.();
                  }}
                />
              </>
            )}
          </HomeTabs>
      </main>
    </>
  );
}

function PuzzleGroups({ onPuzzle }: { onPuzzle: (id: string) => void }) {
  return (
    <section className="level-section" aria-labelledby="puzzles">
      <div className="level-heading">
        <h2 id="puzzles">Puzzles</h2>
        <p>Fixed boards with one goal each. Solve them to learn when a structure applies.</p>
      </div>
      {puzzleGroups().map(({ theme, puzzles }) => (
        <div key={theme}>
          <h3>{theme}</h3>
          <div className="module-grid">
            {puzzles.map((puzzle) => (
              <button
                key={puzzle.id}
                className="module-card"
                onClick={() => onPuzzle(puzzle.id)}
              >
                <MiniBoard rows={puzzle.position.rows} />
                <strong>{puzzle.title}</strong>
                <span>{puzzle.prompt}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function YourPuzzles({
  puzzles,
  due,
  now,
  onSet,
}: {
  puzzles: PuzzleDef[];
  due: PuzzleDef[];
  now: number;
  onSet: (set: PuzzleDef[]) => void;
}) {
  const counts = themeCounts(puzzles);
  const set = due.slice(0, SET_SIZE);
  const waiting = waitingText(puzzles, now);
  return (
    <section className="level-section" aria-labelledby="your-puzzles">
      <div className="level-heading">
        <h2 id="your-puzzles">Your puzzles</h2>
        <p>{HARVEST_EXPLAIN}</p>
      </div>
      {puzzles.length === 0 ? (
        <p className="step-note">
          None yet. Finish a drill and its mistakes will show up here.
        </p>
      ) : (
        <>
          <ul className="theme-counts" aria-label="Your puzzles by theme">
            {counts.map(({ theme, count }) => (
              <li key={theme}>
                <strong>{count}</strong> {theme}
              </li>
            ))}
          </ul>
          {set.length > 0 && (
            <button className="button primary" onClick={() => onSet(set)}>
              Practise {set.length < due.length && `${set.length} of `}{due.length} due
            </button>
          )}
          {waiting && <p className="step-note">{waiting}</p>}
        </>
      )}
    </section>
  );
}

function ModuleGroup({
  id,
  title,
  blurb,
  modules,
  onOpen,
}: {
  id: string;
  title: string;
  blurb: string;
  modules: readonly ModuleInfo[];
  onOpen: (id: string) => void;
}) {
  return (
    <section className="level-section" aria-labelledby={id}>
      <div className="level-heading">
        <h2 id={id}>{title}</h2>
        <p>{blurb}</p>
      </div>
      <div className="module-grid">
        {modules.map((module) => (
          <ModuleCard
            key={module.id}
            module={module}
            onOpen={() => onOpen(module.id)}
          />
        ))}
      </div>
    </section>
  );
}
