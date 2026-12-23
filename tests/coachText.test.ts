import { expect, it } from "vitest";
import type { Piece, Tetromino } from "../src/core/board";
import { advice, clearName, FACT_LABELS, placeText } from "../src/core/coachText";
import type { LineMove } from "../src/core/search";
import type { Fact, Verdict } from "../src/core/verdict";

const move = (type: Tetromino, x: number, over: Partial<LineMove> = {},
  rotation: Piece["rotation"] = 0) =>
  ({ piece: { type, x, y: 1, rotation }, held: false, spin: null, lines: 0,
    attack: 0, ...over }) as LineMove;

const S = move("S", 7); // Columns 7 to 9.
const O = move("O", 0); // O covers x and x + 1: columns 1 to 2.
const T = move("T", 0);
const J = move("J", 7);
const tsd = move("T", 4, { spin: "full", lines: 2, attack: 4 });
const single = move("I", 0, { lines: 1 });
const quad = move("I", 0, { lines: 4, attack: 4 });

const say = (fact: Fact, mine: LineMove[], best: LineMove[], tucked = false) =>
  advice({ facts: [fact], mine: { moves: mine }, best: { moves: best }, tucked } as Verdict)!;

it("names clears", () => {
  const names = [tsd, move("T", 4, { spin: "mini", lines: 1 }), quad,
    move("J", 4, { lines: 2 }), move("S", 4, { spin: "mini", lines: 1 })];
  expect(names.map(clearName)).toEqual(["T-spin double",
    "T-spin mini single", "quad", "double", "S-spin single"]);
});

it("says where to put a piece, in columns 1 to 10", () => {
  const moves = [O, move("I", 8, {}, 1), move("I", -1, {}, 1),
    move("L", 1, { held: true }), tsd, { ...tsd, held: true }];
  expect(moves.map((m) => placeText(m))).toEqual([
    "Put the O in columns 1 to 2",
    "Put the I in column 10",
    "Put the I in column 1",
    "Hold, then put the L in columns 1 to 3, flat with the hook up",
    "Spin the T into columns 4 to 6 for a T-spin double",
    "Hold, then spin the T into columns 4 to 6 for a T-spin double",
  ]);
});

it("tells apart the ways a piece can stand in the same columns", () => {
  const ways = (type: Tetromino) => ([0, 1, 2, 3] as const).map((r) =>
    placeText(move(type, 4, {}, r)).split(", ")[1]);
  expect(ways("T")).toEqual(
    ["pointing up", "pointing right", "pointing down", "pointing left"]);
  expect(ways("J")).toEqual(["flat with the hook up", "upright with the hook at the top",
    "flat with the hook down", "upright with the hook at the bottom"]);
  expect(ways("L")).toEqual(["flat with the hook up", "upright with the hook at the bottom",
    "flat with the hook down", "upright with the hook at the top"]);
  for (const type of ["I", "O", "S", "Z"] as const)
    expect(ways(type)).toEqual(Array(4).fill(undefined));
  const mine = move("J", 8, {}, 1);
  const better = move("J", 9, {}, 3);
  expect(say({ kind: "hole", cells: 2 }, [mine], [better], true).instead)
    .toBe("Put the J in columns 9 to 10, upright with the hook at the bottom, tucked under the overhang");
});

it("says nothing without facts", () => {
  expect(advice({ facts: [] as Fact[] } as Verdict)).toBeNull();
});

it("explains a missed payoff, later or right away", () => {
  const fact = { kind: "payoff", at: 2, attack: 4, mine: 0 } as const;
  expect(say(fact, [S, O, O, O, O], [O, O, tsd])).toEqual({
    did: "You put the S in columns 7 to 9.",
    instead: "Put the O in columns 1 to 2",
    why: "That sets up a T-spin double on your 3rd piece from here, worth 4 " +
      "lines of attack. After your move, the best plan found makes 0 lines " +
      "of attack over the first 4 pieces.",
  });
  const now = { ...fact, at: 0, mine: 1 };
  expect(say(now, [{ ...S, held: true }], [tsd])).toMatchObject({
    did: "You held and put the S in columns 7 to 9.",
    why: "That gets you a T-spin double right away, worth 4 lines of " +
      "attack. After your move, the best plan found makes 1 line of attack " +
      "over the first piece.",
  });
});

it("names the Surge when that is where the attack comes from", () => {
  const triple = move("I", 0, { lines: 3, attack: 24, surge: 22 });
  expect(say({ kind: "payoff", at: 0, attack: 24, mine: 0 }, [S, O], [triple]).why)
    .toContain("a triple right away, worth 24 lines of attack with the Surge it releases.");
});

it("explains garbage that rose", () => {
  const rose = (cancelled: number) =>
    say({ kind: "tanked", lines: 4, cancelled }, [S], [O]);
  const start = "Clearing a line here holds garbage back, and this one cancels";
  expect(rose(2).did).toBe("4 lines of garbage rose on this piece.");
  expect([2, 1, 0].map((n) => rose(n).why)).toEqual([
    `${start} 2 lines of it.`,
    `${start} 1 line of it.`,
    "Clearing a line here holds the garbage back.",
  ]);
});

