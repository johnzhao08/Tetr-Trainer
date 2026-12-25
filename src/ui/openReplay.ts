// From a file the player picked to a review of their games.
import { isMine, playerId, replayId, replayReview } from "../core/coachHistory";
import { findMoments } from "../core/hardMoments";
import type { MatchReview } from "../core/matchReview";
import { MAX_SIZE, readReplay } from "../core/replayFile";
import type { ReplayFile, ReplayPlayer } from "../core/replayFile";
import { readCoachHistory, writeMine, writeMoments, writeReview } from "./progressStorage";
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
  /** The name of the other player, when it is their games that are saved as yours. */
  yours?: string;
  /** The browser did not save it. Kept here, since a finished replay is not saved again. */
  refused?: boolean;
};

type Opened = Promise<OpenReplay | { error: string }>;

const TOO_BIG = "This file is over 20 MB, far more than a replay takes. Choose a .ttrm or .ttr file.";
const UNREADABLE = "This file could not be read. Try to choose it again.";
const NO_ENGINE = "The replay player could not be loaded. Check your connection and try again.";

/** Whose review of this replay is saved, if it says so. */
const savedFor = (id: string) => readCoachHistory().entries.find((e) => e.id === id)?.who;

export async function startReview(replay: OpenReplay, player: ReplayPlayer): Opened {
  try {
    // Loaded here, so the replay engine is not part of the first page load.
    const { MatchReview } = await import("../core/matchReview");
    const match = new MatchReview(replay.file, player);
    const who = playerId(player);
    const id = replayId(replay.file);
    const saved = savedFor(id);
    const yours = replay.file.players.find((p) => p !== player && playerId(p) === saved)?.name;
    // Somebody who looks at their opponent must not lose their own games, so those only go when they say so.
    const counted = yours === undefined && isMine(readCoachHistory(), `${id}/${who}`);
    return { ...replay, id: newSessionId(), who, match, picked: match.firstJudged(), counted, yours, refused: false };
  } catch {
    return { error: NO_ENGINE };
  }
}

/** The moments first: while they are still there, the review says whose they are. */
const takeOut = (id: string) => writeMoments(id, []) && writeReview(id, null);

/**
 * Saves the coach's findings in your leaks and the hard moments once all is
 * read, or takes them out again. Those of the other player go at once when these
 * are your games, and stay when they are not. False when the browser refused.
 */
export function countReplay({ file, match, counted, who }: OpenReplay, now: number): boolean {
  if (!match) return true;
  const id = replayId(file);
  const saved = savedFor(id);
  const theirs = !!saved && !!who && saved !== who;
  // Before anything else is saved, so that a refusal never leaves the review of one with the moments of the other.
  if (counted === theirs && !takeOut(id)) return false;
  const { done, total } = match.progress();
  if (!counted || done < total) return true;
  const review = replayReview(match.total(), file, now, match.play(), match.foe);
  const kept = writeReview(id, review && { ...review, ...(who && { who }) });
  return writeMoments(id, findMoments(match.rounds, file, now)) && kept;
}

/** After each piece the coach has read: until the last, only what the browser refused is left to do. */
export function pieceRead(replay: OpenReplay, now: number): boolean {
  if (replay.refused) return !markMine(replay, replay.counted, now).refused;
  const { done, total } = replay.match!.progress();
  return !replay.counted || done < total || countReplay(replay, now);
}

/**
 * When the player says whether these are their games. That is remembered for this
 * file: that they are not only once nothing is saved, or the box would be off with games that count.
 */
export function markMine(replay: OpenReplay, counted: boolean, now: number): Pick<OpenReplay, "counted" | "refused" | "yours"> {
  const keep = () => !replay.who || writeMine(`${replayId(replay.file)}/${replay.who}`, counted);
  const count = () => countReplay({ ...replay, counted }, now);
  return { counted, refused: !(counted ? keep() && count() : count() && keep()), yours: undefined };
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
