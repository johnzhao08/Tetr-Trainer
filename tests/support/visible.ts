/** The words a page shows before anything is opened: what waits in `details` counts only by its summary. */
export function visible(html: string): string {
  const shut = html.replace(/<details[^>]*>\s*(<summary[^>]*>.*?<\/summary>).*?<\/details>/gs, "$1");
  return shut.replace(/<svg.*?<\/svg>/gs, "").replace(/<!-- -->/g, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
export const wordCount = (html: string) => visible(html).split(" ").length;
/** What each closed part of the page is called. */
export const closed = (html: string) =>
  [...html.replace(/<!-- -->/g, "").matchAll(/<summary[^>]*>(.*?)<\/summary>/gs)].map((m) => m[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
