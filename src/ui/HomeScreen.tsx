import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { REFERENCE, SIDE_TRACK, TECHNIQUES } from "../core/catalog";
import type { ModuleInfo } from "../core/catalog";
import { SET_SIZE } from "../core/harvest";
import { recentPlay } from "../core/coachHistory";
import { chosenRank } from "../core/player";
import type { Player } from "../core/player";
import { rankOf } from "../core/situations";
import type { Start } from "../core/skills";
import { dueItems } from "../core/review";
import type { PuzzleDef } from "../core/puzzle";
import { PUZZLES } from "../core/puzzles";
import { duePuzzles, reviewItems, waitingText } from "../core/puzzleSchedule";
import { RecentFoes } from "./FoeSection";
import { YourMoments } from "./HardMoments";
import { Icon } from "./Icon";
import { MiniBoard } from "./MiniBoard";
import { Glossary } from "./Glossary";
import { HomeTabs } from "./HomeTabs";
import type { HomeTab } from "./HomeTabs";
import { LeaksSection } from "./LeaksSection";
import { LevelCard } from "./LevelCard";
import { ModuleCard } from "./ModuleCard";
import { More } from "./More";
import { readCoachHistory, readMoments, readProgress, readPuzzles, readTraining } from "./progressStorage";
import { RankPicker } from "./RankPicker";
import { ReviewCard } from "./ReviewCard";
import { SettingsButton } from "./SettingsButton";
import { WikiNote } from "./SourceNote";
import { MatchSpeed } from "./SpeedSection";
import { StageList } from "./StageList";
import { TrainPanel } from "./TrainPanel";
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
  const [progress] = useState(readProgress);
  const [training] = useState(readTraining);
  const now = useNow(training.review);
  const due = dueItems({ items: training.review }, now).length;
  const [puzzles] = useState(readPuzzles);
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
        <HomeTabs tab={tab} onTab={onTab} badges={{ puzzles: toSolve.length, progress: due }}>
          {tab === "train" && (
            <TrainPanel rank={chosenRank(player, progress)} progress={progress} onStart={onStart}>
              <div className="data-actions free-ways">
                <button className="button" onClick={onFreeplay}>
                  <Icon name="play" />
                  {freeplayActive ? "Resume freeplay" : "Play freeplay"}
                </button>
                <button className="button" onClick={onReplay}>Review a replay</button>
                <RankPicker player={player} progress={progress} onPlayer={onPlayer} />
              </div>
            </TrainPanel>
          )}
          {tab === "puzzles" && (
            <>
              <YourPuzzles puzzles={puzzles} due={toSolve} now={puzzleNow} onSet={onPuzzleSet} />
              <section className="level-section" aria-labelledby="spin-vision">
                <Heading id="spin-vision" title="Spin vision">Find the spin on a board from a real match.</Heading>
                <button className={toSolve.length ? "button" : "button primary"} onClick={onSpinVision}>
                  Open Spin vision
                </button>
              </section>
              <PuzzleBoards onPuzzle={onPuzzle} />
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
          {tab === "learn" && (
            <>
              <ModuleGroup id="techniques" title="Techniques" modules={TECHNIQUES} onOpen={onOpen}>
                What strong players do, on real boards.
              </ModuleGroup>
              <ModuleGroup id="openers" title="Openers" modules={SIDE_TRACK} onOpen={onOpen}>
                Optional. Midgame play matters more.
              </ModuleGroup>
              <ModuleGroup id="warm-ups" title="Warm-ups" modules={REFERENCE} onOpen={onOpen} />
              <WikiNote />
              <More title="More drills">
                <StageList
                  progress={progress}
                  onDrill={onDrill}
                  onVision={onVision}
                  onLesson={onLesson}
                  onHandling={onHandling}
                  onDecision={onDecision}
                />
              </More>
              <Glossary />
            </>
          )}
        </HomeTabs>
      </main>
    </>
  );
}

/** A title with at most one short line about what is below it. */
const Heading = ({ id, title, children }: { id: string; title: string; children?: ReactNode }) => (
  <div className="level-heading">
    <h2 id={id}>{title}</h2>
    {children && <p>{children}</p>}
  </div>
);

function PuzzleBoards({ onPuzzle }: { onPuzzle: (id: string) => void }) {
  return (
    <section className="level-section" aria-labelledby="puzzles">
      <Heading id="puzzles" title="Named shapes">One board, one goal.</Heading>
      <div className="module-grid">
        {PUZZLES.map((puzzle) => (
          <button key={puzzle.id} className="module-card" onClick={() => onPuzzle(puzzle.id)}>
            <MiniBoard rows={puzzle.position.rows} />
            <strong>{puzzle.title}</strong>
            <span>{puzzle.prompt}</span>
          </button>
        ))}
      </div>
      <WikiNote />
    </section>
  );
}

function YourPuzzles({ puzzles, due, now, onSet }: {
  puzzles: PuzzleDef[];
  due: PuzzleDef[];
  now: number;
  onSet: (set: PuzzleDef[]) => void;
}) {
  const set = due.slice(0, SET_SIZE);
  const waiting = puzzles.length ? waitingText(puzzles, now) : "None yet. Finish a drill and its mistakes will show up here.";
  return (
    <section className="level-section" aria-labelledby="your-puzzles">
      <Heading id="your-puzzles" title="Your puzzles">{puzzles.length > 0 && "Your own mistakes, until you solve them."}</Heading>
      {set.length > 0 && (
        <button className="button primary" onClick={() => onSet(set)}>
          Practise {set.length < due.length && `${set.length} of `}{due.length} due
        </button>
      )}
      {waiting && <p className="step-note">{waiting}</p>}
    </section>
  );
}

function ModuleGroup({ id, title, modules, onOpen, children }: {
  id: string;
  title: string;
  modules: readonly ModuleInfo[];
  onOpen: (id: string) => void;
  children?: ReactNode;
}) {
  return (
    <section className="level-section" aria-labelledby={id}>
      <Heading id={id} title={title}>{children}</Heading>
      <div className="module-grid">
        {modules.map((module) => <ModuleCard key={module.id} module={module} onOpen={() => onOpen(module.id)} />)}
      </div>
    </section>
  );
}
