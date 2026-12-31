import type { ReactNode } from "react";

/** Detail that waits behind one click, named by what is inside. Never put one in another. */
export function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="more">
      <summary>{title}</summary>
      <div className="more-body">{children}</div>
    </details>
  );
}
