/** What an invoice or an order is about, in one line. */
import { Array } from "effect";

import { Purchase, type Purchases } from "#domain/Purchases";

import type { Words } from "./Words.ts";

type Wording = Pick<Words<unknown>, "format" | "translate">;

/** Some names in one line, and how many more there are. */
export const firstOf = ({ format }: Pick<Wording, "format">, names: ReadonlyArray<string>, count: number): string => {
  const more = count - names.length;
  return format.list(more === 0 ? names : [...names, `+${format.number(more)}`]);
};

/** A service is called by its domain if it has one, as its customer knows it by that. */
export const purchaseName = ({ format, translate }: Wording, purchase: Purchase): string =>
  Purchase.match(purchase, {
    Service: ({ domain, product }) =>
      domain === null ? translate(product) : `${translate(product)} · ${format.host(domain)}`,
    Domain: ({ name }) => format.host(name),
    Words: ({ text }) => text,
  });

/** The first of them by name, and how many more there are. */
export const purchasesName = (words: Wording, { count, first }: Purchases): string =>
  firstOf(
    words,
    Array.map(first, (purchase) => purchaseName(words, purchase)),
    count,
  );

/** The same where it stands beside what it is: by the domain alone, which is named once for all that it has. */
export const placesName = (words: Wording, { count, first }: Purchases): string => {
  const names = Array.map(first, (purchase) =>
    purchase._tag === "Service" && purchase.domain !== null
      ? words.format.host(purchase.domain)
      : purchaseName(words, purchase),
  );
  const different = Array.dedupe(names);
  return firstOf(words, different, count - (names.length - different.length));
};
