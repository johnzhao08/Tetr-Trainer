// "Choose your opener": a first bag, three openers, and which of them it allows.

import { TYPES } from "./board";
import type { Tetromino } from "./board";
import { buildFrom, ruledOut } from "./openerBuild";
import type { Build } from "./openerBuild";
import { OPENER_CARDS } from "./openerCards";
import { nextRandom } from "./rng";
import type { ScenarioModule } from "./scenarios";
import { quizRecord } from "./spinVision";

const IDS = OPENER_CARDS.map((card) => card.id);
export const openerName = (id: string) => OPENER_CARDS.find((card) => card.id === id)!.name;

/**
 * Hardly any bag, or none, rules these out: 112 of the 5,040 orders at most, for
 * SDPC. They would nearly always be the right answer, so nobody is asked.
 */
export const ALWAYS: readonly string[] = ["sdpc-c-spin", "pco", "mountainous-2", "gamushiro", "dt-cannon"];
export const ASKED: readonly string[] = IDS.filter((id) => !ALWAYS.includes(id));

export type Question = {
  bag: string;
  options: readonly string[];
  /** The one that works, or null for none of them. */
  right: string | null;
};

const TRIES = 300;
/** Far more sets of openers than any question has needed. */
const ROUNDS = 1000;
/** Asked if no set had a bag, so that a question always ends. */
const KNOWN: Question = { bag: "OTSZJLI", options: ["lst", "tki", "stray-cannon"], right: "stray-cannon" };

/**
 * Picks the openers and the answer first and then looks for a bag. So each opener
 * is as often right as any other, however many bags allow it, and its name says nothing.
 */
export function ask(seed: number, rounds = ROUNDS): Question {
  const random = { rng: seed };
  const below = (n: number) => Math.floor(nextRandom(random) * n);
  const shuffled = <T>(items: readonly T[]): T[] => {
    const left = [...items];
    return items.map(() => left.splice(below(left.length), 1)[0]);
  };
  for (let n = 0; n < rounds; n++) {
    const options = shuffled(ASKED).slice(0, 3);
    const right = options[below(4)] ?? null;
    // Some openers allow each other: no bag has one without the other, or too few do.
    for (let i = 0; i < TRIES; i++) {
      const bag = shuffled(TYPES).join("");
      if (options.every((id) => (id === right ? buildFrom(id, bag) : ruledOut(id, bag)))) return { bag, options, right };
    }
  }
  return KNOWN;
}

/**
 * Rounds that started with the opener, and rounds whose first bag allowed it as it
 * is drawn: from B to SS rank, at U and X, and at X+. From the 5,591 starts in 300
 * real TETRA LEAGUE matches, November and December 2026, named by openerNames.ts.
 * Script: sweeps/guides/openerchoice.ts. Run it again when a board in `BAGS` changes.
 */
export const PICKS: Record<string, readonly (readonly [chosen: number, allowed: number])[]> = {
  "sdpc-c-spin": [[131, 785], [215, 740], [1125, 3185]],
  pco: [[32, 780], [180, 726], [600, 3126]],
  tki: [[25, 811], [85, 776], [442, 3263]],
  lst: [[44, 447], [77, 427], [236, 1841]],
  "mountainous-2": [[15, 929], [46, 887], [207, 3775]],
  gamushiro: [[0, 929], [14, 887], [102, 3775]],
  "stray-cannon": [[16, 835], [2, 788], [96, 3350]],
  mko: [[4, 425], [19, 375], [72, 1659]],
  "honey-cup": [[5, 615], [1, 572], [76, 2558]],
  "dt-cannon": [[56, 897], [8, 859], [8, 3655]],
  "mechanical-tsd": [[3, 600], [1, 572], [0, 2507]],
};
export const STARTS = [929, 887, 3775];
/** With fewer starts than this in all, a share would say nothing. */
const ENOUGH = 20;

/** Of 100 rounds in which the bag allowed it, for each part of the ranks, or null when too few started with it. */
function shares(id: string): string[] | null {
  if (PICKS[id].reduce((sum, [chosen]) => sum + chosen, 0) < ENOUGH) return null;
  return PICKS[id].map(([chosen, allowed]) => {
    const share = (100 * chosen) / allowed;
    return !chosen ? "none" : share < 1 ? "fewer than 1" : `${Math.round(share)}`;
  });
}
export function pickText(id: string): string {
  const [low, middle, top] = shares(id) ?? [];
  return top
    ? `When the bag allows it, ${top} of 100 rounds at X+ start with it, ${middle} at U and X, and ${low} from B to SS.`
    : "Too few rounds start with it to say how often.";
}
/** The name with the share of X+ rounds, for a list. */
export const nameAndShare = (id: string) => `${openerName(id)} (${shares(id)?.[2].concat(" of 100") ?? "too few rounds to say"})`;

const topShare = (id: string) => PICKS[id][2][0] / PICKS[id][2][1];
/** Every opener that can be built with this bag as it is drawn, the one X+ players choose most first. */
export const possible = (bag: string): string[] =>
  IDS.filter((id) => buildFrom(id, bag)).sort((a, b) => topShare(b) - topShare(a));

/** What to do with each piece as it comes. */
export const orderText = ({ moves }: Build): string[] =>
  moves.map(({ piece, how, kept, spins }) =>
    how === "hold" ? `Hold ${piece}`
      : how === "swap" ? `Hold ${kept ?? "the next piece"}, ${spins ? "spin" : "place"} ${piece}`
      : `${spins ? "Spin" : "Place"} ${piece}`);

/** The bag to play, with the finished board to aim at. */
export function buildModule(id: string, bag: string): ScenarioModule | null {
  const build = buildFrom(id, bag);
  if (!build) return null;
  const spun = build.moves.some((move) => move.spins);
  const lines = build.rows.filter((row) => !row.includes(".")).length as 1 | 2 | 3;
  return {
    title: openerName(id),
    intro: "Build it with this bag.",
    source: build.source,
    steps: [{
      title: openerName(id),
      notes: [`One way: ${orderText(build).join(". ")}.`, "Any order that ends in this shape counts."],
      scenario: {
        queue: [...bag] as Tetromino[],
        guide: spun ? build.rows.map((row) => row.replaceAll("T", "*")) : build.rows,
        goals: [{ kind: "shape" }, ...(spun ? [{ kind: "tspin", lines } as const] : [])],
        pieceLimit: new Set(build.rows.join("").replaceAll(".", "")).size,
      },
    }],
  };
}

/** Results are saved as those of a tier of Spin vision, so `tierStatus` reads them. */
export const CHOICE_ID = "opener-choice";
export const choiceRecord = (...result: [right: boolean, id: string, endedAt: number, timeMs: number]) =>
  quizRecord(CHOICE_ID, ...result);
