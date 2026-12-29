import { LICENSE } from "../core/sources";
import type { BoardSource } from "../core/sources";

const link = (url: string, text: string) => <a href={url} target="_blank" rel="noreferrer">{text}</a>;

export const WikiLink = () => link("https://harddrop.com/wiki/", "Hard Drop wiki");
export const LicenseLink = () => link(LICENSE.url, LICENSE.name);

/** Below cards that show a board and lead to its page. They are buttons, so none can hold a link. */
export const WikiNote = () => (
  <p className="step-note">
    Many boards here are diagrams of the <WikiLink />, under <LicenseLink />. What a card opens names the page.
  </p>
);

const isWiki = ({ url }: BoardSource) => url?.includes("harddrop.com") ?? false;

/** Says where the boards above come from: the pages of the wiki with their licence, then the rest. */
export function SourceNote({ sources, label = "Board from" }: { sources: readonly BoardSource[]; label?: string }) {
  const wiki = sources.filter(isWiki);
  const all = [...wiki, ...sources.filter((s) => !isWiki(s))];
  return (
    <p className="step-note">
      {label}{" "}
      {all.map(({ title, url }, i) => (
        <span key={title}>
          {i > 0 && ", "}
          {url ? link(url, title) : title}
          {i === wiki.length - 1 && <> (<LicenseLink />)</>}
        </span>
      ))}
    </p>
  );
}
