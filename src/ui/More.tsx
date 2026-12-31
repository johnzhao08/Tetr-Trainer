import type { ReactNode } from "react";
import { MiniBoard } from "./MiniBoard";

/** Detail that waits behind one click, named by what is inside. Never put one in another. */
export function More({ id, title, note, onToggle, children }: {
  id?: string;
  title: string;
  /** One short line below the title: what the part says, so it need not be opened for that. */
  note?: string;
  /** Called after a mouse click, e.g. to give focus back to a game board. */
  onToggle?: () => void;
  children: ReactNode;
}) {
  return (
    <details className="more" id={id}>
      {/* `detail` is 0 for keys, which stay on what they opened. */}
      <summary onClick={(e) => e.detail > 0 && onToggle?.()}>
        {title}
        {note && <span className="step-note"> {note}</span>}
      </summary>
      <div className="more-body">{children}</div>
    </details>
  );
}

/** The same for one shape of a page: its row shows the board. */
export function ShapeCard({ id, title, rows, note, children }: {
  id: string;
  title: string;
  rows: readonly string[];
  /** One short line below the title. */
  note?: string;
  children: ReactNode;
}) {
  return (
    <details className="more shape-card" id={id}>
      <summary>
        <MiniBoard rows={rows} />
        <span>
          <strong>{title}</strong>
          {note && <span className="step-note">{note}</span>}
        </span>
      </summary>
      <div className="more-body">{children}</div>
    </details>
  );
}

/** Opens the shape that holds `at` and brings it into view. */
export function showShape(at: Element | null | undefined, block: ScrollLogicalPosition = "start") {
  const card = at?.closest("details");
  if (card) card.open = true;
  at?.scrollIntoView({ block });
}
