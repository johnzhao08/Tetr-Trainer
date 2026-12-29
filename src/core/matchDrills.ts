// Drills that start from a real match position. See matchStarts.ts.
import type { DrillDef } from "./drill";

export const MATCH_DIG: DrillDef = {
  id: "match-dig",
  guide: "digging",
  title: "Dig and send back",
  summary: "Clear the garbage from a real match board, then compare with the pro.",
  why: "In 300 real matches, players from S rank up all dug about half their garbage within 14 pieces. X+ players sent 17 lines while doing it, and B players sent 6.",
  how: ["Clear every grey garbage row.", "Use as few pieces as you can.", "Send attack while you dig: quads and spins do both."],
  start: "dig",
  end: { garbage: true },
  failOn: { overPro: 3 },
  primary: "vsPro",
  metrics: ["vsPro", "proAttack", "piecesPerGarbage", "app"],
};

export const MATCH_REPAIR: DrillDef = {
  id: "match-repair",
  guide: "clean-up",
  title: "Fix a bad stack",
  summary: "Open up every covered hole on a messy board from a real match.",
  why: "Every game goes wrong somewhere. A covered hole is an empty cell with a block above it, and it gets in the way until you clear the rows on top.",
  how: ["Find the holes first.", "Clear the rows above each hole.", "Do not cover a new hole on the way."],
  start: "repair",
  end: { clean: true },
  failOn: { overPro: 3 },
  primary: "vsPro",
  metrics: ["vsPro", "attack", "pps"],
};

export const MATCH_SPIKE: DrillDef = {
  id: "match-spike",
  title: "Send a spike",
  summary: "Send as many lines as you can with 7 pieces, from a board a pro attacked from.",
  why: "A spike is a lot of attack sent at once. In real matches the best 7 pieces of a round make 9 lines of attack at B rank and 20 at X+.",
  how: ["Look at the board and the queue before you move.", "Keep the chain going with quads and spins.", "Clear lines back to back for combos."],
  start: "spike",
  end: { pieces: 7 },
  primary: "proAttack",
  metrics: ["proAttack", "attack", "maxB2b"],
};

export const MATCH_SURVIVE: DrillDef = {
  id: "match-survive",
  title: "Survive a spike",
  summary: "A big attack is on its way. Answer it and stay alive for 14 pieces.",
  why: "With 8 or more lines on the way, B players send about 2 lines in their next 7 pieces. X+ players send 8.5.",
  how: ["Clear lines to cancel the incoming garbage.", "Keep your stack low.", "Attack back as soon as you can."],
  start: "survive",
  end: { pieces: 14 },
  primary: "attack7",
  metrics: ["attack7", "attack", "cancelled"],
};

export const MATCH_DRILLS: readonly DrillDef[] = [
  MATCH_DIG,
  MATCH_REPAIR,
  MATCH_SPIKE,
  MATCH_SURVIVE,
];
