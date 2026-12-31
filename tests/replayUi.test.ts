import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import App from "../src/App";
import type { Rank } from "../src/core/curriculum";
import { MatchReview } from "../src/core/matchReview";
import { MAX_SIZE, readReplay } from "../src/core/replayFile";
import type { ReplayFile } from "../src/core/replayFile";
import { noPlay } from "../src/core/situations";
import type { PlayTotals } from "../src/core/situations";
import type { Verdict } from "../src/core/verdict";
import { MomentActions } from "../src/ui/CoachSummary";
import { newest, openFile, startReview } from "../src/ui/openReplay";
import type { OpenReplay } from "../src/ui/openReplay";
import { ReplayScreen } from "../src/ui/ReplayScreen";
import { SpeedSection } from "../src/ui/SpeedSection";
import { MATCH as file, replayText, SOLO, threeRounds } from "./support/replays";

const noop = () => {};
const html = (node: ReturnType<typeof createElement>) => renderToString(node).replace(/<!-- -->/g, "");
const [{ games: [game] }] = file.players;
const screen = (replay: OpenReplay | null, rank: Rank | null = null) =>
  html(createElement(ReplayScreen, { replay, rank, onReplay: noop, onStart: noop, onHome: noop, onSettings: noop }));
const open = (from: ReplayFile, match: MatchReview | null, picked = 0): OpenReplay =>
  ({ id: "r", file: from, match, picked, counted: true });

describe("opening a file", () => {
  it("asks for one, says that it is never uploaded and keeps Settings last in the header", () => {
    for (const text of ["Choose a file", 'accept=".ttrm,.ttr"', "never uploaded"])
      expect(screen(null)).toContain(text);
    expect(screen(null).split("</header>")[0].split("<button").at(-1)).toContain("Settings");
  });

  it("says why a file cannot be used, and does not read one that is too big", async () => {
    const gone = () => Promise.reject(new Error("gone"));
    for (const [size, text, why] of [
      [MAX_SIZE + 1, gone, "20 MB"],
      [2, gone, "could not be read"],
      [2, () => Promise.resolve("{}"), "not a TETR.IO replay"],
    ] as const)
      expect(await openFile({ size, text })).toEqual({ error: expect.stringContaining(why) });
  });

  it("waits for the player when there are two, and starts at once with one", async () => {
    const read = (name: string) => openFile({ size: 9, text: () => Promise.resolve(replayText(name)) });
    const two = (await read("league-round.ttrm.json")) as OpenReplay;
    expect(two.match).toBeNull();
    const one = (await read("forty-lines.ttr.json")) as OpenReplay;
    expect(one.match!.rounds).toHaveLength(1);
    // Each player's puzzles have names of their own.
    const [a, b] = await Promise.all(file.players.map((who) => startReview(two, who)));
    expect((a as OpenReplay).id).not.toBe((b as OpenReplay).id);
    // Leaving out the games of one says nothing about those of the other.
    expect(await startReview({ ...two, counted: false }, file.players[0])).toMatchObject({ counted: true });
  });
});

describe("two files at once", () => {
  /** Work that ends when told to. */
  const slow = () => {
    let done!: (value: string) => void;
    return { work: new Promise<string>((r) => (done = r)), done: (value: string) => done(value) };
  };

  it("takes only the last one picked, however long each takes", async () => {
    const queue = newest();
    const [a, b] = [slow(), slow()];
    const results = [queue.take(a.work), queue.take(b.work)];
    b.done("b");
    a.done("a");
    expect(await Promise.all(results)).toEqual([null, "b"]);
  });

  it("forgets a file still opening when the screen is left", async () => {
    const [left, here] = [newest(), newest()];
    const [a, b] = [slow(), slow()];
    const old = left.take(a.work);
    left.drop();
    const now = here.take(b.work);
    b.done("b");
    a.done("a");
    expect(await Promise.all([old, now])).toEqual([null, "b"]);
    // The same screen can be used again after it.
    expect(await left.take(Promise.resolve("c"))).toBe("c");
  });
});

