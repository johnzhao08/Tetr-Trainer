// Which games were played by the rules of TETRA LEAGUE, the only ones the coach knows.
import type { ReplayFile, ReplayGame } from "./replayFile";

// The last event of a league round lists every setting there is, and these are its values.
/** Settings with their usual value, which a file leaves out. */
const USUAL = {
  boardwidth: 10, boardheight: 20, bagtype: "7-bag", kickset: "SRS+", nextcount: 5, clutch: true,
  display_next: true, display_hold: true, infinite_hold: false, allow_harddrop: true, usebombs: false,
  g: 0.02, gravitymay20g: true, locktime: 30, lockresets: 15, infinite_movement: false,
  garbagecap: 8, garbagecapmax: 40, garbagecapincrease: 0, garbageabsolutecap: 0, garbagespeed: 20,
  garbagemultiplier: 1, garbageholesize: 1, garbageblocking: "combo blocking", garbagetargetbonus: "none",
  messiness_change: 1, messiness_nosame: false, messiness_timeout: 0, messiness_inner: 0, messiness_center: false,
  passthrough: "zero", combotable: "multiplier", roundmode: "down", allclears: true, b2bcharge_at: 4,
};
/** Settings the league changed, so a file always says them. */
const CHANGED = {
  spinbonuses: "all-mini+", b2bcharging: true, b2bcharge_base: 3, garbagespecialbonus: true, openerphase: 14,
  allclear_garbage: 5, allclear_b2b: 1, allclear_b2b_sends: true, allclear_b2b_dupes: false,
  garbageincrease: 0.008, garbagemargin: 10800, gincrease: 0.0035, gmargin: 7200, hasgarbage: true,
};
/** The same for every mode. */
const ALWAYS = { allow180: true, nolockout: true };
/** Settings that change nothing about the game: names, looks, sound, and what comes before and after it. */
const FREE = new Set(
  `version username gameid seed seed_random anchorseed handling no_szo stride score objective_time objective_result
  countdown countdown_count countdown_interval prestart precountdown mission mission_type no_mission_sound
  pro pro_alert pro_retry can_retry can_undo manual_allowed fromretry retryisclear topoutisclear forfeit_time
  slot_counter1 slot_counter2 slot_counter3 slot_counter4 slot_counter5 slot_bar1 slot_bar2 zoominto noextrawidth
  display_username display_zen display_fire display_replay display_shadow minoskin boardskin noreplay
  nosound nosiren song bgmnoreset neverstopbgm fulloffset fullinterval latencymode`.split(/\s+/),
);

/** In a match someone wins, also when the others have left. */
export const isMatch = ({ opponents, won }: ReplayGame) => opponents.length > 0 || won !== null;

/** The rules the engine plays by. Nobody attacks in a solo run, and its pieces fall no faster over time. */
export const rulesFor = (game: ReplayGame) => ({
  ...USUAL, ...CHANGED, ...ALWAYS, ...(!isMatch(game) && { gincrease: 0, gmargin: 0 }),
});

/** Whether a file says everything in `said`, and nothing else but the values in `known` and what is free. */
function follows(options: ReplayGame["options"], said: object, known: object, free = FREE): boolean {
  const values = new Map<string, unknown>(Object.entries({ ...known, ...said }));
  return (
    Object.entries(said).every(([name, value]) => options[name] === value) &&
    Object.entries(options).every(([name, value]) => free.has(name) || values.get(name) === value)
  );
}
/** Nobody attacks in a solo run, so what the league changed about attack is free there. */
const FREE_SOLO = new Set([...FREE, ...Object.keys(CHANGED), "objective_type", "objective_count"]);
FREE_SOLO.delete("gincrease");

/** Since then TETR.IO keeps garbage in the order the engine and the coach know. */
const GARBAGE_SINCE = "2025-05-06T19:00:00.000Z";

/** Why the coach cannot judge a game, or null when it can. */
export function playable(game: ReplayGame, { mode, playedAt }: Pick<ReplayFile, "mode" | "playedAt">): string | null {
  const { options } = game;
  if (options.zenith === true || options.bagtype === "zenith" || mode.startsWith("zenith"))
    return "Quick Play cannot be replayed yet. Use a TETRA LEAGUE match or a 40 lines run.";
  if (options.levels === true || options.masterlevels === true || mode === "blitz")
    return "Blitz cannot be replayed yet, because its gravity follows levels. Use a TETRA LEAGUE match or a 40 lines run.";
  if (isMatch(game) && playedAt && playedAt < GARBAGE_SINCE)
    return "This was played before May 2025 by older rules, and the coach only knows those of now.";
  const { objective_type, objective_count } = options;
  const lines = objective_type === "lines" && Number.isInteger(objective_count) ? Number(objective_count) : 0;
  if (!isMatch(game) && (lines < 1 || lines > 1000))
    return "The coach only takes solo runs that end at a number of lines, such as 40 lines.";
  const same = isMatch(game)
    ? follows(options, { ...ALWAYS, ...CHANGED }, { ...USUAL, objective_type: "none", objective_count: 0 })
    : follows(options, ALWAYS, { ...USUAL, gincrease: 0 }, FREE_SOLO);
  return same
    ? null
    : "This was played with other rules than TETRA LEAGUE has now, and the coach only knows those.";
}
