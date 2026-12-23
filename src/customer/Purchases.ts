/** What an invoice or an order is about, in one line. */
import { Array } from "effect";

import type { Wording } from "#components/Words";
import { Purchase, type Purchases } from "#domain/Purchases";

/** A service is called by its domain if it has one, as its customer knows it by that. */
export const purchaseName = ({ format, translate }: Wording, purchase: Purchase): string =>
  Purchase.match(purchase, {
    Service: ({ domain, product }) =>
      domain === null ? translate(product) : `${translate(product)} · ${format.host(domain)}`,
    Domain: ({ name }) => format.host(name),
    Words: ({ text }) => text,
  });

/** The first of them by name, and how many more there are. */
export const purchasesName = (words: Wording, { count, first }: Purchases): string => {
  const names = Array.map(first, (purchase) => purchaseName(words, purchase));
  const more = count - first.length;
  return words.format.list(more === 0 ? names : [...names, `+${words.format.number(more)}`]);
};
