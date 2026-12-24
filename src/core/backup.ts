import { COACH_KEY, emptyHistory, parseHistory, saveHistory } from "./coachHistory";
import type { CoachHistory } from "./coachHistory";
import {
  PUZZLES_KEY,
  parsePuzzleStore,
  serializePuzzleStore,
  emptyPuzzleStore,
  writeStored,
} from "./harvest";
import type { PuzzleStore } from "./harvest";
import { NO_PLAYER, parsePlayer, PLAYER_KEY, savePlayer } from "./player";
import type { Player } from "./player";
import {
  PROGRESS_KEY,
  emptyProgress,
  exportProgress,
  importProgressCounted,
  saveProgress,
} from "./progress";
import type { ImportResult, Progress } from "./progress";
import {
  TRAINING_KEY,
  emptyTraining,
  exportTraining,
  importTraining,
  saveTraining,
} from "./training";
import type { Training } from "./training";

// One backup file for everything saved in the browser. Format 3 wraps the
// progress, training and harvested-puzzle blobs. Format 2 (no puzzles) and old
// progress-only files (version 1, with a `sessions` array) are still accepted;
// neither carries puzzles, so those imports start the puzzle store empty and it
// is harvested again from the imported sessions' replays. The player and the
// coach history were added to format 3 later, so a backup may not have them.
export function exportBackup(
  progress: Progress,
  training: Training,
  puzzles: PuzzleStore,
  player?: Player,
  coach?: CoachHistory,
): string {
  return JSON.stringify(
    {
      version: 3,
      progress: JSON.parse(exportProgress(progress)),
      training: JSON.parse(exportTraining(training)),
      puzzles: serializePuzzleStore(puzzles),
      player,
      coach,
    },
    null,
    2,
  );
}

export type BackupResult = {
  progress: ImportResult;
  /** Null for an old progress-only file: keep the current training. */
  training: Training | null;
  /** The puzzle store to write: empty for formats that carry none. */
  puzzles: PuzzleStore;
  /** Null when the file has none: keep the current player. */
  player: Player | null;
  /** Null when the file has none: keep the current history. */
  coach: CoachHistory | null;
};

/** What a reset writes: nothing saved, and no picked rank. */
export const emptyData = () => ({
  progress: emptyProgress(),
  training: emptyTraining(),
  puzzles: emptyPuzzleStore(),
  player: NO_PLAYER,
  coach: emptyHistory(),
});

/** Null when nothing usable was found; a bad file never replaces data. */
export function importBackup(text: string): BackupResult | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 2 && obj.version !== 3) {
    const progress = importProgressCounted(text);
    return progress
      ? { progress, training: null, puzzles: emptyPuzzleStore(), player: null, coach: null }
      : null;
  }
  const puzzles = obj.version === 3 ? parsePuzzleStore(obj.puzzles) : emptyPuzzleStore();
  if (!puzzles) return null;
  // A v2 backup must carry every training container; a bare {version:1}
  // would otherwise import as empty training and erase existing data.
  const t = obj.training as Record<string, unknown> | null | undefined;
  const isObject = (v: unknown) =>
    !!v && typeof v === "object" && !Array.isArray(v);
  if (
    !isObject(t) ||
    !isObject(t!.players) ||
    !isObject(t!.puzzles) ||
    !Array.isArray(t!.review)
  )
    return null;
  const progress = importProgressCounted(JSON.stringify(obj.progress));
  const training = importTraining(JSON.stringify(obj.training));
  const player = parsePlayer(obj.player);
  const coach = parseHistory(obj.coach);
  return progress && training ? { progress, training, puzzles, player, coach } : null;
}

type RestoreStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Writes progress, training, the puzzle store and, if given, the player and the
 * coach history together. If any write fails, all keys go back to what they held before, so
 * storage is never half-restored.
 */
export function restoreBoth(
  storage: RestoreStorage,
  data: { progress: Progress; training: Training; puzzles: PuzzleStore; player?: Player; coach?: CoachHistory },
): boolean {
  let before: (string | null)[];
  try {
    before = [
      storage.getItem(PROGRESS_KEY),
      storage.getItem(TRAINING_KEY),
      storage.getItem(PUZZLES_KEY),
      storage.getItem(PLAYER_KEY),
      storage.getItem(COACH_KEY),
    ];
  } catch {
    return false;
  }
  if (
    saveProgress(storage, data.progress) &&
    saveTraining(storage, data.training) &&
    writeStored(storage, data.puzzles) &&
    (!data.player || savePlayer(storage, data.player)) &&
    (!data.coach || saveHistory(storage, data.coach))
  )
    return true;
  const undo = (key: string, value: string | null) => {
    try {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch {
      // Nothing more can be done; the caller reports the failure.
    }
  };
  // Newest write first: it frees the space the older keys need to come back.
  if (data.coach) undo(COACH_KEY, before[4]);
  if (data.player) undo(PLAYER_KEY, before[3]);
  undo(PUZZLES_KEY, before[2]);
  undo(TRAINING_KEY, before[1]);
  undo(PROGRESS_KEY, before[0]);
  return false;
}
