/**
 * Asks the server whether something can be ordered as it was configured,
 * before it comes into the cart. What is wrong with it is said where it was
 * configured, and not only when everything is to be ordered.
 */
import { Array, Effect, Option, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { Failure } from "#components/Failure";
import { WantedDomain } from "#domain/DomainIdeas";
import { Refused } from "#domain/Errors";
import { Look } from "#domain/Store";
import { extensionOf } from "#domain/Text";

import { Change } from "../../Basket.ts";
import { CustomerClient } from "../../Client.ts";

const { domains, items } = Change.cases.Added.fields;

/** What is to be put into the cart. */
export const Wanted = Schema.Struct({ items, domains });
export type Wanted = typeof Wanted.Type;

export class Trial extends Command.Service<Trial>()("customer/Trial", {
  args: { wanted: Wanted, look: Look },
  success: Schema.toType(Wanted),
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { store } = yield* CustomerClient;
      return ({ look, wanted }) =>
        Effect.gen(function* () {
          const registered = Array.filter(wanted.domains, ({ kind }) => kind === "register");
          // Nobody is asked about the same names with other extensions.
          const wishes = Array.map(registered, ({ name }) =>
            Option.zipWith(Schema.decodeOption(WantedDomain)(name), extensionOf(name), (wish, extension) => ({
              wanted: wish,
              extension,
            })),
          );
          const found = yield* Effect.forEach(Array.getSomes(wishes), (query) =>
            Effect.map(store.findDomains({ query: { ...look, ...query } }), ({ domains: all }) =>
              Array.some(all, ({ state }) => state === "taken"),
            ),
          );
          if (Array.contains(found, true)) return yield* new Refused({ rule: "domain_not_available" });
          const products = Array.map(wanted.items, Struct.get("product"));
          const quote = yield* store.quote({
            query: look,
            payload: {
              products,
              domains: wanted.domains,
              renewals: [],
              renewedServices: [],
              promotion: null,
            },
          });
          const refusal = Array.findFirst([...quote.products, ...quote.domains], (one) => one.refusal !== null);
          return yield* Option.match(Option.flatMapNullishOr(refusal, Struct.get("refusal")), {
            onNone: () => Effect.succeed(wanted),
            onSome: (reason) => Effect.fail(new Refused(reason)),
          });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}
