// What the coach found in each run, kept as numbers, so a leak can be followed over weeks.
import type { CoachLog } from "./coachLog";
import { summarize } from "./coachSummary";
import type { Totals } from "./coachSummary";
import { FACT_LABELS } from "./coachText";
import type { Rank } from "./curriculum";
import type { DrillRun } from "./drillRun";
import { addMet, digsALot, isKnown, isStartKnown, parseFoe, strikesEarly } from "./foes";
import type { Foe, Openers } from "./foes";
import { hash } from "./hash";
import type { Progress } from "./progress";
import type { ReplayFile, ReplayPlayer } from "./replayFile";
import { addPlay, noPlay, parsePlay, SITUATIONS } from "./situations";
import type { PlayTotals } from "./situations";
import { trainSkill } from "./skills";
import type { Skill, Start } from "./skills";
import type { Fact } from "./verdict";

export const COACH_KEY = "tetr-trainer.coach.v1";
const KEPT = 300;
/** Too few pieces to say anything about a run. */
export const MIN_JUDGED = 10;
/** Pieces a period needs before its leaks are shown. */
export const ENOUGH = 100;
const DAY = 86_400_000;

type Kind = Fact["kind"];
const KINDS = Object.keys(FACT_LABELS) as Kind[];

export type Source = { kind: "drill"; id: string } | { kind: "freeplay" } | { kind: "replay" };
export type HistoryEntry = {
  id: string;
  /** When the run was reviewed or last played, in ms. */
  at: number;
  source: Source;
  judged: number;
  /** Pieces played as well as the best move. */
  asGood: number;
  leaks: Partial<Record<Kind, number>>;
  attackMissed: number;
  /** Speed, finesse and attack in the rounds of a match. */
  play?: PlayTotals;
  /** The opponent of a match, and your rounds against them. */
  foe?: Foe;
  /** The player of a replay it is about, as `playerId` has them. Older entries do not say. */
  who?: string;
};
export type CoachHistory = {
  version: 1;
  entries: HistoryEntry[];
  /** Replays somebody said are not theirs, each as `replayId/playerId`, so the box stays as it was left. */
  notMine?: string[];
};
/** Past this many the oldest are forgotten. */
const NOT_MINE = 100;

export const emptyHistory = (): CoachHistory => ({ version: 1, entries: [] });

const removeEntry = (history: CoachHistory, id: string): CoachHistory =>
  ({ ...history, entries: history.entries.filter((e) => e.id !== id) });

