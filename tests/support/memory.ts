/** A browser storage that holds what is written to it. */
export function memory() {
  const m = new Map<string, string>();
  const setItem = (k: string, v: string) => void m.set(k, v);
  return { getItem: (k: string) => m.get(k) ?? null, setItem, removeItem: (k: string) => void m.delete(k) };
}
