import { expect, it } from "vitest";
import type { Piece, Tetromino } from "../src/core/board";
import { advice, clearName, FACT_LABELS, placeText } from "../src/core/coachText";
import type { LineMove } from "../src/core/search";
import type { Fact, Spot, Verdict } from "../src/core/verdict";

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

const say = (fact: Fact, mine: LineMove[], best: LineMove[],
  { tucked = false, row = null as number | null } = {},
  yours: Spot = { tucked: false, row: null }) => advice({ facts: [fact], yours,
  mine: { moves: mine }, best: { moves: best }, tucked, row } as Verdict)!;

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
    "Spin the T into columns 4 to 6, pointing up, for a T-spin double",
    "Hold, then spin the T into columns 4 to 6, pointing up, for a T-spin double",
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
  expect(say({ kind: "hole", cells: 2 }, [mine], [better], { tucked: true }).instead)
    .toBe("Put the J in columns 9 to 10, upright with the hook at the bottom, tucked under the overhang");
});

it("tells apart two spins and two heights in the same columns", () => {
  const spin = (r: Piece["rotation"]) =>
    placeText(move("L", 2, { spin: "mini", lines: 1 }, r));
  expect([spin(0), spin(2)]).toEqual([
    "Spin the L into columns 2 to 4, flat with the hook up, for an L-spin single",
    "Spin the L into columns 2 to 4, flat with the hook down, for an L-spin single",
  ]);
  expect(placeText(O, { tucked: true, row: 4 })).toBe("Put the O in columns " +
    "1 to 2, tucked under the overhang, with its lowest block in row 4 from the bottom");
  expect(placeText({ ...O, spin: "mini", lines: 1 }, { tucked: true, row: 1 })).toBe(
    "Spin the O into columns 1 to 2, with its lowest block in row 1 from the bottom, for an O-spin single");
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
      "lines of attack, while the best plan found with your move makes 0 " +
      "lines over the first 4 pieces.",
  });
  const now = { ...fact, at: 0, mine: 1 };
  expect(say(now, [{ ...S, held: true }], [tsd])).toMatchObject({
    did: "You held and put the S in columns 7 to 9.",
    why: "That gets you a T-spin double right away, worth 4 lines of " +
      "attack, while the best plan found with your move makes 1 line over " +
      "the first piece.",
  });
  // Only the attack of the pieces that still count is compared.
  expect(say({ ...fact, at: 1, within: 2 }, [S, O, O, O], [O, tsd]).why).toMatch(/over the first 2 pieces\.$/);
});

it("says exactly where the player's own piece went", () => {
  const fact = { kind: "payoff", at: 0, attack: 4, mine: 0 } as const;
  const did = (yours: Spot) => say(fact, [S], [tsd], {}, yours).did;
  expect(did({ tucked: true, row: null }))
    .toBe("You put the S in columns 7 to 9, tucked under the overhang.");
  expect(did({ tucked: false, row: 3 }))
    .toBe("You put the S in columns 7 to 9, with its lowest block in row 3 from the bottom.");
});

it("names the Surge when that is where the attack comes from", () => {
  const triple = move("I", 0, { lines: 3, attack: 24, surge: 22 });
  expect(say({ kind: "payoff", at: 0, attack: 24, mine: 0 }, [S, O], [triple]).why)
    .toContain("a triple right away, worth 24 lines of attack with the Surge it releases, while");
});

it("names the all clear when that is where the attack comes from", () => {
  const empty = move("O", 8, { lines: 2, attack: 6, allClear: true });
  expect(say({ kind: "payoff", at: 0, attack: 6, mine: 0 }, [O, O], [empty]).why)
    .toContain("a double right away, worth 6 lines of attack with the all clear, while");
  expect(say({ kind: "smallClear", lines: 1, attack: 0, at: 0 }, [single], [empty]).why)
    .toBe("This clears a double instead, worth 6 lines of attack with the all clear.");
});

