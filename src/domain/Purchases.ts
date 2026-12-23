/** What an invoice or an order is about, in a few names. */
import { Array, Schema } from "effect";

import { DomainName, ServiceName } from "./Reference.ts";

/** A service, a domain, or something that has only the words on its line. */
export const Purchase = Schema.TaggedUnion({
  Service: ServiceName.fields,
  Domain: DomainName.fields,
  Words: { text: Schema.String },
});
export type Purchase = typeof Purchase.Type;

/** How many are named. */
const named = 3;

/** The first of them, and how many there are. */
export const Purchases = Schema.Struct({ first: Schema.Array(Purchase), count: Schema.Int });
export type Purchases = typeof Purchases.Type;

const keyOf = Purchase.match({
  Service: ({ id }): string => id,
  Domain: ({ id }) => id,
  Words: ({ text }) => text,
});

/** Several lines can be about the same thing, which is named once. */
export const purchasesOf = (all: ReadonlyArray<Purchase>): Purchases => {
  const different = Array.dedupeWith(all, (one, other) => keyOf(one) === keyOf(other));
  return { first: Array.take(different, named), count: different.length };
};
