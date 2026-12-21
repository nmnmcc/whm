/**
 * XML as electronic invoices have it. Every text is escaped, and an element without text in it is left out, as the
 * rules of Peppol want and nothing else minds: what is not known is not written.
 */
import { Array, Predicate, Record, String } from "effect";

import { escaped } from "../Markup.ts";

export interface Element {
  readonly name: string;
  readonly attributes: Record.ReadonlyRecord<string, string>;
  readonly children: ReadonlyArray<Element | string>;
  /** Whether it is written even if it holds nothing, as a schema demands of a few. */
  readonly isRequired: boolean;
}

/** What an element may hold: other elements and text, and nothing where something is not known. */
export type Child = Element | string | null;

const make =
  (isRequired: boolean) =>
  (name: string, attributes: Record.ReadonlyRecord<string, string>, ...children: ReadonlyArray<Child>): Element => ({
    name,
    attributes,
    children: Array.filter(children, Predicate.isNotNull),
    isRequired,
  });

export const element = make(false);

/** An element that a schema demands, even where it has nothing to hold. */
export const required = make(true);

/** XML 1.0 cannot hold control characters but tabs and line breaks, so they are not written. */
const writable = (text: string): string => escaped(String.replace(/(?![\t\n\r])\p{Cc}|[\uFFFE\uFFFF]/gu, "")(text));

const written = (node: Element | string): string => {
  if (Predicate.isString(node)) return writable(node);
  const inner = Array.join(Array.map(node.children, written), "");
  if (inner === "" && !node.isRequired) return "";
  const attributes = Array.join(
    Array.map(Record.toEntries(node.attributes), ([name, value]) => ` ${name}="${writable(value)}"`),
    "",
  );
  return inner === "" ? `<${node.name}${attributes}/>` : `<${node.name}${attributes}>${inner}</${node.name}>`;
};

/** The document of a root element. */
export const write = (root: Element): string => `<?xml version="1.0" encoding="UTF-8"?>\n${written(root)}\n`;
