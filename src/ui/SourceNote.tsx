import { LICENSE } from "../core/sources";
import type { BoardSource } from "../core/sources";

const link = (url: string, text: string) => <a href={url} target="_blank" rel="noreferrer">{text}</a>;

/** Says where the boards above come from, with the licence for those of the wiki. */
export function SourceNote({ sources, label = "Board from" }: { sources: readonly BoardSource[]; label?: string }) {
  return (
    <p className="step-note">
      {label}{" "}
      {sources.map(({ title, url }, i) => (
        <span key={title}>{i > 0 && ", "}{url ? link(url, title) : title}</span>
      ))}
      {sources.some(({ url }) => url?.includes("harddrop.com")) && <> ({link(LICENSE.url, LICENSE.name)})</>}
    </p>
  );
}