it("explains a broken chain", () => {
  const fact = { kind: "brokeB2b", chain: 3 } as const;
  expect(say(fact, [single], [O])).toMatchObject({
    did: "Your single ended a back-to-back chain of 3.",
    why: "This keeps the chain alive for your next big clear.",
  });
  expect(say(fact, [single], [tsd]).why)
    .toBe("This clears a T-spin double and keeps the chain alive.");
});

it("explains a wasted T", () => {
  const why = (at: number | null, ...best: LineMove[]) =>
    say({ kind: "wastedT", at }, [T], best).why;
  const [hold, saved] = [{ ...O, held: true }, { ...tsd, held: true }];
  expect(say({ kind: "wastedT", at: 2 }, [T], [hold, O, saved])).toMatchObject({
    did: "You used the T without a spin.",
    why: "Keeping the T gives you a T-spin double 2 pieces later.",
  });
  // The T that spins may be the next one from the queue.
  expect([why(1, hold, tsd), why(2, hold, hold, saved)]).toEqual([
    "The best plan found gets a T-spin double 1 piece later.",
    "The best plan found gets a T-spin double 2 pieces later.",
  ]);
  expect([why(1, hold, saved), why(0, tsd), why(null, hold),
    why(null, O)]).toEqual([
    "Keeping the T gives you a T-spin double 1 piece later.",
    "This uses the T for a T-spin double right away.",
    "Keeping the T in hold leaves it ready for the next slot.",
    "The best plan found keeps the T for later.",
  ]);
});

it("explains a covered garbage hole", () => {
  const fact = { kind: "buriedHole", rows: 2, best: 0, added: true, cleared: 0 } as const;
  expect(say(fact, [J], [O])).toMatchObject({
    did: "Your J covered the hole in the top garbage row, 2 rows deep.",
    why: "This keeps the garbage hole open, so you can keep digging.",
  });
  expect(say({ ...fact, rows: 1, added: false }, [J], [O]).did)
    .toBe("Your J left the hole in the top garbage row covered, 1 row deep.");
  expect(say({ ...fact, best: 1 }, [J], [O]).why)
    .toBe("This leaves only 1 row on top of the hole.");
  expect([1, 3].map((cleared) => say({ ...fact, cleared }, [J], [O]).why))
    .toEqual(["This clears 1 garbage row instead.", "This clears 3 garbage rows instead."]);
});

it("explains a small clear", () => {
  const fact = { kind: "smallClear", lines: 1, attack: 0 } as const;
  expect(say(fact, [single], [O, O, quad])).toMatchObject({
    did: "You cleared 1 line for 0 attack.",
    why: "This reaches a quad on your 3rd piece from here, worth 4 lines of " + "attack.",
  });
  expect(say({ ...fact, lines: 2, attack: 1 }, [single], [O])).toMatchObject({
    did: "You cleared 2 lines for 1 attack.",
    why: "This keeps the lines on the board to build a bigger clear.",
  });
});

it("explains a top out", () => {
  const fact = { kind: "topOut", pieces: 4 } as const;
  expect(say(fact, [S], [O, O, O, O, O, O])).toMatchObject({
    did: "After your S, the best plan found tops out within 4 pieces.",
    why: "The better plan is still alive after 6 pieces.",
  });
  expect(say({ ...fact, pieces: 1 }, [S], [O])).toMatchObject({
    did: "After your S, the best plan found tops out within 1 piece.",
    why: "The better plan is still alive after 1 piece.",
  });
});

it("explains holes and pieces with no home", () => {
  const holes = (cells: number) => say({ kind: "hole", cells }, [S], [O]).did;
  expect([holes(1), holes(2)]).toEqual([
    "Your S leaves 1 more buried gap than the better move.",
    "Your S leaves 2 more buried gaps than the better move.",
  ]);
  const noFit = (...types: Tetromino[]) => say({ kind: "noFit", types }, [S], [O]);
  expect(noFit("O", "Z")).toMatchObject({
    did: "After your move the O and Z have no clean spot.",
    why: "After the better move, they each have a spot that adds no new gap.",
  });
  expect(noFit("O", "S", "Z").did)
    .toBe("After your move the O, S and Z have no clean spot.");
});

it("explains attack left on the table", () => {
  const fact = { kind: "moreAttack", attack: 7, mine: 1 } as const;
  expect(say(fact, [S, O], [O, O, O])).toMatchObject({
    did:
      "After your S, the best plan found makes 1 line of attack over 2 pieces.",
    why: "This reaches 7 lines of attack over 3 pieces.",
  });
});

it("labels every kind without engine words", () => {
  const labels = Object.values(FACT_LABELS);
  expect(labels).toHaveLength(10);
  expect(FACT_LABELS.wastedT).toBe("T pieces used without a spin");
  for (const text of labels) expect(text).not.toMatch(/score|loss|eval|beam/i);
});
