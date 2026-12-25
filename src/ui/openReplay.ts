// From a file the player picked to a review of their games.
import { isMine, playerId, replayId, replayReview } from "../core/coachHistory";
import type { HistoryEntry } from "../core/coachHistory";
import { findMoments } from "../core/hardMoments";
import type { HardMoment } from "../core/hardMoments";
import type { MatchReview } from "../core/matchReview";
import { MAX_SIZE, readReplay } from "../core/replayFile";
import type { ReplayFile, ReplayPlayer } from "../core/replayFile";
import { readCoachHistory, readMoments, writeMine, writeMoments, writeReview } from "./progressStorage";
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
  /** The player it is read for, as `playerId` has them. */
  who?: string;
  /** What was saved for the other player, in case these turn out not to be your games. */
  aside?: Saved;
  /** The browser did not save it. Kept here, since a finished replay is not saved again. */
  refused?: boolean;
};

type Saved = { review: HistoryEntry; moments: HardMoment[] };
type Opened = Promise<OpenReplay | { error: string }>;

const TOO_BIG = "This file is over 20 MB, far more than a replay takes. Choose a .ttrm or .ttr file.";
const UNREADABLE = "This file could not be read. Try to choose it again.";
const NO_ENGINE = "The replay player could not be loaded. Check your connection and try again.";

/** Saves both, also when one of them is refused. */
function write(id: string, review: HistoryEntry | null, moments: HardMoment[]): boolean {
  const kept = writeReview(id, review);
  return writeMoments(id, moments) && kept;
}

/** Takes out what was saved of this replay for another player than `who`, and gives it back. */
function takeOther(id: string, who: string): Saved | undefined {
  const review = readCoachHistory().entries.find((e) => e.id === id);
  if (!review?.who || review.who === who) return undefined;
  const moments = readMoments().filter((m) => m.id.startsWith(`${id}/`));
  write(id, null, []);
  return { review, moments };
}

const putBack = ({ review, moments }: Saved) => write(review.id, review, moments);

/**
 * For a replay that is now on screen. Whoever says they are this player is not
 * the other one, so what was saved for that one goes at once, unless the box
 * says that this player's games do not count.
 */
export function claim(replay: OpenReplay): OpenReplay {
  const { file, who, counted, aside } = replay;
  if (!who || !counted) return replay;
  const other = takeOther(replayId(file), who);
  const known = aside?.review.who === who;
  if (known) putBack(aside);
  return { ...replay, aside: other ?? (known ? undefined : aside) };
}

export async function startReview(replay: OpenReplay, player: ReplayPlayer): Opened {
  try {
    // Loaded here, so the replay engine is not part of the first page load.
    const { MatchReview } = await import("../core/matchReview");
    const match = new MatchReview(replay.file, player);
    const who = playerId(player);
    const counted = isMine(readCoachHistory(), `${replayId(replay.file)}/${who}`);
    return { ...replay, id: newSessionId(), who, match, picked: match.firstJudged(), counted, refused: false };
  } catch {
    return { error: NO_ENGINE };
  }
}

/**
 * Saves the coach's findings in your leaks and the hard moments once all is
 * read, or takes them out again. False when the browser refused.
 */
export function countReplay({ file, match, counted, who }: OpenReplay, now: number): boolean {
  if (!match) return true;
  const { done, total } = match.progress();
  if (counted && done < total) return true;
  const id = replayId(file);
  if (!counted) {
    const saved = readCoachHistory().entries.find((e) => e.id === id)?.who;
    // Then what is saved is about the other player.
    if (saved && who && saved !== who) return true;
    return write(id, null, []);
  }
  const review = replayReview(match.total(), file, now, match.play(), match.foe);
  return write(id, review && { ...review, ...(who && { who }) }, findMoments(match.rounds, file, now));
}

/**
 * As `countReplay`, when the player says whether these are their games. That is
 * remembered for this file, and if they are not, those of the other player were.
 */
export function markMine(replay: OpenReplay, counted: boolean, now: number): Pick<OpenReplay, "counted" | "refused" | "aside"> {
  const { file, who } = replay;
  const id = replayId(file);
  const kept = !who || writeMine(`${id}/${who}`, counted);
  const aside = (counted && who && takeOther(id, who)) || replay.aside;
  const done = countReplay({ ...replay, counted }, now);
  const back = counted || !aside || putBack(aside);
  return { counted, refused: !(kept && done && back), aside };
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
