// Plain sentences for a verdict: what happened, what to do instead and why.
import { cells } from "./board";
import { footprint } from "./fastMoves";
import type { LineMove } from "./search";
import type { Fact, Spot, Verdict } from "./verdict";

export const FACT_LABELS: Record<Fact["kind"], string> = {
  topOut: "Moves that led to a top out", finish: "Quicker finishes missed", payoff: "Big attacks missed",
  tanked: "Garbage you could have held back",
  brokeB2b: "Back-to-back chains broken",
  wastedT: "T pieces used without a clearing spin", buriedHole: "Garbage holes covered",
  smallClear: "Small clears that sent little", hole: "Gaps buried under blocks",
  noFit: "Shapes that left pieces no good spot",
  moreAttack: "Attack left on the table",
};

/** What to do about each kind of leak. */
export const FACT_TIPS: Record<Fact["kind"], string> = {
  topOut: "Keep the stack low and clear lines early when it gets tall.",
  finish: "Look for the move that reaches the goal, and play toward it.",
  payoff: "Build toward a quad or T-spin double a few pieces ahead.",
  tanked: "Clear a line when garbage is about to rise, to hold it back.",
  brokeB2b: "While a chain is running, clear with a quad or a spin.",
  wastedT: "Hold the T until there is a spin slot for it.",
  buriedHole: "Keep the garbage hole open and dig down to it first.",
  smallClear: "Leave the lines up and build a bigger clear.",
  hole: "Place pieces so that no gap gets covered.",
  noFit: "Leave a surface with room for more shapes.",
  moreAttack: "Plan your clears a few pieces ahead.",
};

/** The tip for a drill's rules: some forbid hold. */
export const tipFor = (kind: Fact["kind"], canHold: boolean) =>
  kind === "wastedT" && !canHold ? "Make a spin slot before the T comes, and use the T there." : FACT_TIPS[kind];

export function clearName({ piece, spin, lines }: LineMove): string {
  const mini = piece.type === "T" && spin === "mini" ? "mini" : "";
  const by = spin ? `${piece.type}-spin` : "";
  const word = ["", "single", "double", "triple", "quad"][lines];
  return [by, mini, word].filter(Boolean).join(" ");
}

/** "an S-spin", "a quad". */
export const aClear = (move: LineMove) => {
  const name = clearName(move);
  return `${/^[ILOS]-/.test(name) ? "an" : "a"} ${name}`;
};
const plural = (n: number) => (n === 1 ? "" : "s");
const count = (n: number, noun: string) => `${n} ${noun}${plural(n)}`;
const attackLines = (n: number) => `${count(n, "line")} of attack`;
/** "Clears a quad, worth 4 lines of attack." */
export const clearText = (move: LineMove) =>
  `Clears ${aClear(move)}, worth ${worthOf(move)}.`;
export const ordinal = (n: number) => `${n}${["st", "nd", "rd"][n - 1] ?? "th"}`;

/** Columns are numbered 1 to 10 from the left. */
function columns({ piece }: LineMove): string {
  const xs = cells(piece).map(([x]) => x + 1);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  return left === right ? `column ${left}` : `columns ${left} to ${right}`;
}

/** Which way it stands, for the pieces that fit the same columns two ways. */
function facing({ piece: { type, rotation } }: LineMove): string {
  if (type === "T") return `pointing ${["up", "right", "down", "left"][rotation]}`;
  if (type !== "J" && type !== "L") return "";
  const up = type === "J" ? rotation < 2 : rotation === 0 || rotation === 3;
  if (rotation % 2) return `upright with the hook at the ${up ? "top" : "bottom"}`;
  return `flat with the hook ${up ? "up" : "down"}`;
}

/** Columns and facing, then any further `notes` that are not empty. */
const landing = (move: LineMove, ...notes: string[]) =>
  [columns(move), facing(move), ...notes].filter(Boolean).join(", ");

const clearingSpin = ({ spin, lines }: LineMove) => spin !== null && lines > 0;

const OPEN: Spot = { tucked: false, row: null };
const levelOf = ({ row }: Spot) =>
  row ? `with its lowest block in row ${row} from the bottom` : "";
const underOf = ({ tucked }: Spot) => (tucked ? "tucked under the overhang" : "");

export function placeText(move: LineMove, spot = OPEN): string {
  const { type } = move.piece;
  const [level, under] = [levelOf(spot), underOf(spot)];
  const text =
    clearingSpin(move)
      ? `spin the ${type} into ${landing(move, level, `for ${aClear(move)}`)}`
      : `put the ${type} in ${landing(move, under, level)}`;
  if (move.held) return `Hold, then ${text}`;
  return text[0].toUpperCase() + text.slice(1);
}

const whenAt = (at: number) =>
  at ? `on your ${ordinal(at + 1)} piece from here` : "right away";

/** Names what the attack comes from when the clear itself sends much less. */
const worthOf = ({ attack, surge, allClear }: LineMove) =>
  attackLines(attack) +
  (surge ? " with the Surge it releases" : allClear ? " with the all clear" : "");

/**
 * The clear at move `at` of the better line, and when it comes. `more` when new
 * garbage could add to the last one.
 */
function reach(moves: LineMove[], at: number, lead: string, more: boolean): string {
  const least = more && at === moves.length - 1 ? " or more" : "";
  return `${lead} ${aClear(moves[at])} ${whenAt(at)}, worth ${worthOf(moves[at])}${least}`;
}

