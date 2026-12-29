/** Where a board comes from. */
export type BoardSource = { title: string; url?: string };

/** The Hard Drop wiki is CC BY-SA 4.0: name the page, link it and name the licence wherever its boards are shown. */
export const LICENSE = { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" };
export const hardDrop = (page: string): BoardSource => ({
  title: `Hard Drop: ${page}`,
  url: `https://harddrop.com/wiki/${page.replaceAll(" ", "_")}`,
});
/** Never with the names of the players. */
export const realMatch = (rank: string, when: string): BoardSource => ({
  title: `a real TETRA LEAGUE match, ${rank} rank, ${when}`,
});
