/**
 * The first orders of people who have no account yet. The account, the order and its invoice are made in one operation, so
 * that there are all of them or none: nobody has half an account because of an order that was refused.
 */
import { Effect, Option } from "effect";

import type { FirstAccount } from "#domain/Accounts";
import type { NewcomerOrder } from "#domain/Identities";
import type { FirstOrder, Placement } from "#domain/Orders";
import type { SignInWay } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Actor, asThemselves, columns } from "./Actor.ts";
import * as Identities from "./Identities.ts";
import * as NewPasswords from "./NewPasswords.ts";
import { inquiry, operation, withAccount } from "./Operation.ts";
import * as Orders from "./Orders.ts";
import * as Sessions from "./Sessions.ts";
import * as Store from "./Store.ts";
import * as TaxIds from "./TaxIds.ts";

/** What others have to say before anything is written: registrars about the names, and an authority about the tax number. */
const prepare = Effect.fnUntraced(function* (
  { address, email, taxId }: Pick<FirstAccount, "address" | "email" | "taxId">,
  { cart }: Placement,
) {
  yield* Accounts.admit(email);
  yield* Store.confirm(cart);
  yield* TaxIds.vouch({ address, taxId });
});

/** Orders for whoever is welcomed with it, and signs them in as they do from then on. Answers the token of the session as well. */
const orderFor = <E, R>(
  welcomed: Effect.Effect<Effect.Success<ReturnType<typeof Accounts.welcome>>, E, R>,
  order: Placement,
  way: SignInWay,
) =>
  operation(
    Effect.gen(function* () {
      const { ip } = columns(yield* Actor);
      const { customerId, person } = yield* welcomed;
      const placed = yield* withAccount(customerId)(Orders.place(order)).pipe(asThemselves(person, ip));
      return { ...placed, token: yield* Sessions.begin(person, [way]) };
    }),
  );

/** For somebody who signs in with a password from then on. */
export const place = Effect.fn("FirstOrders.place")(function* ({ account, order }: FirstOrder) {
  const { password, ...values } = account;
  yield* prepare(values, order);
  const passwordHash = yield* NewPasswords.hash(password, Option.none());
  return yield* orderFor(
    Accounts.welcome({ ...values, cart: order.cart }, { passwordHash, verifiedAt: null }),
    order,
    "password",
  );
});

/** For somebody who has come back from another service, and signs in with it from then on. */
export const placeFromElsewhere = Effect.fn("FirstOrders.placeFromElsewhere")(function* (
  note: string | null,
  { account, order }: NewcomerOrder,
) {
  const back = yield* inquiry(Identities.newHere(note));
  yield* prepare(account, order);
  return yield* orderFor(Identities.welcome(back, { ...account, cart: order.cart }), order, "service");
});