function keepsChain(at: number | null, best: LineMove[], more: boolean) {
  if (at === null) return "This clears no line, so the chain stays alive.";
  if (at === 0) return `This clears ${aClear(best[0])} and keeps the chain alive.`;
  // The chain ends there, for the Surge.
  if (best[at].b2b < 0) return `${reach(best, at, "This keeps the chain for", more)}.`;
  return `This keeps the chain alive for ${aClear(best[at])} ${whenAt(at)}.`;
}

function wastedT(at: number, kept: boolean, best: LineMove[]) {
  if (at === 0) return `This uses the T for ${aClear(best[0])} right away.`;
  const lead = kept ? "Keeping the T gives you" : "The best plan found gets";
  return `${lead} ${aClear(best[at])} ${count(at, "piece")} later.`;
}

/** What happened and why the better line is better. */
function explain(fact: Fact, { mine: { moves: mine }, best: { moves: best }, yours, more }: Verdict) {
  const my = mine[0];
  const { type } = my.piece;
  const after = `With your ${type}, the best plan found`;
  const where = landing(my, underOf(yours), levelOf(yours));
  const spun = clearingSpin(my);
  const did = `${my.held ? "held and " : ""}${spun ? "spun" : "put"}`;
  const put = `You ${did} the ${type} ${spun ? "into" : "in"} ${where}${spun ? `, for ${aClear(my)}` : ""}.`;
  switch (fact.kind) {
    case "topOut":
      return [
        `${after} tops out within ${count(fact.pieces, "piece")}.`,
        `The better plan is still alive after ${count(fact.alive, "piece")}.`,
      ];
    case "finish":
      return [
        put,
        fact.at
          ? `The best plan found finishes the run on your ${ordinal(fact.at + 1)} piece from here. With your move, it is not done by then.`
          : "This finishes the run right away.",
      ];
    case "payoff": {
      const lead = fact.at ? "That sets up" : "That gets you";
      const then = `the best plan found with your move makes ${count(fact.mine, "line")}`;
      const pieces = Math.min(fact.within ?? fact.at + 2, mine.length);
      const over = `over the first ${pieces === 1 ? "piece" : `${pieces} pieces`}`;
      return [put, `${reach(best, fact.at, lead, more)}, while ${then} ${over}.`];
    }
    case "tanked":
      return [
        `${count(fact.lines, "line")} of garbage rose on this piece.`,
        fact.cancelled
          ? `Clearing a line here holds garbage back, and this one cancels ${count(fact.cancelled, "line")} of pending garbage.`
          : "Clearing a line here holds the garbage back.",
      ];
    case "brokeB2b":
      return [
        `Your ${clearName(my)} ended a back-to-back chain of ${fact.chain}.`,
        keepsChain(fact.at, best, more),
      ];
    case "wastedT": {
      const did = my.spin ? "spun the T without clearing a line" : "used the T without a spin";
      return [`You ${did}.`, wastedT(fact.at, fact.kept, best)];
    }
    case "buriedHole": {
      const [added, open] = [fact.rows > fact.before, !fact.before];
      const did = open ? "covered the hole" : added ? "went on top of the covered hole" : "left the hole";
      const end = open ? "," : added ? ", now" : " covered,";
      const why = fact.cleared
        ? `This clears ${count(fact.cleared, "garbage row")} instead.`
        : "This leaves the garbage hole open, so you can keep digging.";
      return [
        `Your ${type} ${did} in the top garbage row${end} ${count(fact.rows, "row")} deep.`,
        fact.best
          ? `This leaves only ${count(fact.best, "row")} on top of the hole.`
          : why,
      ];
    }
    case "smallClear":
      return [
        `You cleared ${count(fact.lines, "line")} for ${fact.attack} attack.`,
        fact.at
          ? `${reach(best, fact.at, "This reaches", more)}.`
          : `This clears ${aClear(best[0])} instead, worth ${worthOf(best[0])}.`,
      ];
    case "hole":
      return [
        `Your ${type} leaves ${fact.cells} more buried gap${plural(fact.cells)} than the better move.`,
        "This keeps your stack cleaner, so its rows are easier to clear.",
      ];
    case "noFit": {
      const { types } = fact; // Always two or more.
      const names = `${types.slice(0, -1).join(", ")} and ${types.at(-1)}`;
      return [
        `After your move the ${names} have no clean spot.`,
        "After the better move, they each have a spot that adds no new gap.",
      ];
    }
    case "moreAttack":
      return [
        `${after} makes ${attackLines(fact.mine)} over ${count(mine.length, "piece")}.`,
        `This reaches ${attackLines(fact.attack)}${more ? " or more" : ""} over ${count(best.length, "piece")}.`,
      ];
  }
}

/** About the most important fact; null when there is none. */
export function advice(
  v: Verdict,
): { did: string; instead: string; why: string } | null {
  const fact = v.facts[0];
  if (!fact) return null;
  const [did, why] = explain(fact, v);
  const [my, better] = [v.mine.moves[0], v.best.moves[0]];
  const same = my.piece.type === better.piece.type &&
    footprint(my.piece) === footprint(better.piece);
  // The words for the place would be the same ones, so say what differs.
  const instead = same && clearingSpin(my) && !clearingSpin(better)
    ? `${better.held ? "Hold, then put" : "Put"} the ${my.piece.type} in the same place, but rotate it before its last move, so that it is no spin`
    : placeText(better, v);
  return { did, instead, why };
}
