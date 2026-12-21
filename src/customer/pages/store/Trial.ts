/**
 * Asks the server whether something can be ordered as it was configured,
 * before it comes into the cart. What is wrong with it is said where it was
 * configured, and not only when everything is to be ordered.
 */
import { Array, Effect, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { Failure } from "#components/Failure";
import { Refused } from "#domain/Errors";
import { Look } from "#domain/Store";

import { Change, renewedOf } from "../../Basket.ts";
import { CustomerClient } from "../../Client.ts";

const { domains, items, renewals } = Change.cases.Added.fields;

/** What is to be put into the cart. */
export const Wanted = Schema.Struct({ items, domains, renewals });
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
          const found = yield* Effect.forEach(registered, ({ name }) =>
            Effect.map(store.findDomains({ query: { ...look, wanted: name } }), ({ domains: all }) =>
              Array.some(all, (other) => other.name === name && other.state === "taken"),
            ),
          );
          if (Array.contains(found, true)) return yield* new Refused({ rule: "domain_not_available" });
          const products = Array.map(wanted.items, Struct.get("product"));
          yield* store.quote({
            query: look,
            payload: {
              products,
              domains: wanted.domains,
              renewals: renewedOf(wanted.renewals),
              renewedServices: [],
              promotion: null,
            },
          });
          return wanted;
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}
