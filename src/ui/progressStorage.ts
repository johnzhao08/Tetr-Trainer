import { restoreBoth } from "../core/backup";
import { emptyHistory, keepMine, keepReview, loadHistory } from "../core/coachHistory";
import type { CoachHistory, HistoryEntry } from "../core/coachHistory";
import { emptyProgress, loadProgress, saveProgress } from "../core/progress";
import type { Progress } from "../core/progress";
import { keepAnswer, keepResult, loadPuzzleStore, yourPuzzles } from "../core/harvest";
import type { PuzzleStore } from "../core/harvest";
import type { HardMoment } from "../core/hardMoments";
import { keepMoments, loadMoments } from "../core/momentStore";
import { loadPlayer, NO_PLAYER, savePlayer } from "../core/player";
import type { Player } from "../core/player";
import type { PuzzleDef, PuzzleStatus } from "../core/puzzle";
import type { PuzzleReview } from "../core/puzzleSchedule";
import { keepPasses } from "../core/skills";
import { emptyTraining, loadTraining, saveTraining } from "../core/training";
import type { Training } from "../core/training";

/** Browser storage, or null when it is blocked. */
export function storage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Calls `save` when the page closes or reloads, and once the returned function runs. */
export function whenLeft(save: () => void): () => void {
  window.addEventListener("pagehide", save);
  return () => {
    window.removeEventListener("pagehide", save);
    save();
  };
}

/** Your puzzles. New ones are due now. */
export function readPuzzles(): PuzzleDef[] {
  const s = storage();
  if (!s) return [];
  try {
    return yourPuzzles(s, Date.now());
  } catch {
    return [];
  }
}

/** Keeps an answer to a puzzle from your own games; true when it was saved. */
export function writeResult(def: PuzzleDef, status: PuzzleStatus, review?: PuzzleReview): boolean {
  const s = storage();
  return s ? keepResult(s, def, status, review) : false;
}

/** Keeps the answer that an older mistake got. */
export function writeAnswer(def: PuzzleDef) {
  const s = storage();
  if (s) keepAnswer(s, def);
}

/** With the passes its runs have earned, also when it was saved without them. */
export function readProgress(): Progress {
  const s = storage();
  return s ? keepPasses(loadProgress(s)) : emptyProgress();
}

/** True when the progress was written to browser storage. */
export function writeProgress(progress: Progress): boolean {
  const s = storage();
  return s ? saveProgress(s, keepPasses(progress)) : false;
}

export function readTraining(): Training {
  const s = storage();
  return s ? loadTraining(s) : emptyTraining();
}

/** True when the training data was written to browser storage. */
export function writeTraining(training: Training): boolean {
  const s = storage();
  return s ? saveTraining(s, training) : false;
}

export function readPlayer(): Player {
  const s = storage();
  return s ? loadPlayer(s) : NO_PLAYER;
}

/** True when the player was written to browser storage. */
export function writePlayer(player: Player): boolean {
  const s = storage();
  return s ? savePlayer(s, player) : false;
}

export function readCoachHistory(): CoachHistory {
  const s = storage();
  return s ? loadHistory(s) : emptyHistory();
}

/** Saves what the coach found in run `id`; null when the run does not count. True when it was written. */
export function writeReview(id: string, entry: HistoryEntry | null): boolean {
  const s = storage();
  return s ? keepReview(s, id, entry) : false;
}

/** Remembers whether the games named `key` are the player's. True when it was written. */
export function writeMine(key: string, mine: boolean): boolean {
  const s = storage();
  return s ? keepMine(s, key, mine) : false;
}

export function readMoments(): HardMoment[] {
  const s = storage();
  return s ? loadMoments(s) : [];
}

/** Saves the hard moments of one match in place of those it had. True when they were written. */
export function writeMoments(replayId: string, moments: readonly HardMoment[]): boolean {
  const s = storage();
  return s ? keepMoments(s, replayId, moments) : false;
}

/** The stored puzzles and processed session ids, for backups. */
export function readPuzzleStore(): PuzzleStore {
  const s = storage();
  return s ? loadPuzzleStore(s) : { puzzles: [], processed: [] };
}

/** Writes everything atomically; false (with storage rolled back) on any failure. */
export function writeAll(data: Parameters<typeof restoreBoth>[1]): boolean {
  const s = storage();
  return s ? restoreBoth(s, data) : false;
}
