// A drill against each opener on the cards, with real rounds that start with it.
import type { DrillDef } from "./drill";
import { LEAGUE_PRESSURE } from "./incoming";
import { OPENER_ROUNDS } from "./matchOpenings";
import type { OpenerName } from "./matchOpenings";
import { OPENER_CARDS } from "./openerCards";

const drillFor = (against: OpenerName): DrillDef => {
  const { name, bags, answer } = OPENER_CARDS.find((card) => card.id === against)!;
  return {
    id: `against-${against}`,
    title: `Against: ${name}`,
    summary: "Stay alive for 35 pieces against real rounds that start with this opener.",
    why: `The attacks come from real players who started with this opener, at the speed of your rank. In each of the first four bags they send ${bags!.join(", ")} lines on average.`,
    how: [
      ...answer,
      "The Library shows what it looks like on the other board, under Openers to expect.",
    ],
    against,
    // The rank is a placeholder; see `forPlayer`.
    opener: "B",
    options: { ...LEAGUE_PRESSURE, opponent: { seed: 1, apm: 30, surge: true, receives: true } },
    end: { pieces: 35 },
    primary: "attack",
    metrics: ["attack", "cancelled", "pps", "plainClears"],
    compare: true,
  };
};

/** Not part of a stage's list: the cards lead to them. */
export const OPENER_DRILLS: readonly DrillDef[] = (Object.keys(OPENER_ROUNDS) as OpenerName[]).map(drillFor);

/** The drill to practise against a card's opener. Without recorded rounds it is the bot that lives off T-spins. */
export const drillAgainst = (card: string): string =>
  OPENER_DRILLS.find((def) => def.against === card)?.id ?? "versus-tspinner";