describe("the review", () => {
  it("lets you say which player you are", () => {
    const out = screen(open(file, null));
    expect(out).toContain("Which player are you?");
    for (const { name } of file.players) expect(out).toContain(`>${name}</button>`);
  });

  it("shows the match, its rounds and the picked round", () => {
    const out = screen(open(file, threeRounds()));
    for (const text of ["You won 2 of the 2 rounds checked", "<progress", "0 of 70 pieces read", "Checking your moves: 0 of 35"])
      expect(out).toContain(text);
    expect(out).toMatch(/aria-pressed="true"[^>]*><strong>Round 1<\/strong>/);
    expect(out).toContain(`${game.won ? "Won" : "Lost"}: 2.34 pieces per second, 80 attack per minute`);
  });

  it("says why the picked round was left out", () => {
    const out = screen(open(file, threeRounds(), 1));
    expect(out).toContain("Left out");
    expect(out).toContain("other rules than TETRA LEAGUE");
    expect(out).not.toContain(">Coach</h3>");
  });

  it("does not call a round clean before all of it is read", () => {
    const review = threeRounds();
    const good = { loss: 0, missed: 0, facts: [] } as unknown as Verdict;
    const clean = () => screen(open(file, review)).split("No clear mistakes").length - 1;
    const seen = [];
    for (let ask; (ask = review.next(0, new Set())); ) {
      ask.log.settle(ask.entry, { ...good, index: ask.entry.placement.index });
      seen.push(clean());
    }
    // First the round on screen, and the match with its very last piece.
    expect([seen[33], seen[34], seen[68], seen[69]]).toEqual([0, 1, 1, 2]);
  });

  it("lets you leave a replay out of your leaks", () => {
    expect(screen(open(file, null))).not.toContain("Your leaks");
    const box = (counted: boolean) =>
      /<input type="checkbox"[^>]*>/.exec(screen({ ...open(file, threeRounds()), counted }))![0];
    expect(screen(open(file, threeRounds()))).toContain("last 4 weeks");
    expect([box(true).includes("checked"), box(false).includes("checked")]).toEqual([true, false]);
  });

  it("treats a match that does not say who won as a match", () => {
    const raw = JSON.parse(replayText("league-round.ttrm.json"));
    for (const side of raw.replay.rounds[0]) delete side.alive;
    const from = readReplay(JSON.stringify(raw)) as ReplayFile;
    const match = new MatchReview(from, from.players[0]);
    expect(match.rounds[0].won).toBeNull();
    expect(match.play()).toEqual(new MatchReview(file, file.players[0]).play());
    const out = screen(open(from, match));
    for (const text of ["Round 1</h2>", "attack per minute", "Speed and finesse"]) expect(out).toContain(text);
    expect(out).not.toMatch(/Won|Lost|Your run/);
  });

  it("promises to count a solo run only where it does", () => {
    const box = (from: ReplayFile) => /<label.*?<\/label>/.exec(screen(open(from, new MatchReview(from, from.players[0]))))![0];
    expect(box(file)).toContain("Speed and finesse");
    expect(box(SOLO)).toContain("Your leaks");
    expect(box(SOLO)).toContain("last 4 weeks");
    expect(box(SOLO)).not.toContain("Speed and finesse");
  });

  it("shows a solo run without a match around it", () => {
    const out = screen(open(SOLO, new MatchReview(SOLO, SOLO.players[0])));
    expect(out).toContain("Your run");
    expect(out).toContain("4.73 pieces per second");
    expect(out).not.toMatch(/Whole match|Round 1|attack per minute/);
  });
});

describe("speed and finesse", () => {
  const speed = (play: PlayTotals, rank: Rank | null = null) =>
    html(createElement(SpeedSection, { play, rank, onStart: noop }));
  const part = (pieces: number, ms: number, clean: number) => ({ pieces, ms: pieces * ms, clean, attack: 0, dug: 0 });
  const play = { ...noPlay(), calm: part(100, 500, 90), dig: part(60, 1000, 48) };

  it("sets each kind of play beside the rank above", () => {
    const out = speed(play, "A");
    for (const text of ["Speed and finesse", "Calm play", "Digging", "S rank", "2.00", "1.68", "90%", "75%", "1.00", "1.55", "80%", "73%"])
      expect(out).toContain(text);
    // Nothing came at them, and 60 pieces are too few to judge attack by.
    expect(out).not.toMatch(/Under attack|Attack per piece/);
    expect(out).toContain("Furthest from S rank: speed while digging.");
    expect(out).toContain("Start Dig and send back");
  });

  it("goes by the match when no rank was picked, and says so", () => {
    expect(speed({ ...play, calm: { ...part(100, 500, 90), attack: 50 } })).toContain("you look like A rank");
    expect(speed(play, "SS")).not.toContain("look like");
    expect(speed(play, "SS")).toContain("U rank");
  });

  it("says when there is too little to go by, or nothing to catch up on", () => {
    const few = speed({ ...noPlay(), calm: part(49, 500, 49) });
    expect(few).toContain("Too few pieces");
    expect(few).not.toContain("<table");
    const fast = speed({ ...noPlay(), calm: part(200, 100, 200) }, "A");
    expect(fast).toContain("You reached every S rank number here.");
    expect(fast).not.toContain("<button");
  });

  it("is there for a match, and for 40 lines with their own numbers", () => {
    expect(screen(open(file, threeRounds()))).toContain("Speed and finesse");
    const out = screen(open(SOLO, new MatchReview(SOLO, SOLO.players[0])));
    // 106 of 107 pieces in 22.6 seconds: past the typical X player, not yet X+.
    for (const text of ["Speed and finesse", "X+ rank", "Time for 40 lines", "0:22.6", "0:18.0", "99%"]) expect(out).toContain(text);
    expect(out).not.toContain("Calm play");
    // D rank aims at C, which has times for 40 lines too.
    expect(screen(open(SOLO, new MatchReview(SOLO, SOLO.players[0])), "D")).toContain("1:46.0");
  });

  it("has no time for a run that ended before 40 lines", () => {
    const match = new MatchReview(SOLO, SOLO.players[0]);
    const [round] = match.rounds;
    if ("error" in round) throw new Error(round.error);
    expect(match.sprint()).not.toBeNull();
    round.log.truncate(round.log.entries.length - 1);
    expect(match.sprint()).toBeNull();
    expect(screen(open(SOLO, match))).not.toContain("Time for 40 lines");
  });
});

it("offers to practise a moment without a retry", () => {
  const out = html(createElement(MomentActions, { index: 0, onPractise: () => "saved" as const }));
  expect(out).toContain("Practise this later");
  expect(out).not.toContain("Retry from here");
});

it("opens from the bar on the home screen", () => {
  expect(html(createElement(App))).toMatch(/Play freeplay<\/button><button[^>]*>Review a replay/);
});
