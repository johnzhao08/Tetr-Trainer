// The hard moments kept in the browser, newest match first.
import { TYPES } from "./board";
import type { HardMoment } from "./hardMoments";

export const MOMENTS_KEY = "tetr-trainer.moments.v1";
const KEPT = 40;

/** Room for every piece of a stretch with its previews. */
const QUEUE = new RegExp(`^[${TYPES.join("")}]{1,40}$`);
const ROW = `[.X${TYPES.join("")}]{10}`;
/** As high as a board can be with room for the next piece. */
const ROWS = new RegExp(`^${ROW}(/${ROW}){0,29}$`);

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isWhole = (v: unknown, least = 0): v is number => Number.isSafeInteger(v) && (v as number) >= least;

/** Pairs of some lines of garbage and when they come; null when they are damaged. */
function parsePackets(value: unknown): [number, number][] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const good = value.every((p) => Array.isArray(p) && p.length === 2 && isWhole(p[0], 1) && p[0] <= 100 && isWhole(p[1]));
  return good ? value.map(([lines, when]) => [lines, when]) : null;
}

function parseMoment(value: unknown): HardMoment | null {
  if (!isObject(value) || !isObject(value.then)) return null;
  const { id, at, round, rows, queue, hold, b2b, combo, then } = value;
  if (typeof id !== "string" || !id || !isWhole(at) || !isWhole(round, 1)) return null;
  if (typeof rows !== "string" || !ROWS.test(rows) || typeof queue !== "string" || !QUEUE.test(queue)) return null;
  const held = hold === null ? null : TYPES.find((type) => type === hold);
  if (held === undefined || !isWhole(b2b, -1) || !isWhole(combo, -1)) return null;
  const [incoming, later] = [parsePackets(value.incoming), parsePackets(value.later)];
  const { pieces, attack, dug, lost } = then;
  if (!incoming || !later || !isWhole(pieces, 1) || !isWhole(attack) || !isWhole(dug) || typeof lost !== "boolean") return null;
  return {
    ...{ id, at, round, rows, queue, hold: held, b2b, combo, incoming, later },
    then: { pieces, attack, dug, lost },
    ...(value.beaten === true && { beaten: true }),
  };
}

/** Null when these are no saved moments. Damaged ones are left out. */
export function parseMoments(value: unknown): HardMoment[] | null {
  if (!isObject(value) || value.version !== 1 || !Array.isArray(value.moments)) return null;
  return value.moments.map(parseMoment).filter((m) => m !== null).sort((a, b) => b.at - a.at).slice(0, KEPT);
}

export function loadMoments(storage: Pick<Storage, "getItem">): HardMoment[] {
  try {
    return parseMoments(JSON.parse(storage.getItem(MOMENTS_KEY) ?? "null")) ?? [];
  } catch {
    return [];
  }
}

export function saveMoments(storage: Pick<Storage, "setItem">, moments: readonly HardMoment[]): boolean {
  const newest = [...moments].sort((a, b) => b.at - a.at).slice(0, KEPT);
  try {
    storage.setItem(MOMENTS_KEY, JSON.stringify({ version: 1, moments: newest }));
    return true;
  } catch {
    return false;
  }
}

type Both = Pick<Storage, "getItem" | "setItem">;

/** The players of a match share ids, but not boards. */
const boardOf = ({ id, rows }: HardMoment) => `${id} ${rows}`;

/** Saves those of one match in place of what was saved from it before; what you beat stays beaten. */
export function keepMoments(storage: Both, replayId: string, moments: readonly HardMoment[]): boolean {
  const saved = loadMoments(storage);
  const others = saved.filter((m) => !m.id.startsWith(`${replayId}/`));
  if (!moments.length && others.length === saved.length) return true;
  const beaten = new Set(saved.filter((m) => m.beaten).map(boardOf));
  const mine = moments.map((m) => (beaten.has(boardOf(m)) ? { ...m, beaten: true as const } : m));
  return saveMoments(storage, [...mine, ...others]);
}

export const markBeaten = (storage: Both, id: string): boolean =>
  saveMoments(storage, loadMoments(storage).map((m) => (m.id === id ? { ...m, beaten: true as const } : m)));
