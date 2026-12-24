// From a file the player picked to a review of their games.
import { replayId, replayReview } from "../core/coachHistory";
import { findMoments } from "../core/hardMoments";
import type { MatchReview } from "../core/matchReview";
import { MAX_SIZE, readReplay } from "../core/replayFile";
import type { ReplayFile, ReplayPlayer } from "../core/replayFile";
import { writeMoments, writeReview } from "./progressStorage";
import { newSessionId } from "./sessionId";

export type OpenReplay = {
  /** Names the puzzles saved from it, so it is new for each player. */
  id: string;
  file: ReplayFile;
  /** Null until the player has said who they are. */
  match: MatchReview | null;
  /** Place of the round on screen. */
  picked: number;
  /** Whether what the coach finds counts in your leaks. */
  counted: boolean;
  /** The browser did not save it. Kept here, since a finished replay is not saved again. */
  refused?: boolean;
};

type Opened = Promise<OpenReplay | { error: string }>;

const TOO_BIG = "This file is over 20 MB, far more than a replay takes. Choose a .ttrm or .ttr file.";
const UNREADABLE = "This file could not be read. Try to choose it again.";
const NO_ENGINE = "The replay player could not be loaded. Check your connection and try again.";

export async function startReview(replay: OpenReplay, player: ReplayPlayer): Opened {
  try {
    // Loaded here, so the replay engine is not part of the first page load.
    const { MatchReview } = await import("../core/matchReview");
    const match = new MatchReview(replay.file, player);
    return { ...replay, id: newSessionId(), match, picked: match.firstJudged(), counted: true, refused: false };
  } catch {
    return { error: NO_ENGINE };
  }
}

/**
 * Saves the coach's findings in your leaks and the hard moments once all is
 * read, or takes them out again. False when the browser refused.
 */
export function countReplay({ file, match, counted }: OpenReplay, now: number): boolean {
  if (!match) return true;
  const { done, total } = match.progress();
  if (counted && done < total) return true;
  const id = replayId(file);
  const review = writeReview(id, counted ? replayReview(match.total(), file, now, match.play(), match.foe) : null);
  return writeMoments(id, counted ? findMoments(match.rounds, file, now) : []) && review;
}

/** Only the last work taken counts, however long each takes, and none after `drop`. */
export function newest() {
  let last = 0;
  return {
    /** The result, or null when it no longer counts. */
    async take<T>(work: Promise<T>): Promise<T | null> {
      const mine = ++last;
      const result = await work;
      return mine === last ? result : null;
    },
    drop: () => void last++,
  };
}

/** With one player the review starts at once; otherwise they say who they are first. */
export async function openFile(picked: Pick<File, "size" | "text">): Opened {
  if (picked.size > MAX_SIZE) return { error: TOO_BIG };
  const source = await picked.text().catch(() => null);
  const file = source === null ? { error: UNREADABLE } : readReplay(source);
  if ("error" in file) return file;
  const replay: OpenReplay = { id: "", file, match: null, picked: 0, counted: true };
  return file.players.length === 1 ? startReview(replay, file.players[0]) : replay;
}