it("says when new garbage could make a clear worth more", () => {
  const fact = { kind: "payoff", at: 1, attack: 4, mine: 0 } as const;
  const v = { facts: [fact], yours: { tucked: false, row: null }, mine: { moves: [O, O] },
    best: { moves: [O, quad] }, tucked: false, row: null };
  const why = (more: boolean) => advice({ ...v, more } as unknown as Verdict)!.why;
  expect(why(true)).toContain("a quad on your 2nd piece from here, worth 4 lines of attack or more, while");
  expect(why(false)).toContain("worth 4 lines of attack, while");
});

it("tells a spin from the same landing without one", () => {
  const spun = move("T", 0, { spin: "mini", lines: 1, attack: 1 }, 1);
  const plain = move("T", 0, { lines: 1, attack: 8, surge: 8 }, 1);
  const fact = { kind: "payoff", at: 0, attack: 8, mine: 1 } as const;
  expect(say(fact, [spun], [plain])).toMatchObject({
    did: "You spun the T into columns 1 to 2, pointing right, for a T-spin mini single.",
    instead: "Put the T in the same place, but rotate it before its last move, so that it is no spin",
  });
  expect(say(fact, [plain], [spun])).toMatchObject({
    did: "You put the T in columns 1 to 2, pointing right.",
    instead: "Spin the T into columns 1 to 2, pointing right, for a T-spin mini single",
  });
  expect(say(fact, [spun], [{ ...plain, held: true }]).instead).toBe(
    "Hold, then put the T in the same place, but rotate it before its last move, so that it is no spin");
  // Both without lines are the same move to the player.
  expect(say(fact, [{ ...spun, lines: 0 }], [S]).did)
    .toBe("You put the T in columns 1 to 2, pointing right.");
});

it("explains garbage that rose", () => {
  const rose = (cancelled: number) =>
    say({ kind: "tanked", lines: 4, cancelled }, [S], [O]);
  const start = "Clearing a line here holds garbage back, and this one cancels";
  expect(rose(2).did).toBe("4 lines of garbage rose on this piece.");
  expect([2, 1, 0].map((n) => rose(n).why)).toEqual([
    `${start} 2 lines of pending garbage.`,
    `${start} 1 line of pending garbage.`,
    "Clearing a line here holds the garbage back.",
  ]);
});

it("explains a broken chain", () => {
  const fact = { kind: "brokeB2b", chain: 3, at: null } as const;
  expect(say(fact, [single], [O])).toMatchObject({
    did: "Your single ended a back-to-back chain of 3.",
    why: "This clears no line, so the chain stays alive.",
  });
  const why = (at: number, ...best: LineMove[]) => say({ ...fact, at }, [single], best).why;
  expect(why(0, { ...tsd, b2b: 4 })).toBe("This clears a T-spin double and keeps the chain alive.");
  expect(why(1, O, { ...tsd, b2b: 4 }))
    .toBe("This keeps the chain alive for a T-spin double on your 2nd piece from here.");
  expect(why(2, O, O, { ...single, attack: 8, surge: 5, b2b: -1 })).toBe("This keeps the chain for " +
    "a single on your 3rd piece from here, worth 8 lines of attack with the Surge it releases.");
});

it("explains a wasted T", () => {
  const why = (at: number, kept: boolean, ...best: LineMove[]) =>
    say({ kind: "wastedT", at, kept }, [T], best).why;
  const waste = { kind: "wastedT", at: 2, kept: true } as const;
  expect(say(waste, [T], [O, O, tsd])).toMatchObject({
    did: "You used the T without a spin.",
    why: "Keeping the T gives you a T-spin double 2 pieces later.",
  });
  expect([why(1, true, O, tsd), why(1, false, O, tsd), why(0, false, tsd)]).toEqual([
    "Keeping the T gives you a T-spin double 1 piece later.",
    "The best plan found gets a T-spin double 1 piece later.",
    "This uses the T for a T-spin double right away.",
  ]);
});