/** Replaces an entry with the same id; past the limit the oldest go. */
export function addEntry(history: CoachHistory, entry: HistoryEntry): CoachHistory {
  const entries = [...removeEntry(history, entry.id).entries, entry].sort((a, b) => a.at - b.at);
  return { ...history, entries: entries.slice(-KEPT) };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isCount = (v: unknown): v is number => isAmount(v) && Number.isSafeInteger(v);
/** The name of a replay or player: far shorter than this. */
const isName = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 100;

function parseSource(value: unknown): Source | null {
  if (!isObject(value)) return null;
  const { kind, id } = value;
  if (kind === "freeplay" || kind === "replay") return { kind };
  return kind === "drill" && typeof id === "string" && id ? { kind, id } : null;
}

function parseEntry(value: unknown): HistoryEntry | null {
  if (!isObject(value) || !isObject(value.leaks)) return null;
  const { id, at, judged, asGood, attackMissed } = value;
  const source = parseSource(value.source);
  if (typeof id !== "string" || !id || !source || !isAmount(at)) return null;
  if (!isCount(judged) || !isCount(asGood) || asGood > judged || !isAmount(attackMissed)) return null;
  const leaks: HistoryEntry["leaks"] = {};
  for (const kind of KINDS) {
    const count = value.leaks[kind];
    if (count === undefined) continue;
    if (!isCount(count) || count > judged) return null;
    leaks[kind] = count;
  }
  // Only a match has these.
  const [play, foe] = source.kind === "replay" ? [parsePlay(value.play), parseFoe(value.foe)] : [];
  const who = source.kind === "replay" && isName(value.who) ? { who: value.who } : {};
  return { id, at, source, judged, asGood, leaks, attackMissed, ...(play && { play }), ...(foe && { foe }), ...who };
}

const withNotMine = ({ version, entries }: CoachHistory, keys: string[]): CoachHistory =>
  ({ version, entries, ...(keys.length && { notMine: keys.slice(-NOT_MINE) }) });

/** Null when this is no coach history. Damaged entries are left out. */
export function parseHistory(value: unknown): CoachHistory | null {
  if (!isObject(value) || value.version !== 1 || !Array.isArray(value.entries)) return null;
  const history = value.entries.map(parseEntry).filter((e) => e !== null).reduce(addEntry, emptyHistory());
  return withNotMine(history, Array.isArray(value.notMine) ? value.notMine.filter(isName) : []);
}

export function loadHistory(storage: Pick<Storage, "getItem">): CoachHistory {
  try {
    return parseHistory(JSON.parse(storage.getItem(COACH_KEY) ?? "null")) ?? emptyHistory();
  } catch {
    return emptyHistory();
  }
}

export function saveHistory(storage: Pick<Storage, "setItem">, history: CoachHistory): boolean {
  try {
    storage.setItem(COACH_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

/** Saves the review of run `id`, or with null takes out the one saved before. */
export function keepReview(
  storage: Pick<Storage, "getItem" | "setItem">, id: string, entry: HistoryEntry | null,
): boolean {
  const history = loadHistory(storage);
  if (entry) return saveHistory(storage, addEntry(history, entry));
  return history.entries.every((e) => e.id !== id) || saveHistory(storage, removeEntry(history, id));
}

/** Whether the games named `key` count, as they do until somebody says no. */
export const isMine = ({ notMine }: CoachHistory, key: string) => !notMine?.includes(key);

/** Remembers whether they do. True when it is saved. */
export function keepMine(storage: Pick<Storage, "getItem" | "setItem">, key: string, mine: boolean): boolean {
  const history = loadHistory(storage);
  if (isMine(history, key) === mine) return true;
  const others = (history.notMine ?? []).filter((k) => k !== key);
  return saveHistory(storage, withNotMine(history, mine ? others : [...others, key]));
}

type Run = Pick<HistoryEntry, "id" | "at" | "source">;

function toEntry({ judged, asGood, leaks, attackMissed }: Totals, run: Run): HistoryEntry | null {
  if (judged < MIN_JUDGED) return null;
  const counts = Object.fromEntries(leaks.map(({ kind, count }) => [kind, count]));
  return { ...run, judged, asGood: Math.round(asGood * judged), leaks: counts, attackMissed };
}

/**
 * The pieces read so far as an entry; null when they are too few. Of a long
 * freeplay game that is the last 300, all that its log keeps.
 */
export const reviewLog = (log: CoachLog, run: Run) =>
  toEntry(summarize(log.entries.map((e) => e.verdict ?? null)), run);

/** The same for both players of a match, since only one of them is you. */
export function replayId({ playedAt, players }: ReplayFile) {
  const seeds = players.map(({ games: [first] }) => first.options.seed);
  // Without a date, runs on the same pieces are told apart by what happened in them.
  const when = playedAt || hash(JSON.stringify(players.map(({ games }) => games.map(({ events }) => events))));
  return `replay-${when}-${Math.min(...seeds)}`;
}

/** Tells the players of a replay apart by what they pressed, so no name is saved. */
export const playerId = ({ games }: ReplayPlayer) => hash(JSON.stringify(games.map(({ events }) => events)));

/**
 * A whole replay, on the day it was played; one without a date counts as played
 * now. `play` is empty for a solo run, which is another game than a match.
 */
export function replayReview(
  total: Totals, file: ReplayFile, now: number, play = noPlay(), foe: Foe | null = null,
): HistoryEntry | null {
  const played = Date.parse(file.playedAt);
  const run = toEntry(total, { id: replayId(file), at: played < now ? played : now, source: { kind: "replay" } });
  if (!run) return null;
  const entry = { ...run, ...(foe && { foe }) };
  if (SITUATIONS.every((s) => !play[s].pieces)) return entry;
  const whole = structuredClone(play);
  for (const situation of SITUATIONS) whole[situation].ms = Math.round(whole[situation].ms);
  return { ...entry, play: whole };
}

/** Null when the run does not count: read only in part, too short, or played with the best move shown. */
export function drillReview(run: DrillRun, id: string, at: number): HistoryEntry | null {
  if (run.peeked || run.coach.next()) return null;
  return reviewLog(run.coach, { id, at, source: { kind: "drill", id: run.session.def.id } });
}

/** The skill that trains each kind. No skill is about finishing a run quicker. */
export const SKILL_FOR: Partial<Record<Kind, string>> = {
  topOut: "survive", tanked: "survive",
  payoff: "spike", moreAttack: "spike", smallClear: "spike", brokeB2b: "spike",
  wastedT: "flat", hole: "flat", noFit: "flat",
  buriedHole: "dig",
};

/** Times per 100 pieces; `before` is null when too few were checked then. */
export type LeakTrend = { kind: Kind; now: number; before: number | null };
export type LeakReport = {
  /** Pieces checked in the last 7 days, and in the 3 weeks before. */
  judged: number;
  earlier: number;
  /** Most common first; empty until enough pieces were checked. */
  leaks: LeakTrend[];
};

/** The runs of the last `days`, with a day of slack, since `now` may be older than the last one. */
const since = ({ entries }: CoachHistory, now: number, days: number) =>
  entries.filter((e) => e.at > now - days * DAY && e.at < now + DAY);

/** How the matches of the last 4 weeks were played. */
export function recentPlay(history: CoachHistory, now: number): { matches: number; play: PlayTotals } {
  const plays = since(history, now, 28).flatMap(({ play }) => (play ? [play] : []));
  return { matches: plays.length, play: addPlay(plays) };
}

type Rounds = { won: number; lost: number };
export type FoeReport = { matches: number; diggers: Rounds & { matches: number }; others: Rounds };
/** `soon` are those rounds against them that were over by piece 35, and how many may have been. */
export type EarlyReport = {
  matches: number;
  them: Rounds & { matches: number };
  soon: Rounds & { unsure: number };
  others: Rounds;
};

const sum = (list: readonly Rounds[]): Rounds => ({
  won: list.reduce((n, r) => n + r.won, 0),
  lost: list.reduce((n, r) => n + r.lost, 0),
});

/** The opponents of the last 4 weeks who pass `is` apart from the others, without those whose match was too short to tell. */
function apart(history: CoachHistory, now: number, known: (foe: Foe) => boolean, is: (foe: Foe) => boolean) {
  const foes = since(history, now, 28).flatMap(({ foe }) => (foe && known(foe) ? [foe] : []));
  return { matches: foes.length, them: foes.filter(is), others: sum(foes.filter((f) => !is(f))) };
}

/** Your rounds against players who dig a lot for this rank, and against the others. */
export function againstDiggers(history: CoachHistory, now: number, rank: Rank): FoeReport {
  const { matches, them, others } = apart(history, now, isKnown, (f) => digsALot(f, rank));
  return { matches, diggers: { matches: them.length, ...sum(them) }, others };
}

/** The same for players who strike early for this rank. */
export function againstEarly(history: CoachHistory, now: number, rank: Rank): EarlyReport {
  const { matches, them, others } = apart(history, now, isStartKnown, (f) => strikesEarly(f, rank));
  const starts = them.map((f) => f.early!);
  const unsure = starts.reduce((n, s) => n + s.unsure, 0);
  return { matches, them: { matches: them.length, ...sum(them) }, soon: { ...sum(starts), unsure }, others };
}

/** The openers of all opponents of the last 4 weeks, and your rounds against each. */
export function openersMet(history: CoachHistory, now: number): Openers & { matches: number } {
  const all = since(history, now, 28).flatMap(({ foe }) => (foe?.openers ? [foe.openers] : []));
  const ids = new Set(all.flatMap(({ met }) => Object.keys(met)));
  return {
    matches: all.length,
    rounds: all.reduce((n, { rounds }) => n + rounds, 0),
    met: Object.fromEntries([...ids].map((id) => [id, addMet(all.flatMap(({ met }) => (met[id] ? [met[id]] : [])))])),
  };
}

export function leakReport(history: CoachHistory, now: number): LeakReport {
  const { entries } = history;
  const recent = since(history, now, 7);
  const older = entries.filter((e) => e.at > now - 28 * DAY && e.at <= now - 7 * DAY);
  const pieces = (list: HistoryEntry[]) => list.reduce((sum, e) => sum + e.judged, 0);
  const [judged, earlier] = [pieces(recent), pieces(older)];
  if (judged < ENOUGH) return { judged, earlier, leaks: [] };
  const rate = (list: HistoryEntry[], kind: Kind) =>
    (list.reduce((sum, e) => sum + (e.leaks[kind] ?? 0), 0) * 100) / pieces(list);
  const leaks = KINDS.filter((kind) => kind in SKILL_FOR)
    .map((kind) => ({ kind, now: rate(recent, kind), before: earlier < ENOUGH ? null : rate(older, kind) }))
    .filter((l) => l.now > 0 || l.before)
    .sort((a, b) => b.now - a.now || (b.before ?? 0) - (a.before ?? 0));
  return { judged, earlier, leaks };
}

const rateText = (n: number) => (n > 0 && n < 0.05 ? "under 0.1" : `${Math.round(n * 10) / 10}`);

export const leakText = ({ kind, now, before }: LeakTrend) =>
  `${FACT_LABELS[kind]}: ${rateText(now)} per 100 pieces${before === null ? "" : `, ${rateText(before)} before`}`;

/** The most common leak now and where to train it. */
export function suggestion(
  { leaks: [worst] }: LeakReport, rank: Rank, progress: Progress,
): { kind: Kind; skill: Skill; start: Start } | null {
  const id = worst?.now ? SKILL_FOR[worst.kind] : undefined;
  const train = id ? trainSkill(id, rank, progress) : null;
  return train && { kind: worst.kind, ...train };
}
