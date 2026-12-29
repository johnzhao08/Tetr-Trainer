import { createElement, isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";
import { renderToString } from "react-dom/server";

type Props = { children?: ReactNode; onClick?: () => void };

const wordsOf = (node: ReactNode): string =>
  Array.isArray(node) ? node.map(wordsOf).join("") : isValidElement<Props>(node) ? wordsOf(node.props.children) : String(node ?? "");

const buttonsIn = (node: ReactNode): ReactElement<Props>[] =>
  Array.isArray(node)
    ? node.flatMap(buttonsIn)
    : isValidElement<Props>(node)
      ? [...(node.type === "button" ? [node] : []), ...buttonsIn(node.props.children)]
      : [];

/** Clicks the one button whose text has these words, on a screen given as a call of its component. */
export function press(screen: () => ReactNode, words: string) {
  let drawn: ReactNode;
  // Inside a component, so that the screen may use hooks.
  renderToString(createElement(() => (drawn = screen())));
  const found = buttonsIn(drawn).filter((button) => wordsOf(button).includes(words));
  if (found.length !== 1) throw new Error(`${found.length} buttons say "${words}"`);
  found[0].props.onClick?.();
}
