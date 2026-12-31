import type { ReactNode } from "react";

/** Detail that waits behind one click, named by what is inside. Never put one in another. */
export function More({ title, onToggle, children }: {
  title: string;
  /** Called after a mouse click, e.g. to give focus back to a game board. */
  onToggle?: () => void;
  children: ReactNode;
}) {
  return (
    <details className="more">
      {/* `detail` is 0 for keys, which stay on what they opened. */}
      <summary onClick={(e) => e.detail > 0 && onToggle?.()}>{title}</summary>
      <div className="more-body">{children}</div>
    </details>
  );
}