it("explains a covered garbage hole", () => {
  const fact = { kind: "buriedHole", rows: 2, before: 0, best: 0, cleared: 0 } as const;
  expect(say(fact, [J], [O])).toMatchObject({
    did: "Your J covered the hole in the top garbage row, 2 rows deep.",
    why: "This leaves the garbage hole open, so you can keep digging.",
  });
  expect(say({ ...fact, rows: 1, before: 1 }, [J], [O]).did)
    .toBe("Your J left the hole in the top garbage row covered, 1 row deep.");
  expect(say({ ...fact, rows: 5, before: 2 }, [J], [O]).did)
    .toBe("Your J went on top of the covered hole in the top garbage row, now 5 rows deep.");
  expect(say({ ...fact, best: 1 }, [J], [O]).why)
    .toBe("This leaves only 1 row on top of the hole.");
  expect([1, 3].map((cleared) => say({ ...fact, cleared }, [J], [O]).why))
    .toEqual(["This clears 1 garbage row instead.", "This clears 3 garbage rows instead."]);
});

it("explains a small clear", () => {
  const fact = { kind: "smallClear", lines: 1, attack: 0, at: 2 } as const;
  expect(say(fact, [single], [O, O, quad])).toMatchObject({
    did: "You cleared 1 line for 0 attack.",
    why: "This reaches a quad on your 3rd piece from here, worth 4 lines of " + "attack.",
  });
  const triple = move("I", 0, { lines: 3, attack: 2 });
  expect(say({ ...fact, lines: 2, attack: 1, at: 0 }, [single], [triple])).toMatchObject({
    did: "You cleared 2 lines for 1 attack.",
    why: "This clears a triple instead, worth 2 lines of attack.",
  });
});

it("explains a top out", () => {
  const fact = { kind: "topOut", pieces: 4, alive: 6 } as const;
  expect(say(fact, [S], [O, O, O, O, O, O])).toMatchObject({
    did: "With your S, the best plan found tops out within 4 pieces.",
    why: "The better plan is still alive after 6 pieces.",
  });
  expect(say({ ...fact, pieces: 1, alive: 1 }, [S], [O])).toMatchObject({
    did: "With your S, the best plan found tops out within 1 piece.",
    why: "The better plan is still alive after 1 piece.",
  });
});

it("explains a goal reached sooner", () => {
  expect(say({ kind: "finish", at: 0 }, [S], [O])).toEqual({
    did: "You put the S in columns 7 to 9.",
    instead: "Put the O in columns 1 to 2",
    why: "This finishes the run right away.",
  });
  expect(say({ kind: "finish", at: 2 }, [S], [O, O, O]).why).toBe(
    "The best plan found finishes the run on your 3rd piece from here. With your move, it is not done by then.");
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
  // A spin under the overhang clears a row whose gap is still covered.
  expect(say({ kind: "hole", cells: 2 }, [S], [tsd]).why)
    .toBe("This keeps your stack cleaner, so its rows are easier to clear.");
  expect(noFit("O", "S", "Z").did)
    .toBe("After your move the O, S and Z have no clean spot.");
});

it("explains attack left on the table", () => {
  const fact = { kind: "moreAttack", attack: 7, mine: 1 } as const;
  expect(say(fact, [S, O], [O, O, O])).toMatchObject({
    did:
      "With your S, the best plan found makes 1 line of attack over 2 pieces.",
    why: "This reaches 7 lines of attack over 3 pieces.",
  });
  // The last quad may clear new garbage as well.
  const v = { facts: [fact], mine: { moves: [S] }, best: { moves: [O, quad] }, more: true,
    yours: { tucked: false, row: null }, tucked: false, row: null };
  expect(advice(v as unknown as Verdict)!.why)
    .toBe("This reaches 7 lines of attack or more over 2 pieces.");
});

it("labels every kind without engine words", () => {
  const labels = Object.values(FACT_LABELS);
  expect(labels).toHaveLength(11);
  expect(FACT_LABELS.wastedT).toBe("T pieces used without a clearing spin");
  for (const text of labels) expect(text).not.toMatch(/score|loss|eval|beam/i);
});
