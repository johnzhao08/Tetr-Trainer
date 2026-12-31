import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { onControl } from "../src/ui/onControl";

/** An element, as far as `closest` goes: it lies in one of each of these tags. */
const inside = (...tags: string[]) =>
  ({ closest: (selector: string) => (selector.split(",").some((s) => tags.includes(s)) ? {} : null) }) as unknown as EventTarget;

it("leaves a key to what it was pressed on", () => {
  for (const tag of ["button", "a", "input", "select", "textarea", "summary", "dialog"]) expect(onControl(inside(tag)), tag).toBe(true);
  for (const target of [inside("main"), inside(), null, {} as EventTarget]) expect(onControl(target)).toBe(false);
});

it("is asked wherever Enter does something for the whole page", () => {
  // Enter on a folded part once opened it and left the answer behind it.
  const files = readdirSync("src/ui").map((name) => ({ name, text: readFileSync(`src/ui/${name}`, "utf8") }));
  const using = files.filter(({ text }) => /key === "[Ee]nter"/.test(text) && text.includes('addEventListener("keydown"'));
  expect(using.length).toBeGreaterThanOrEqual(5);
  for (const { name, text } of using) expect(text, name).toContain("onControl(");
});
