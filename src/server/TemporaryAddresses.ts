/** Which addresses below a name of the operator can still be had. The database lets nobody have one that is taken. */
import { and, inArray, isNotNull } from "drizzle-orm";
import { Array, Effect, Predicate } from "effect";

import { givenUnder, isTemporary, isWithin, type Naming } from "#domain/TemporaryAddress";
import type { HostName } from "#domain/Text";
import { OpenServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { products, services } from "./database/schema/index.ts";

/**
 * Says for some names whether a product can be ordered for them. What is below a name of the operator belongs to them, so
 * it is only had as an address that the product gives. A product that gives nothing but these takes no other name.
 */
export const among = Effect.fn("TemporaryAddresses.among")(function* (names: ReadonlyArray<HostName>) {
  const { read } = yield* Database;
  const given = Array.isReadonlyArrayEmpty(names)
    ? []
    : yield* read
        .selectDistinct({ under: products.temporaryUnder })
        .from(products)
        .where(isNotNull(products.temporaryUnder));
  const within = Array.filter(names, (name) =>
    Array.some(given, ({ under }) => Predicate.isNotNull(under) && isWithin(name, under)),
  );
  const taken = Array.isReadonlyArrayEmpty(within)
    ? []
    : yield* read
        .select({ name: services.domain })
        .from(services)
        .where(and(inArray(services.domain, within), inArray(services.status, OpenServiceStatus.literals)));
  return (product: Naming, name: HostName): boolean => {
    const under = givenUnder(product);
    return Array.contains(within, name)
      ? under !== null && isTemporary(name, under) && !Array.some(taken, (one) => one.name === name)
      : under === null || product.requireDomain;
  };
});
