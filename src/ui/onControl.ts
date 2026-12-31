/**
 * Whether a key was pressed on something that uses it itself: a button, a link, a field or a
 * folded part. A shortcut for the whole page, such as Enter for "Next", must leave those alone.
 */
export const onControl = (target: EventTarget | null): boolean =>
  !!(target as Partial<Element> | null)?.closest?.("button,a,input,select,textarea,summary,dialog");
