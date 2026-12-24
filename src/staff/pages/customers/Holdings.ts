/** What customers have of the catalogue, in a few words. */
import { Array } from "effect";

import type { Wording } from "#components/Words";
import type { CustomerEntry } from "#domain/Accounts";

/** So many products are named, and the others are on the page of the customer. */
const mostNamed = 3;

export const productsIn = (
  { format, translate }: Wording,
  products: (typeof CustomerEntry.Type)["products"],
): ReadonlyArray<string> => [
  ...Array.map(Array.take(products, mostNamed), ({ count, name }) =>
    count === 1 ? translate(name) : `${translate(name)} × ${format.number(count)}`,
  ),
  ...(products.length > mostNamed ? ["…"] : []),
];
